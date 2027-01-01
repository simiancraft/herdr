import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { kindMark } from '../../../marks/kind-mark.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatCardRefLabel } from '../../../model/family.ts';
import {
  formatCardNumber,
  formatCardRowTooltip,
  shouldHideQueueCardPrefix,
} from '../../../model/format/card.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import { ISSUE_KIND_PRESENTATION } from '../../../model/presentation.ts';
import type { Card } from '../../../model/types.ts';
import type { ListItemTone } from '../../../ui/list-item.ts';
import { listItem } from '../../../ui/list-item.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, OPACITY, SPACE, TEXT_SIZE, toneColor } from '../../../ui/tokens.ts';

export interface StationLaneRowInput {
  readonly t: UiTokens;
  readonly card: Card;
  readonly rowHeight: number;
  readonly familyIdSet: ReadonlySet<string> | null;
  readonly zeroFamilyMatches: boolean;
  readonly ambiguousNumbers: ReadonlySet<number>;
  readonly nowMs: number;
}

/** Renders one virtualized card row inside the station queue list. */
export function renderStationLaneRow(input: StationLaneRowInput): NativeElement {
  const { t, card, rowHeight, familyIdSet, zeroFamilyMatches, ambiguousNumbers, nowMs } = input;
  const inFamily = familyIdSet?.has(card.id) ?? false;
  const dimMode: 'none' | 'marks' | 'row' =
    familyIdSet === null || inFamily ? 'none' : zeroFamilyMatches ? 'marks' : 'row';
  const dimMarks = dimMode === 'marks';
  const hasDiscrepancy = card.discrepancy !== null;
  const refLabel = resolveCardRefLabel(card, ambiguousNumbers);
  const rowTooltip = formatCardRowTooltip(card, refLabel);
  const titleLead = buildLaneRowTitleLead(t, card, refLabel, dimMarks);

  const hasFlag = card.flag !== null;
  const accentTone: ListItemTone = inFamily
    ? 'gold'
    : hasDiscrepancy
      ? dimMarks
        ? 'muted'
        : 'violet'
      : hasFlag
        ? dimMarks
          ? 'muted'
          : 'rose'
        : 'neutral';
  const showAccentBar = inFamily || hasDiscrepancy || hasFlag;

  const topRow = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s6)
    .child(titleLead)
    .when(card.placedAtMs !== null, (w) =>
      w.child(
        div()
          .flex_none()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textDim)
          .child(`Placed ${formatAgeLabel(card.placedAtMs, nowMs)}`),
      ),
    );
  const detailZone =
    card.waitReason !== null || hasDiscrepancy
      ? buildLaneRowDetail(t, card, hasDiscrepancy, dimMarks)
      : null;

  return v_flex()
    .w_full()
    .h(rowHeight)
    .flex_none()
    .pb(SPACE.s6)
    .child(
      listItem(t, {
        id: `lane-row-${card.id}`,
        kind: 'lane',
        surface: inFamily ? 'tinted' : 'card',
        tone: accentTone,
        accentBar: showAccentBar,
        fillHeight: true,
        dimmed: dimMode === 'row',
        interactive: true,
        tooltip: rowTooltip,
        titleZone: topRow,
        subtitleZone: detailZone,
      }),
    );
}

function buildLaneRowTitleLead(
  t: UiTokens,
  card: Card,
  refLabel: string,
  dimMarks: boolean,
): NativeElement {
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const hidePrefix = shouldHideQueueCardPrefix(card);

  const glyphEl = kindMark(card.kind, toneColor(t, meta.tone));
  if (dimMarks) {
    glyphEl.opacity(OPACITY.mutedRow);
  }

  const titleLead = h_flex().items_center().gap(SPACE.s6).min_w(SPACE.s0).child(glyphEl);
  if (card.isParent) {
    const mark = svg(ICONS.branch)
      .size(ICON_SIZE.sm)
      .flex_none()
      .text_color(t.link)
      .accessibility_label('Parent');
    if (dimMarks) mark.opacity(OPACITY.mutedRow);
    titleLead.child(mark);
  }

  return titleLead
    .when(!hidePrefix, (el) =>
      el.child(
        div()
          .flex_none()
          .text_size(TEXT_SIZE.body)
          .font_semibold()
          .text_color(t.textMuted)
          .child(refLabel),
      ),
    )
    .child(
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.lead)
        .text_color(t.text)
        .truncate()
        .child(card.title),
    );
}

function buildLaneRowDetail(
  t: UiTokens,
  card: Card,
  hasDiscrepancy: boolean,
  dimMarks: boolean,
): NativeElement {
  const detailEl = div()
    .text_size(TEXT_SIZE.compact)
    .text_color(hasDiscrepancy ? t.discrepancy : t.textDim)
    .truncate()
    .child(card.waitReason ?? 'Board discrepancy');
  if (dimMarks) {
    detailEl.opacity(OPACITY.mutedRow);
  }
  return detailEl;
}

function resolveCardRefLabel(card: Card, ambiguousNumbers: ReadonlySet<number>): string {
  if (card.number === null) {
    return formatCardNumber(card.number, card.itemType);
  }
  const rawRef = card.repository !== null ? `${card.repository}#${card.number}` : `#${card.number}`;
  return formatCardRefLabel(rawRef, card.repository, ambiguousNumbers);
}
