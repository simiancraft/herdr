import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { contextMeter } from '../../marks/context-meter.ts';
import { ART, ICONS } from '../../model/assets.ts';
import { modelScale } from '../../model/body/orbit-rate.ts';
import { formatPlanetCardTask, planetCardPresentation } from '../../model/format/agent.ts';
import {
  formatAttentionBadge,
  formatConnection,
  formatSystemActivityLine,
} from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { formatShortAge } from '../../model/format/time.ts';
import { usageText } from '../../model/format/usage.ts';
import { STATUS_PRESENTATION } from '../../model/presentation.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { Body } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { HEADING_FONT, RULE, SPACE, TEXT_SIZE, toneColor } from '../../ui/tokens.ts';
import type { Branch } from './branches.ts';

export function title(node: Branch): string {
  if (node.kind === 'machine') return node.value.displayName;
  if (node.kind === 'system') return node.value.name;
  return planetCardPresentation(node.value).heading;
}

export function tile(
  p: SpatialProps,
  node: Branch,
  selected: boolean,
  activate: (cx: Context) => void,
): NativeElement {
  const { camera, t } = p;
  const zoom = camera.zoom;
  const name = title(node);
  const action = node.count ? (node.children.length ? 'Collapse' : 'Expand') : 'Inspect';
  const root = div()
    .id(node.key)
    .absolute()
    .left(Math.round(camera.x + zoom * (node.x - node.w / 2)))
    .top(Math.round(camera.y + zoom * node.y))
    .w(Math.round(node.w * zoom))
    .h(Math.round(node.h * zoom))
    .overflow_hidden()
    .bg(selected ? t.scrimSelected : t.scrimCard)
    .border(selected ? RULE.medium : RULE.hairline)
    .border_color(selected ? t.cyan : node.children.length ? t.borderStrong : t.hairline)
    .font_family(HEADING_FONT)
    .text_color(t.text)
    .cursor_pointer()
    .hover((el) => el.bg(t.scrimCardHover).border_color(t.cyanMuted))
    .accessibility_label(`${action} ${name}`)
    .tooltip(
      node.kind === 'body' && p.snapshot.usage !== 'off'
        ? `${action} ${name}\n${usageText(node.value).tip}`
        : `${action} ${name}`,
    );
  onPressClick(root, node.key, (e, cx) => {
    if (!camera.dragged && e.click_count <= 1) activate(cx);
  });
  if (node.kind === 'body') return root.child(planet(p, node.value, zoom, name));
  const machine = node.kind === 'machine';
  const count = node.value.attentionCount;
  const failed =
    (machine ? p.index.attention.byMachine : p.index.attention.bySystem).get(node.value.id) ?? 0;
  if (zoom < 0.6) {
    const warning = formatAttentionBadge(count, false, { compact: true, failed });
    return root.child(
      v_flex()
        .size_full()
        .items_center()
        .justify_center()
        .text_color(count ? t.attentionBeacon : failed ? t.error : t.text)
        .text_size(TEXT_SIZE.caption)
        .child(div().truncate().child(name))
        .when(warning !== null, (el) => el.child(div().child(warning ?? ''))),
    );
  }
  const source = machine
    ? (ART.galaxyVariants[
        (p.machineSlots?.get(node.value.id) ??
          p.snapshot.machines.findIndex((m) => m.id === node.value.id)) % ART.galaxyVariants.length
      ] ?? ART.galaxy)
    : ART.system;
  const size = Math.round((machine ? 86 : 60) * zoom);
  const counts = machine
    ? formatCountNoun(node.count, 'system', 'systems')
    : formatCountNoun(node.count, 'planet', 'planets');
  const detail = machine
    ? formatConnection(node.value.connection, node.value.lastSeenMs, p.nowMs)
    : formatCountNoun(node.value.moonCount, 'moon', 'moons');
  const label = h_flex()
    .size_full()
    .items_center()
    .px(zoom < 0.5 ? SPACE.s2 : SPACE.s8)
    .gap(SPACE.s6)
    .child(image(source).size(size).flex_none());
  if (zoom < 0.32)
    return label
      .justify_center()
      .when(node.value.attentionCount > 0, (el) =>
        el.child(div().text_color(t.attentionBeacon).text_size(TEXT_SIZE.subhead).child('!')),
      );
  const activity = machine
    ? count > 0 && node.value.connection === 'connected'
      ? `! ${formatCountNoun(count, 'request', 'requests')}`
      : detail
    : formatSystemActivityLine({
        attentionCount: count,
        attentionLastKnown: count > 0 && node.value.unavailableAttentionCount === count,
        working: { live: node.value.liveWorkingCount, lastKnown: node.value.lastKnownWorkingCount },
        bodyCount: node.count + node.value.moonCount,
        machineConnection: p.index.machineById.get(node.value.machineId)?.connection ?? 'unknown',
      });
  const info = v_flex()
    .min_w(SPACE.s0)
    .flex_1()
    .gap(SPACE.s3)
    .child(
      div()
        .truncate()
        .text_size(Math.max(TEXT_SIZE.subhead, TEXT_SIZE.titleSm * zoom))
        .child(name),
    );
  if (zoom >= 0.8)
    info.child(
      div()
        .truncate()
        .text_size(TEXT_SIZE.caption * Math.min(1.25, Math.max(zoom, 0.9)))
        .text_color(t.textMuted)
        .child(machine ? counts : `${counts} · ${detail}`),
    );
  if (zoom >= 0.44 || count > 0 || failed)
    info.child(
      div()
        .truncate()
        .text_size(Math.max(TEXT_SIZE.body, TEXT_SIZE.caption * zoom))
        .text_color(count > 0 ? t.blocked : failed ? t.error : t.textMuted)
        .child(failed ? (formatAttentionBadge(count, false, { failed }) ?? activity) : activity),
    );
  label.child(info);
  if (node.count)
    label.child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.body * zoom)
        .text_color(node.children.length ? t.cyan : t.textMuted)
        .child(node.children.length ? '▾' : '▸'),
    );
  return root.child(label);
}

function planet(p: SpatialProps, parent: Body, z: number, name: string) {
  const { t } = p;
  const selected = p.selection.kind === 'body' ? p.index.bodyById.get(p.selection.bodyId) : null;
  const body = selected?.rootPlanetId === parent.id ? selected : parent;
  const details = planetCardPresentation(body);
  const elapsed = formatShortAge(body.sinceMs, p.nowMs, body.sinceSource);
  const status = STATUS_PRESENTATION[body.status];
  const lastKnown = isHostUnavailable(body, p.index);
  const summary = p.index.helperSummaryByBody.get(parent.id);
  const moons = summary?.total ?? 0;
  const requests =
    summary?.blocked.filter((m) => m.id !== body.id && !isHostUnavailable(m, p.index)) ?? [];
  const failure = moons
    ? p.index.attention.failed.find(
        (m) =>
          m.rootPlanetId === parent.id &&
          m.id !== body.id &&
          m.id !== parent.id &&
          !isHostUnavailable(m, p.index),
      )
    : undefined;
  const waiting = requests[0] ?? failure;
  const alertText =
    requests.length > 1
      ? `! ${requests.length} helpers ask`
      : requests.length
        ? `! ${waiting?.label} asks`
        : `× ${failure?.label} failed`;
  const task = formatPlanetCardTask(body);
  const content = v_flex()
    .size_full()
    .items_center()
    .justify_between()
    .px(Math.round(SPACE.s10 * z))
    .py(Math.round(SPACE.s8 * z));
  const ownRequest = body.status === 'blocked' && !lastKnown;
  const heading = body === parent ? name : `☾ ${details.heading}`;
  if (z >= 0.29 || ownRequest || waiting)
    content.child(
      div()
        .max_w_full()
        .truncate()
        .text_color(ownRequest ? t.attentionBeacon : t.text)
        .text_size(Math.max(TEXT_SIZE.mini, TEXT_SIZE.titleXs * z))
        .child(ownRequest && z < 0.55 ? `! ${heading}` : heading),
    );
  if (body !== parent && z < 0.8)
    content.child(
      div().max_w_full().truncate().text_color(t.cyan).text_size(TEXT_SIZE.mini).child(`↰ ${name}`),
    );
  if (waiting && z < 0.74) {
    const id = `tree-mini-${waiting.id}`;
    content.child(
      onPressClick(
        div()
          .id(id)
          .w_full()
          .truncate()
          .text_center()
          .text_color(requests.length ? t.attentionBeacon : t.error)
          .bg(t.dialogPlate)
          .text_size(z < 0.45 ? TEXT_SIZE.mini : TEXT_SIZE.caption)
          .tooltip(alertText)
          .child(
            z < 0.45 && requests.length <= 1
              ? `${requests.length ? '!' : '×'} ${waiting.label}`
              : alertText,
          ),
        id,
        (_, cx) => {
          if (!p.camera.dragged) p.select({ kind: 'body', bodyId: waiting.id }, cx);
        },
      ),
    );
  }
  if (z >= 0.8)
    content.child(
      div()
        .max_w_full()
        .truncate()
        .text_color(t.textMuted)
        .text_size(TEXT_SIZE.caption * Math.max(z, 0.9))
        .child(body === parent ? (details.modelLine ?? details.subtitle) : `↰ ${name}`),
    );
  content.child(family(p, parent, body, z));
  if (z >= 0.55)
    content.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .text_size(TEXT_SIZE.body * Math.max(z, 0.85))
        .child(
          div()
            .truncate()
            .text_color(lastKnown ? t.textMuted : toneColor(t, status.tone))
            .child(`${status.glyph} ${status.label}${lastKnown ? ' · Last known' : ''}`),
        )
        .child(
          div()
            .text_color(t.textMuted)
            .child(elapsed ?? '–'),
        ),
    );
  if (z >= 0.74) {
    content.child(contextMeter(t, body.contextUsed, body.contextCapacity, true, p.snapshot.usage));
    content.child(
      div()
        .w_full()
        .text_size(TEXT_SIZE.compact * Math.max(z, 0.9))
        .truncate()
        .text_color(task.quiet ? t.textMuted : t.text)
        .id(`tree-task-${body.id}`)
        .tooltip(task.text)
        .child(task.text),
    );
    const footer = h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .text_size(TEXT_SIZE.caption)
      .text_color(t.textMuted)
      .child(
        waiting
          ? button(t, {
              id: `tree-request-${waiting.id}`,
              label: alertText,
              tooltip: alertText,
              size: 'xs',
              tone: requests.length ? 'attention' : 'danger',
              onClick: (cx) => {
                if (!p.camera.dragged) p.select({ kind: 'body', bodyId: waiting.id }, cx);
              },
            })
          : div()
              .truncate()
              .child(
                [
                  body.rates ? usageText(body).compact : null,
                  moons ? formatCountNoun(moons, 'moon', 'moons') : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
              ),
      );
    const available = p.canPeek(body) && !lastKnown;
    const hint = available
      ? 'Look at terminal (read only)'
      : lastKnown
        ? 'Machine unavailable'
        : body.paneId === null
          ? 'No attached terminal pane'
          : 'Available for connected Live terminals';
    footer.child(
      button(t, {
        id: `tree-peek-${body.id}`,
        label: 'Peek',
        size: 'xs',
        icon: ICONS.peek,
        tooltip: hint,
        disabled: !available,
        onClick: (cx) => {
          if (!p.camera.dragged) p.peek(body, cx);
        },
      }),
    );
    content.child(footer);
  }
  return content;
}

/** Hold the primary body in a fixed slot. Helpers have stationary hit areas even
 * while their surfaces turn. A selected helper lends the tile its readouts. */
function family(p: SpatialProps, parent: Body, selected: Body, z: number) {
  const slot = 120 * z;
  const frame = h_flex()
    .relative()
    .w_full()
    .h(slot)
    .flex_none()
    .justify_center()
    .items_center()
    .child(p.planet(parent, Math.max(1, Math.round(80 * modelScale(parent) * z))));
  if (z < 0.68) return frame;
  const helpers = p.index.moonsByParent.get(parent.id) ?? [];
  const count = Math.min(helpers.length, 4);
  const side = Math.round(29 * z);
  for (let i = 0; i < count; i++) {
    const moon = helpers[i];
    if (!moon) continue;
    const info = STATUS_PRESENTATION[moon.status];
    const label = `${moon.label} · ${info.label}`;
    frame.child(
      onPressClick(
        h_flex()
          .absolute()
          .right(SPACE.s0)
          .top((slot - count * side) / 2 + i * side)
          .size(side)
          .justify_center()
          .items_center()
          .id(`tree-moon-${moon.id}`)
          .accessibility_label(label)
          .tooltip(label)
          .border(RULE.hairline)
          .border_color(
            selected === moon
              ? p.t.cyan
              : moon.status === 'blocked' && !isHostUnavailable(moon, p.index)
                ? p.t.attentionBeacon
                : p.t.hairline,
          )
          .cursor_pointer()
          .hover((el) => el.bg(p.t.hoverBg).border_color(p.t.cyanMuted)),
        `tree-moon-${moon.id}`,
        (_, cx) => {
          if (!p.camera.dragged) p.select({ kind: 'body', bodyId: moon.id }, cx);
        },
      ).child(p.planet(moon, Math.round(17 * modelScale(moon) * z))),
    );
  }
  return frame;
}
