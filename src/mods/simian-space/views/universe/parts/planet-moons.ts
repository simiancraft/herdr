import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatMoonWaitingDescendants } from '../../../model/format/agent.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../../model/select/subtree.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { type CardTone, card } from '../../../ui/card.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** Renders the parent-planet jump chip shown when zoomed into a moon. */
export function renderParentJumpLink(
  t: UiTokens,
  parent: Body,
  onZoomPlanet: (planetId: string, cx: Context) => void,
): NativeElement {
  return button(t, {
    id: 'jump-parent-planet',
    icon: ICONS.back,
    label: parent.label,
    tooltip: `Parent planet: ${parent.label} (${parent.address})`,
    tone: 'quiet',
    size: 'md',
    onClick: (cx) => onZoomPlanet(parent.id, cx),
  });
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
  const statusTone: CardTone =
    moon.status === 'error'
      ? 'danger'
      : hasWaitingInSubtree(moon, index)
        ? 'warning'
        : moon.status === 'working'
          ? 'success'
          : 'muted';
  const badgeSuffix =
    moon.status === 'blocked' && moon.sinceMs !== null
      ? formatAgeLabel(moon.sinceMs, nowMs, moon.sinceSource)
      : moon.status === 'error'
        ? (formatMoonWaitingDescendants(waitingBelow) ?? undefined)
        : undefined;

  return onPressClick(
    div()
      .id(`orbit-moon-${moon.id}`)
      .p(SPACE.s2)
      .border(RULE.strong)
      .border_color(moonSelected ? t.cyan : t.transparent)
      .cursor_pointer()
      .hover((s) => s.border_color(t.cyan)),
    `orbit-moon-${moon.id}`,
    (_e, cx) => onZoomPlanet(moon.id, cx),
    { stopPropagation: false },
  ).child(
    card(t, {
      layout: 'inline',
      surface: 'dense',
      tone: statusTone,
      fullWidth: false,
      padding: 'pill',
      gap: 'compact',
      selected: moonSelected,
      itemZones: [
        div()
          .text_size(TEXT_SIZE.bodyLg)
          .font_semibold()
          .text_color(t.text)
          .child(iconWord({ ...ROLE_ICON[moon.role], word: moon.label, color: t.text })),
        statusBadge(t, moon.status, {
          compact: true,
          lastKnown: isHostUnavailable(moon, index),
          ...(badgeSuffix !== undefined ? { suffix: badgeSuffix } : {}),
        }),
      ],
    }),
  );
}
