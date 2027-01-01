import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ICONS } from '../model/assets.ts';
import { formatCardRefLabel } from '../model/family.ts';
import { formatCardFlagTag, formatCardNumber, formatCardRowTooltip } from '../model/format/card.ts';
import { factoryCardTone, issueKindWords } from '../model/presentation.ts';
import type { Card } from '../model/types.ts';
import { type BadgeTone, badge } from '../ui/badge.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, toneColor } from '../ui/tokens.ts';
import { kindMark } from './kind-mark.ts';

export type IssueGlyphVariant = 'chip' | 'inline';

export interface IssueGlyphChipOptions {
  variant?: IssueGlyphVariant | undefined;
  highlighted: boolean;
  dimmed: boolean;
  selected: boolean;
  ambiguousNumbers?: ReadonlySet<number> | undefined;
  onClick: (cx: Context) => void;
}

type CardSemanticTone = ReturnType<typeof factoryCardTone>;

interface ResolvedIssuePresentation {
  cardTone: CardSemanticTone;
  refLabel: string;
  flagTag: string | null;
}

const CARD_TONE_TO_BADGE: Record<CardSemanticTone, BadgeTone> = {
  working: 'success',
  blocked: 'warning',
  done: 'info',
  idle: 'idle',
  error: 'danger',
  muted: 'muted',
  dim: 'dim',
  cyan: 'cyan',
  link: 'link',
  decision: 'amber',
  cardFlag: 'rose',
  discrepancy: 'violet',
  paused: 'slate',
  eventInspection: 'indigo',
  family: 'gold',
  kindRefactor: 'mint',
  contextFull: 'warning',
};

/**
 * Canonical card glyph mark for Factory stations (`variant: 'inline'`) and unclassified tray
 * (`variant: 'chip'`). Shape encodes issue kind, branch mark indicates a parent card, and color
 * encodes discrepancy > flag > family > kind precedence.
 */
export function issueGlyphChip(
  t: UiTokens,
  issue: Card,
  options: IssueGlyphChipOptions,
): NativeElement {
  const presentation = resolveIssuePresentation(issue, options);
  if (options.variant === 'inline') {
    return renderInlineGlyph(t, issue, presentation, options);
  }
  return renderChipGlyph(t, issue, presentation, options);
}

function resolveIssuePresentation(
  issue: Card,
  options: IssueGlyphChipOptions,
): ResolvedIssuePresentation {
  const cardTone = factoryCardTone(issue, options.highlighted);
  const refLabel =
    issue.number !== null
      ? formatCardRefLabel(
          issue.repository !== null ? `${issue.repository}#${issue.number}` : `#${issue.number}`,
          issue.repository,
          options.ambiguousNumbers,
        )
      : formatCardNumber(issue.number, issue.itemType);
  const flagTag = formatCardFlagTag(issue.flag);
  return {
    cardTone,
    refLabel,
    flagTag,
  };
}

function renderInlineGlyph(
  t: UiTokens,
  issue: Card,
  presentation: ResolvedIssuePresentation,
  options: IssueGlyphChipOptions,
): NativeElement {
  const color = toneColor(t, presentation.cardTone);
  const tip = formatCardRowTooltip(issue, presentation.refLabel, presentation.flagTag);

  const glyph = onPressClick(
    div()
      .id(`fg-${issue.id}`)
      .w(issue.isParent ? 2 * CONTROL.glyphSlotW : CONTROL.glyphSlotW)
      .h(CONTROL.glyphSlotH)
      .flex()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .tooltip(tip)
      .when(options.highlighted, (el) => el.bg(t.familyFill))
      .when(options.selected && !options.highlighted, (el) => el.bg(t.cyanFill))
      .when(options.selected, (el) => el.border(RULE.hairline).border_color(t.cyan))
      .when(options.dimmed, (el) => el.opacity(OPACITY.dimmed))
      .hover((s) => s.bg(t.hoverBg)),
    `fg-${issue.id}`,
    (_e, cx) => options.onClick(cx),
  ).child(kindMark(issue.kind, color, ICON_SIZE.xs));

  if (issue.isParent) {
    glyph.gap(SPACE.s2).child(svg(ICONS.branch).size(ICON_SIZE.xs).flex_none().text_color(t.link));
  }
  return glyph;
}

function renderChipGlyph(
  t: UiTokens,
  issue: Card,
  presentation: ResolvedIssuePresentation,
  options: IssueGlyphChipOptions,
): NativeElement {
  const tone = CARD_TONE_TO_BADGE[presentation.cardTone];
  const borderTone = issue.discrepancy !== null || issue.flag !== null ? 'tone' : 'hairline';
  const metaSuffix = `${issueKindWords(issue.kind)}${issue.kindSource !== null ? ` · ${issue.kindSource}` : ''}${presentation.flagTag !== null ? ` · ${presentation.flagTag}` : ''}`;

  return badge(t, {
    id: `glyph-${issue.id}`,
    tone,
    variant: 'chip',
    leadingZone: kindMark(issue.kind, toneColor(t, presentation.cardTone)),
    trailingZone: issue.isParent
      ? svg(ICONS.branch).size(ICON_SIZE.xs).flex_none().text_color(t.link)
      : undefined,
    highlighted: options.highlighted,
    borderTone,
    selected: options.selected,
    dimmed: options.dimmed,
    tooltip: `${presentation.refLabel} ${issue.title} (${metaSuffix})`,
    onClick: options.onClick,
  });
}
