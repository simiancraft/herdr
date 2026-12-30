import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { bodyLabel, formatMoonWaitingDescendants } from '../../../model/format/agent.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../../model/select/subtree.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** Renders the parent-planet jump chip shown when zoomed into a moon. */
export function renderParentJumpLink(
  t: UiTokens,
  parent: Body,
  onZoomPlanet: (planetId: string, cx: Context) => void,
): NativeElement {
  return h_flex()
    .id('jump-parent-planet')
    .px(SPACE.s10)
    .py(SPACE.s5)
    .gap(SPACE.s6)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.borderStrong)
    .text_size(TEXT_SIZE.body)
    .text_color(t.cyanMuted)
    .cursor_pointer()
    .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
    .on_click((_e, cx) => {
      onZoomPlanet(parent.id, cx);
    })
    .child(`Parent planet: ${parent.label} (${parent.address}) ->`);
}

/** Renders the direct moons list below the enlarged Planet body. */
export function renderDirectMoonsSection(opts: {
  t: UiTokens;
  moons: readonly Body[];
  selection: SelectionTarget;
  index: SnapshotIndex;
  nowMs: number;
  onZoomPlanet: (planetId: string, cx: Context) => void;
}): NativeElement {
  const { t, moons, selection, index, nowMs, onZoomPlanet } = opts;
  return v_flex()
    .items_center()
    .gap(SPACE.s6)
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.textMuted)
        .child(`Direct moons (${moons.length})`),
    )
    .child(
      h_flex()
        .gap(SPACE.s10)
        .flex_wrap()
        .justify_center()
        .children(
          moons.map((m) => renderDirectMoonChip(t, m, selection, index, nowMs, onZoomPlanet)),
        ),
    );
}

function renderDirectMoonChip(
  t: UiTokens,
  moon: Body,
  selection: SelectionTarget,
  index: SnapshotIndex,
  nowMs: number,
  onZoomPlanet: (planetId: string, cx: Context) => void,
): NativeElement {
  const moonSelected = selection.kind === 'body' && selection.bodyId === moon.id;
  const waitingBelow = summarizeHelpersBelow(moon.id, index).blocked.length;
  const statusBorder =
    moon.status === 'error'
      ? t.error
      : hasWaitingInSubtree(moon, index)
        ? t.blocked
        : moon.status === 'working'
          ? t.working
          : t.hairline;
  const badgeSuffix =
    moon.status === 'blocked' && moon.sinceMs !== null
      ? formatAgeLabel(moon.sinceMs, nowMs, moon.sinceSource)
      : moon.status === 'error'
        ? (formatMoonWaitingDescendants(waitingBelow) ?? undefined)
        : undefined;

  return div()
    .id(`orbit-moon-${moon.id}`)
    .p(SPACE.s2)
    .border(RULE.strong)
    .border_color(moonSelected ? t.cyan : t.transparent)
    .cursor_pointer()
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => onZoomPlanet(moon.id, cx))
    .child(
      h_flex()
        .px(SPACE.s10)
        .py(SPACE.s6)
        .gap(SPACE.s8)
        .items_center()
        .bg(moonSelected ? t.cyanFill : t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(statusBorder)
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .font_semibold()
            .text_color(t.text)
            .child(bodyLabel(moon)),
        )
        .child(
          statusBadge(t, moon.status, {
            compact: true,
            lastKnown: isHostUnavailable(moon, index),
            ...(badgeSuffix !== undefined ? { suffix: badgeSuffix } : {}),
          }),
        ),
    );
}
