import { h_flex, v_flex } from 'gpui-base';
import { type Context, div } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import { formatContextShare } from '../../model/body/spec.ts';
import {
  formatPlanetCardTask,
  formatSoftwareLine,
  formatTokens,
} from '../../model/format/agent.ts';
import { formatConnection, formatMachineWorkingValue } from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { formatAgeLabel } from '../../model/format/time.ts';
import { usageText } from '../../model/format/usage.ts';
import { STATUS_PRESENTATION } from '../../model/presentation.ts';
import { button } from '../../ui/button.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { Activity, Site } from './positions.ts';

/** Pin the control surface so the user never has to chase an orbiting target. */
export function inspect(
  p: SpatialProps,
  site: Site,
  rate: Activity | undefined,
  focus: (site: Site, cx: Context) => void,
  children: Site[],
  upperLeft: boolean,
) {
  const { t, camera } = p;
  const w = Math.min(280, Math.max(1, p.canvasWidth - 20));
  const source = site.source;
  const panel = v_flex()
    .absolute()
    .left(SPACE.s10)
    .when(upperLeft, (el) => el.top(SPACE.s12))
    .when(!upperLeft, (el) => el.bottom(SPACE.s12))
    .w(w)
    .max_h(Math.max(1, p.canvasHeight - 64))
    .id('atlas-inspect')
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.borderStrong)
    .p(SPACE.s10)
    .gap(SPACE.s6)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .child(
          div()
            .flex_1()
            .min_w(SPACE.s0)
            .truncate()
            .text_size(TEXT_SIZE.titleXs)
            .text_color(t.text)
            .child(site.name),
        )
        .child(
          button(t, {
            variant: 'bare-icon',
            id: 'atlas-close',
            icon: ICONS.close,
            tooltip: 'Dismiss',
            onClick: (cx) => p.select({ kind: 'none' }, cx),
          }),
        ),
    );
  for (const text of detail(p, site, rate))
    panel.child(
      div().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().tooltip(text).child(text),
    );
  if (site.parent) {
    const ancestor = site.parent;
    panel.child(
      button(t, {
        id: 'atlas-parent',
        size: 'sm',
        label: `↑ ${ancestor.name}`,
        tone: 'quiet',
        onClick: (cx) => p.select(ancestor.target, cx),
      }),
    );
  }
  if (children.length) {
    const list = v_flex()
      .id(`atlas-children-${site.key}`)
      .h(Math.min(112, children.length * 28))
      .overflow_y_scroll();
    for (const item of children) {
      list.child(
        onPressClick(
          h_flex()
            .id(`atlas-child-${item.key}`)
            .h(28)
            .flex_none()
            .items_center()
            .gap(SPACE.s6)
            .cursor_pointer()
            .px(SPACE.s6)
            .bg(t.cardBg)
            .hover((s) => s.bg(t.hoverBg)),
          `atlas-child-${item.key}`,
          (_, cx) => {
            if (camera.dragged) return;
            p.select(item.target, cx);
          },
        )
          .child(
            div()
              .text_size(TEXT_SIZE.body)
              .flex_1()
              .min_w(SPACE.s0)
              .truncate()
              .text_color(t.text)
              .child(item.name),
          )
          .child(
            div()
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textMuted)
              .child(
                'status' in item.source ? STATUS_PRESENTATION[item.source.status].label : 'System',
              ),
          ),
      );
    }
    panel.child(list);
  }
  return panel.child(
    h_flex()
      .items_center()
      .gap(SPACE.s6)
      .child(
        button(t, {
          id: 'atlas-focus',
          size: 'sm',
          label: 'Focus',
          onClick: (cx) => focus(site, cx),
        }),
      )
      .child(
        button(t, {
          id: 'atlas-tree',
          size: 'sm',
          label: 'Show in Tree',
          icon: ICONS.peek,
          tone: 'accent',
          onClick: (cx) => p.showOther(site.target, cx),
        }),
      )
      .when('role' in source && p.canPeek(source), (el) =>
        el.child(
          button(t, {
            id: 'atlas-peek',
            size: 'sm',
            label: 'Peek',
            onClick: (cx) => {
              if ('role' in source) p.peek(source, cx);
            },
          }),
        ),
      ),
  );
}

export function detail(p: SpatialProps, site: Site, rate: Activity | undefined) {
  const { source } = site;
  if ('displayName' in source) {
    const measured = rate?.reported
      ? `Written ${Math.round(rate.sum * 60)} / min${rate.reported < rate.total ? ' (partial)' : ''}`
      : 'Rate not reported';
    return [
      formatConnection(source.connection, source.lastSeenMs, p.nowMs),
      `${formatMachineWorkingValue(source)} working · ${measured}`,
    ];
  }
  if ('planetIds' in source)
    return [
      source.machineName,
      `${formatCountNoun(source.planetIds.length, 'planet', 'planets')} · ${formatCountNoun(source.moonCount, 'moon', 'moons')}`,
    ];
  const host = p.index.machineById.get(source.machineId);
  const off = p.snapshot.usage === 'off';
  const context =
    source.contextUsed !== null &&
    source.contextUsed >= 0 &&
    source.contextCapacity !== null &&
    source.contextCapacity > 0
      ? source.contextUsed / source.contextCapacity
      : null;
  const contextText =
    context !== null
      ? formatContextShare(context)
      : source.contextUsed !== null &&
          Number.isFinite(source.contextUsed) &&
          source.contextUsed >= 0 &&
          source.contextCapacity === null
        ? formatTokens(source.contextUsed)
        : off
          ? 'Off'
          : 'Not reported';
  const rateText = off ? 'Off' : usageText(source).summary;
  const age = formatAgeLabel(source.sinceMs, p.nowMs, source.sinceSource);
  return [
    formatSoftwareLine(source),
    `${host?.connection === 'unavailable' ? 'Last known · ' : ''}${STATUS_PRESENTATION[source.status].label} · ${age}`,
    source.rates && !off ? usageText(source).tip : `Context · ${contextText} · ${rateText}`,
    formatPlanetCardTask(source).text,
  ];
}
