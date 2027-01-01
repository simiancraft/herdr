import { h_flex, v_flex } from 'gpui-base';
import { type Context, div } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { actionTooltip } from '../../model/actions.ts';
import { ICONS } from '../../model/assets.ts';
import { formatContextShare } from '../../model/body/spec.ts';
import {
  formatPlanetCardTask,
  formatSoftwareLine,
  formatTokens,
} from '../../model/format/agent.ts';
import { formatConnection, formatMachineWorkingValue } from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { charsPerLine } from '../../model/format/lines.ts';
import { formatAgeLabel } from '../../model/format/time.ts';
import { rateLine, rateWords, usageSummary, usageText } from '../../model/format/usage.ts';
import { wayInto } from '../../model/nav/way-in.ts';
import { STATUS_PRESENTATION } from '../../model/presentation.ts';
import type { Body } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { Site } from './positions.ts';

/** The widest it gets, and the space it keeps to the edge of the map. */
export const INSPECT_W = 280;
export const INSPECT_EDGE = SPACE.s10;

interface DetailLine {
  readonly text: string;
  /** What the tooltip says where it is more than the text. */
  readonly tip?: string;
}

/** Pin the control surface so the user never has to chase an orbiting target. */
export function inspect(
  p: SpatialProps,
  site: Site,
  ancestor: Site | undefined,
  center: (cx: Context) => void,
  children: Site[],
  upperLeft: boolean,
) {
  const { t, camera } = p;
  const w = Math.min(INSPECT_W, Math.max(1, p.canvasWidth - 2 * INSPECT_EDGE));
  const panel = v_flex()
    .absolute()
    .left(INSPECT_EDGE)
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
  const way = wayInto(site.target, p.index);
  if (way)
    panel.child(
      button(t, {
        id: 'atlas-way-in',
        size: 'compact',
        tone: 'accent',
        icon: way.icon,
        label: way.label,
        tooltip: way.tooltip,
        onClick: (cx) => p.enterPlace(way, cx),
      }).accessibility_label(way.tooltip),
    );
  const chars = charsPerLine(w - 2 * (SPACE.s10 + RULE.hairline), TEXT_SIZE.body);
  // Without an id a line forgets the pointer at each redraw, and a moving map never shows its tooltip.
  for (const [i, { text, tip = text }] of detail(p, site.source, chars).entries())
    panel.child(
      div()
        .id(`atlas-line-${i}`)
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .truncate()
        .tooltip(tip)
        .child(text),
    );
  if (ancestor) {
    panel.child(
      button(t, {
        id: 'atlas-parent',
        size: 'sm',
        icon: ICONS.back,
        label: ancestor.name,
        tooltip: `Inspect ${ancestor.name}`,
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
  return panel.child(actions(p, site, center));
}

/** What is known about a place, a line each; the rates of a machine keep to `chars` characters. */
export function detail(p: SpatialProps, source: Site['source'], chars?: number): DetailLine[] {
  const off = p.snapshot.usage === 'off';
  if ('displayName' in source)
    return [
      { text: formatConnection(source.connection, source.lastSeenMs, p.nowMs) },
      { text: `${formatMachineWorkingValue(source)} working` },
      off ? { text: 'Tokens off' } : machineRates(p, source.id, chars),
    ];
  if ('planetIds' in source)
    return [
      { text: source.machineName },
      {
        text: `${formatCountNoun(source.planetIds.length, 'planet', 'planets')} · ${formatCountNoun(source.moonCount, 'moon', 'moons')}`,
      },
    ];
  const host = p.index.machineById.get(source.machineId);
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
        : 'Off';
  const age = formatAgeLabel(source.sinceMs, p.nowMs, source.sinceSource);
  return [
    { text: formatSoftwareLine(source) },
    {
      text: `${host?.connection === 'unavailable' ? 'Last known · ' : ''}${STATUS_PRESENTATION[source.status].label} · ${age}`,
    },
    off ? { text: `Context · ${contextText} · Off` } : agentUsage(source, chars),
    { text: formatPlanetCardTask(source).text },
  ];
}

/** What does not fit on the card, such as the share from the cache, is in the tooltip. */
function agentUsage(body: Body, chars = Number.POSITIVE_INFINITY): DetailLine {
  const { context, tip } = usageText(body);
  return { text: `${context}\n${rateLine(body, chars)}`, tip };
}

function machineRates(p: SpatialProps, machineId: string, chars?: number): DetailLine {
  const { rates, boundReason } = usageSummary(
    p.index.orderedBodies.filter((body) => body.machineId === machineId),
  );
  const whole = rateWords(rates);
  return {
    text: rateWords(rates, chars),
    tip: boundReason === null ? whole : `${whole}\n${boundReason}`,
  };
}

/** Terminal and Focus keep their words; beside them Center and Tree shrink to icons. */
function actions(p: SpatialProps, site: Site, center: (cx: Context) => void) {
  const { t } = p;
  const { source } = site;
  const body = 'role' in source ? source : null;
  const row = h_flex().items_center().gap(SPACE.s6);
  if (body) {
    const terminal = p.terminalAction(body);
    const focus = p.focusAction(body);
    row
      .child(
        button(t, {
          id: 'atlas-terminal',
          size: 'sm',
          icon: ICONS.terminal,
          label: 'Terminal',
          disabled: !terminal.available,
          tooltip: actionTooltip(terminal),
          onClick: (cx) => p.openTerminal(body, cx),
        }).accessibility_label('Open terminal'),
      )
      .child(
        button(t, {
          id: 'atlas-focus',
          size: 'sm',
          icon: ICONS.focus,
          label: 'Focus',
          disabled: !focus.available,
          tooltip: focus.available ? 'Show this terminal in the terminal area' : focus.reason,
          onClick: (cx) => p.focusAgent(body, cx),
        }).accessibility_label('Show this terminal in the terminal area'),
      );
  }
  return row
    .child(
      button(t, {
        id: 'atlas-center',
        size: 'sm',
        icon: ICONS.center,
        label: body ? undefined : 'Center',
        tooltip: 'Center the map here',
        onClick: center,
      }).accessibility_label('Center the map here'),
    )
    .child(
      button(t, {
        id: 'atlas-tree',
        size: 'sm',
        icon: ICONS.tree,
        label: body ? undefined : 'Tree',
        tooltip: 'Show in Tree',
        onClick: (cx) => p.showOther(site.target, cx),
      }).accessibility_label('Show in Tree'),
    );
}
