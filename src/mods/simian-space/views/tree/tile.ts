import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement, svg } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { onPointed } from '../../../../lib/simian-herdr-ui/adapter/pointed.ts';
import { moonLine } from '../../bodies/moon-line.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { contextMeter } from '../../marks/context-meter.ts';
import { actionTooltip } from '../../model/actions.ts';
import { ART, ICONS } from '../../model/assets.ts';
import { modelScale } from '../../model/body/orbit-rate.ts';
import {
  formatPlanetCardTask,
  formatTokens,
  hasReportedContext,
  planetCardPresentation,
} from '../../model/format/agent.ts';
import {
  attentionWords,
  formatConnection,
  formatSystemActivityLine,
} from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { formatShortAge } from '../../model/format/time.ts';
import { contextShare, usageText } from '../../model/format/usage.ts';
import { ROLE_ICON, STATUS_PRESENTATION } from '../../model/presentation.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import { contextBand } from '../../model/select/scan.ts';
import type { AgentStatus } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { segmentedProgress } from '../../ui/progress.ts';
import {
  HEADING_FONT,
  MOON_LINE_W,
  RULE,
  SPACE,
  TEXT_SIZE,
  textWidth,
  toneColor,
} from '../../ui/tokens.ts';
import type { Branch } from './branches.ts';

/** Width of a planet card kept for its disk, before the zoom. */
const DISK_W = 68;
/** Width of the place for the view button on a small card. */
const VIEW_SLOT_W = 24;

export function title(node: Branch): string {
  if (node.kind === 'machine') return node.value.displayName;
  if (node.kind === 'system') return node.value.name;
  return planetCardPresentation(node.value).heading;
}

/** Where the camera stands, read once for a whole drawing. */
export interface Lens {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

interface Actions {
  moving: boolean;
  radial: boolean;
  hovered: boolean;
  hover: (over: boolean, cx: Context) => void;
  view: (cx: Context) => void;
  fold: (cx: Context) => void;
  zoom: (id: string, cx: Context) => void;
  agent: (count: number, cx: Context) => void;
}

export function tile(
  p: SpatialProps,
  lens: Lens,
  node: Branch,
  selected: boolean,
  actions: Actions,
): NativeElement {
  const { camera, t } = p;
  const z = lens.zoom;
  const name = title(node);
  const action =
    node.kind === 'machine'
      ? node.children.length
        ? 'Collapse'
        : 'Expand'
      : node.kind === 'body'
        ? 'Inspect'
        : 'Open system';
  const root = div()
    .id(node.key)
    .absolute()
    .left(Math.round(lens.x + z * node.x))
    .top(Math.round(lens.y + z * (node.center - node.h / 2)))
    .w(Math.round(node.w * z))
    .h(Math.round(node.h * z))
    .overflow_hidden()
    .bg(selected ? t.scrimSelected : t.scrimCard)
    .border(selected ? RULE.medium : RULE.hairline)
    .border_color(selected ? t.cyan : node.children.length ? t.borderStrong : t.hairline)
    .font_family(HEADING_FONT)
    .text_color(t.text)
    .cursor_pointer()
    .hover((el) => el.bg(t.scrimCardHover).border_color(t.cyanMuted))
    .accessibility_label(`${action} ${name}`);
  if (actions.moving)
    root
      .transition('left', { duration: 220, easing: 'ease-out' })
      .transition('top', { duration: 220, easing: 'ease-out' });
  onPressClick(
    root,
    node.key,
    (e, cx) => {
      if (!camera.click()) return;
      if (node.kind === 'body') actions.agent(e.click_count, cx);
      else if (e.click_count <= 1) {
        if (node.kind === 'system') actions.view(cx);
        else actions.fold(cx);
      }
    },
    { onMouseDown: camera.hold?.() },
  );
  if (node.kind !== 'machine') onPointed(root, actions.hovered, actions.hover);
  if (z < 0.47 || (actions.radial && z < 0.7)) {
    const alert =
      node.kind === 'body'
        ? node.value.status === 'blocked' ||
          p.index.helperSummaryByBody.get(node.value.id)?.blocked.length
        : node.value.attentionCount;
    const failed =
      node.kind === 'body'
        ? node.value.status === 'error' ||
          p.index.attention.failed.some((b) => b.rootPlanetId === node.value.id)
        : (node.kind === 'machine' ? p.index.attention.byMachine : p.index.attention.bySystem).get(
            node.value.id,
          );
    if (node.kind === 'body' && z > 0.18) root.child(p.planet(node.value, Math.round(42 * z)));
    const sign = alert ? ICONS.attention : failed ? ICONS.failed : null;
    const color = alert ? t.attentionBeacon : failed ? t.error : t.text;
    const font = Math.min(12, Math.max(9, (node.w * z) / (node.kind === 'body' ? 12.6 : 12.2)));
    const chars = Math.max(
      1,
      Math.floor(
        (node.w * z - (node.kind === 'body' ? 42 * z : 0) - 5 - (sign ? font + SPACE.s2 : 0)) /
          (font * 0.64),
      ),
    );
    return root
      .tooltip(name)
      .flex()
      .items_center()
      .justify_center()
      .text_size(font)
      .child(
        iconWord({
          icon: sign,
          word: name.length <= chars ? name : `${name.slice(0, chars - 1)}…`,
          color,
          size: Math.round(font),
          gap: SPACE.s2,
        }),
      );
  }
  if (node.kind === 'body') planet(root, p, node, z, name, actions);
  else parentCard(root, p, node, z, name, actions);
  return root;
}

// Reserve the same space before hover, so neither labels nor hit targets shift.
function viewSlot(p: SpatialProps, node: Branch, z: number, actions: Actions) {
  const labeled = z >= 1;
  const vertical = labeled && node.kind === 'system';
  const width = vertical ? 32 : labeled ? 46 : VIEW_SLOT_W;
  const height = vertical ? 30 : 24;
  if (!actions.hovered) return div().w(width).h(height).flex_none();
  const view = button(p.t, {
    id: `${node.key}-view`,
    icon: ICONS.solarSystem,
    ...(labeled ? { label: 'View' } : {}),
    tooltip: 'View system',
    size: 'xs',
    onClick: actions.view,
  })
    .px(SPACE.s1)
    .gap(SPACE.s2)
    .w(width)
    .h(height)
    .flex_none()
    .accessibility_label('View system');
  return vertical ? view.flex_col().gap(SPACE.s0).line_height('11px') : view;
}

function parentCard(
  root: NativeElement,
  p: SpatialProps,
  node: Exclude<Branch, { kind: 'body' }>,
  z: number,
  name: string,
  actions: Actions,
) {
  const { t, index } = p;
  const machine = node.kind === 'machine';
  const count = node.value.attentionCount;
  const failed =
    (machine ? index.attention.byMachine : index.attention.bySystem).get(node.value.id) ?? 0;
  const warning = attentionWords(count, false, { compact: true, failed });
  // The line of a system says itself who needs the person and what failed; that of a machine does not.
  const words = machine ? attentionWords(count, false, { failed })?.text : undefined;
  const warningColor = count ? t.attentionBeacon : t.error;
  const source = machine
    ? (ART.galaxyVariants[
        (p.machineSlots?.get(node.value.id) ??
          p.snapshot.machines.findIndex((m) => m.id === node.value.id)) % ART.galaxyVariants.length
      ] ?? ART.galaxy)
    : ART.system;
  const counts = machine
    ? formatCountNoun(node.count, 'system', 'systems')
    : `${formatCountNoun(node.count, 'planet', 'planets')} · ${formatCountNoun(node.value.moonCount, 'moon', 'moons')}`;
  const detail = machine
    ? formatConnection(node.value.connection, node.value.lastSeenMs, p.nowMs)
    : formatSystemActivityLine({
        attentionCount: count,
        attentionLastKnown: count > 0 && node.value.unavailableAttentionCount === count,
        failed,
        working: { live: node.value.liveWorkingCount, lastKnown: node.value.lastKnownWorkingCount },
        rest: index.restBySystem.get(node.value.id),
        machineConnection: index.machineById.get(node.value.machineId)?.connection ?? 'unknown',
      });
  root.tooltip([name, counts, detail, words].filter(Boolean).join('\n'));
  const folded = !machine && node.count > 0 && !node.children.length;
  const label = h_flex().size_full().items_center();
  const stack = v_flex().flex_1().min_w(SPACE.s0).justify_center();
  const header = h_flex().w_full().items_center();
  const compact = z < 0.75;
  const size = Math.max(16, Math.round((machine ? 54 : 34) * z));
  const text = v_flex().flex_1().min_w(SPACE.s0);
  const line = Math.max(10, 16 * z);
  text.child(
    div()
      .truncate()
      .text_size(Math.max(TEXT_SIZE.tiny, (machine ? TEXT_SIZE.lead : TEXT_SIZE.body) * z))
      .line_height(`${line}px`)
      .child(
        folded && compact && warning
          ? iconWord({
              icon: warning.icon,
              word: `${warning.text} ${name}`,
              color: t.text,
              size: iconAt(TEXT_SIZE.body * z),
              gap: SPACE.s2,
            })
          : name,
      ),
  );
  if (!(compact || folded)) {
    const row = h_flex()
      .min_w(SPACE.s0)
      .gap(SPACE.s4)
      .text_color(t.textMuted)
      .text_size(TEXT_SIZE.caption * z)
      .line_height(`${line}px`)
      .child(
        div()
          .truncate()
          .child(machine ? counts : `${formatCountNoun(node.count, 'planet', 'planets')} ·`),
      );
    if (!machine)
      row.child(
        iconWord({
          ...ROLE_ICON.moon,
          word: String(node.value.moonCount),
          color: t.textMuted,
          size: iconAt(TEXT_SIZE.caption * z),
          gap: SPACE.s2,
        }).flex_none(),
      );
    text.child(row);
  }
  if (!(folded && compact))
    text.child(
      div()
        .truncate()
        .text_color(t.textMuted)
        .text_size(Math.max(TEXT_SIZE.tiny, TEXT_SIZE.caption * z))
        .line_height(`${line}px`)
        .child(
          warning
            ? iconWord({
                icon: warning.icon,
                word: warning.text,
                color: warningColor,
                size: iconAt(TEXT_SIZE.caption * z),
                gap: SPACE.s2,
              })
            : detail,
        ),
    );
  header
    .child(
      div()
        .w(size)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .child(image(source).size(folded ? Math.min(size, (compact ? 21 : 30) * z) : size)),
    )
    .child(text);
  const sideView = folded && compact;
  // On a small card the words take the place of the button until the card is pointed at.
  if (!(machine || sideView || (compact && !actions.hovered)))
    header.child(viewSlot(p, node, z, actions));
  stack.child(header);
  if (folded) stack.child(preview(p, node, z, sideView ? 24 : 0));
  label.child(stack);
  if (sideView) label.child(viewSlot(p, node, z, actions));
  const foldWords = `${node.children.length ? 'Collapse' : 'Expand'} ${name}`;
  if (node.count)
    label.child(
      button(t, {
        id: `${node.key}-fold`,
        icon: node.children.length ? ICONS.chevronDown : ICONS.chevronRight,
        size: 'xs',
        tone: 'ghost',
        tooltip: foldWords,
        onClick: actions.fold,
      })
        .w(Math.max(24, 26 * z))
        .h(Math.max(24, 32 * z))
        .accessibility_label(foldWords),
    );
  root.child(label);
}

function preview(p: SpatialProps, node: Branch, z: number, reserved: number) {
  const peers = p.index.peersBySystem.get(node.value.id) ?? [];
  const row = h_flex().id(`${node.key}-preview`).w_full().items_center().justify_center();
  const side = Math.max(
    4,
    Math.floor(
      (node.w * z - reserved - Math.max(24, 26 * z) - 4 - (peers.length > 8 ? 20 : 0)) / 8,
    ),
  );
  for (const body of peers.slice(0, 8)) {
    const status = STATUS_PRESENTATION[body.status];
    const label = `${body.label} · ${status.label}`;
    row.child(
      v_flex()
        .w(side)
        .id(`tree-small-${body.id}`)
        .items_center()
        .tooltip(label)
        .accessibility_label(label)
        .child(p.planet(body, Math.min(side, Math.round(15 * z))))
        .child(smallState(p, status, Math.min(side, Math.max(8, 11 * z)))),
    );
  }
  if (peers.length > 8)
    row.child(
      div()
        .text_size(TEXT_SIZE.mini)
        .child(`+${peers.length - 8}`),
    );
  return row;
}

/** The icon beside a text of this size: as high as its letters, and never too small to read. */
function iconAt(font: number): number {
  return Math.max(10, Math.round(font * 1.15));
}

/** The state under a small planet: its icon, or its color alone where no icon can be read. */
function smallState(
  { t }: SpatialProps,
  status: (typeof STATUS_PRESENTATION)[AgentStatus],
  room: number,
): NativeElement {
  const color = toneColor(t, status.tone);
  const box = div().h(room).flex().items_center();
  if (status.icon === null) return box;
  return box.child(
    room < 9
      ? div().size(SPACE.s5).rounded_full().bg(color)
      : svg(status.icon).size(Math.round(room)).flex_none().text_color(color),
  );
}

function planet(
  root: NativeElement,
  p: SpatialProps,
  node: Extract<Branch, { kind: 'body' }>,
  z: number,
  name: string,
  actions: Actions,
) {
  const parent = node.value;
  const { t, index } = p;
  const selected = p.selection.kind === 'body' ? index.bodyById.get(p.selection.bodyId) : null;
  const body = selected?.rootPlanetId === parent.id ? selected : parent;
  const details = planetCardPresentation(body);
  const elapsed = formatShortAge(body.sinceMs, p.nowMs, body.sinceSource) ?? '–';
  const status = STATUS_PRESENTATION[body.status];
  const lastKnown = isHostUnavailable(body, index);
  const summary = index.helperSummaryByBody.get(parent.id);
  const requests =
    summary?.blocked.filter((m) => m.id !== body.id && !isHostUnavailable(m, index)) ?? [];
  const failure = summary?.total
    ? index.attention.failed.find(
        (m) =>
          m.rootPlanetId === parent.id &&
          m.id !== body.id &&
          m.id !== parent.id &&
          !isHostUnavailable(m, index),
      )
    : undefined;
  const ownRequest = body.status === 'blocked' && !lastKnown;
  const waiting = ownRequest
    ? undefined
    : (requests[0] ?? (body.status === 'error' ? undefined : failure));
  const task = formatPlanetCardTask(body);
  const context = hasReportedContext([body]) && p.snapshot.usage !== 'off';
  const heading = body === parent ? name : details.heading;
  const state = `${status.label}${lastKnown ? ' · Last known' : ''}`;
  const alert = waiting
    ? requests.length > 1
      ? `${requests.length} helpers need you`
      : requests.length
        ? `${waiting.label} needs you`
        : `${waiting.label} failed`
    : null;
  root.tooltip(
    [
      body === parent ? heading : `Moon ${heading}`,
      body === parent ? null : `Parent ${name}`,
      details.subtitle,
      details.modelLine,
      `${state} · ${elapsed}`,
      alert,
      task.text,
      summary?.total ? formatCountNoun(summary.total, 'moon', 'moons') : null,
      context && body.contextUsed !== null
        ? [
            'CTX',
            formatTokens(body.contextUsed),
            body.contextCapacity === null ? null : `/ ${formatTokens(body.contextCapacity)}`,
          ]
            .filter(Boolean)
            .join(' ')
        : null,
      p.snapshot.usage === 'off' ? null : usageText(body).tip,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  const helpers = (index.moonsByParent.get(parent.id) ?? []).slice(0, 4);
  const diameter = Math.round(52 * z * Math.min(1, modelScale(parent)));
  // Only the stack on the right owns helper input.
  const disk = p.planet(parent, diameter, helpers);
  const content = h_flex()
    .size_full()
    .items_center()
    .pr(SPACE.s4)
    .child(
      h_flex()
        .w(DISK_W * z)
        .flex_none()
        .items_center()
        .justify_center()
        .child(disk),
    );
  const info = v_flex()
    .min_w(SPACE.s0)
    .flex_1()
    .justify_center()
    .py(SPACE.s6 * z);
  const line = Math.max(10, 14 * z);
  // What the disk, the moons, and under the pointer the button leave. Where a state does not fit
  // whole, its sign stands alone, and the tooltip has the word.
  const isViewBeside = z < 0.8 && actions.hovered;
  const wordsW =
    (node.w - DISK_W) * z -
    SPACE.s4 -
    (isViewBeside ? VIEW_SLOT_W : 0) -
    (helpers.length ? MOON_LINE_W : 0);
  const stateSize = Math.max(TEXT_SIZE.tiny, TEXT_SIZE.body * z);
  const isStateWhole =
    textWidth(`${state} ${elapsed}`, stateSize) + iconAt(stateSize) + SPACE.s3 <= wordsW;
  const header = h_flex()
    .gap(SPACE.s2)
    .w_full()
    .items_center()
    .child(
      div()
        .flex_1()
        .min_w(SPACE.s0)
        .truncate()
        .text_size(Math.max(TEXT_SIZE.mini, TEXT_SIZE.bodyLg * z))
        .line_height(`${line}px`)
        .child(
          iconWord({
            ...ROLE_ICON[body === parent ? 'planet' : 'moon'],
            word: heading,
            color: ownRequest ? t.attentionBeacon : t.text,
            size: iconAt(TEXT_SIZE.bodyLg * z),
          }),
        ),
    );
  if (z >= 0.8) {
    header.child(viewSlot(p, node, z, actions));
    const opening = p.terminalAction(body);
    const available = opening.available && !lastKnown;
    const hint = lastKnown ? 'Machine unavailable' : actionTooltip(opening);
    header.child(
      button(t, {
        id: `tree-terminal-${body.id}`,
        icon: ICONS.terminal,
        ...(z >= 1.15 ? { label: 'Terminal' } : {}),
        size: 'xs',
        tooltip: hint,
        disabled: !available,
        onClick: (cx) => {
          if (p.camera.click()) p.openTerminal(body, cx);
        },
      })
        .px(SPACE.s2)
        .h(24)
        .flex_none()
        .accessibility_label('Open terminal'),
    );
  }
  info.child(header).child(
    h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .text_size(Math.max(TEXT_SIZE.tiny, TEXT_SIZE.body * z))
      .line_height(`${line}px`)
      .child(
        iconWord({
          icon: status.icon,
          word: isStateWhole ? state : '',
          ...(isStateWhole ? {} : { spoken: state }),
          color: lastKnown ? t.textMuted : toneColor(t, status.tone),
          size: iconAt(TEXT_SIZE.body * z),
          gap: SPACE.s3,
        }),
      )
      .child(div().flex_none().text_color(t.textMuted).child(elapsed)),
  );
  const message = div()
    .w_full()
    .truncate()
    .line_height(`${line}px`)
    .text_size(Math.max(TEXT_SIZE.tiny, TEXT_SIZE.compact * z));
  if (waiting && alert) {
    const id = z < 0.74 ? `tree-mini-${waiting.id}` : `tree-request-${waiting.id}`;
    info.child(
      onPressClick(
        message
          .id(id)
          .tooltip([alert, formatPlanetCardTask(waiting).text].join('\n'))
          .child(
            iconWord({
              icon: requests.length ? ICONS.attention : ICONS.failed,
              word: alert,
              color: requests.length ? t.attentionBeacon : t.error,
              size: iconAt(TEXT_SIZE.compact * z),
              gap: SPACE.s3,
            }),
          ),
        id,
        (_, cx) => {
          if (p.camera.click()) p.select({ kind: 'body', bodyId: waiting.id }, cx);
        },
      ),
    );
  } else
    info.child(
      message
        .id(`tree-task-${body.id}`)
        .text_color(task.quiet ? t.textMuted : t.text)
        .tooltip(task.text)
        .child(task.text),
    );
  if (context) {
    if (z >= 0.95)
      info.child(
        contextMeter(t, body.contextUsed, body.contextCapacity, true, p.snapshot.usage).line_height(
          '12px',
        ),
      );
    else {
      const share = contextShare(body);
      const band = contextBand(body.contextUsed, body.contextCapacity);
      info.child(
        segmentedProgress(t, {
          segments: 6,
          size: 'sm',
          known: share !== null,
          filled: Math.round(6 * (share ?? 0)),
          tone: band === 'full' ? 'full' : band === 'warm' ? 'cyan' : 'success',
        }),
      );
    }
  }
  content.child(info);
  if (isViewBeside) content.child(viewSlot(p, node, z, actions));
  if (helpers.length) {
    content.child(
      moonLine(
        t,
        parent,
        index.moonsByParent.get(parent.id) ?? [],
        node.h * z - 4,
        'tree',
        body.id,
        p.planet,
        (id, cx) => {
          if (p.camera.click()) p.select({ kind: 'body', bodyId: id }, cx);
        },
        (id, cx) => {
          if (p.camera.click()) actions.zoom(id, cx);
        },
      ),
    );
  }
  root.child(content);
}
