import type { Context, NativeElement } from 'gpui-kit';
import { formatCardRefLabel } from '../model/family.ts';
import { formatCardFlagTag, formatCardNumber } from '../model/format/card.ts';
import { factoryCardTone, ISSUE_KIND_PRESENTATION } from '../model/presentation.ts';
import type { Card } from '../model/types.ts';
import { type BadgeTone, badge } from '../ui/badge.ts';
import type { UiTokens } from '../ui/tokens.ts';

const CARD_TONE_TO_BADGE: Record<ReturnType<typeof factoryCardTone>, BadgeTone> = {
  working: 'working',
  blocked: 'blocked',
  done: 'done',
  idle: 'idle',
  error: 'error',
  muted: 'muted',
  dim: 'dim',
  cyan: 'cyan',
  link: 'link',
  decision: 'decision',
  cardFlag: 'flag',
  discrepancy: 'discrepancy',
  paused: 'paused',
  eventInspection: 'inspection',
  family: 'family',
  kindRefactor: 'refactor',
  contextFull: 'blocked',
};

/** Card glyph chip for Factory unclassified tray (shape = kind, branch mark = parent, color = discrepancy/flag). */
export function issueGlyphChip(
  t: UiTokens,
  issue: Card,
  options: {
    highlighted: boolean;
    dimmed: boolean;
    selected: boolean;
    ambiguousNumbers?: ReadonlySet<number> | undefined;
    onClick: (cx: Context) => void;
  },
): NativeElement {
  const meta = ISSUE_KIND_PRESENTATION[issue.kind];
  const tone = CARD_TONE_TO_BADGE[factoryCardTone(issue, options.highlighted)];
  const borderTone = issue.discrepancy !== null || issue.flag !== null ? 'tone' : 'hairline';

  const refLabel =
    issue.number !== null
      ? formatCardRefLabel(
          issue.repository !== null ? `${issue.repository}#${issue.number}` : `#${issue.number}`,
          issue.repository,
          options.ambiguousNumbers,
        )
      : formatCardNumber(issue.number, issue.itemType);
  const flagTag = formatCardFlagTag(issue.flag);
  const metaSuffix = `${meta.label}${issue.kindSource !== null ? ` · ${issue.kindSource}` : ''}${flagTag !== null ? ` · ${flagTag}` : ''}`;

  return badge(t, {
    id: `glyph-${issue.id}`,
    tone,
    variant: 'chip',
    glyph: meta.glyph,
    trailingGlyph: issue.isParent ? '⑂' : undefined,
    trailingTone: 'link',
    highlighted: options.highlighted,
    borderTone,
    selected: options.selected,
    dimmed: options.dimmed,
    tooltip: `${refLabel} ${issue.title} (${metaSuffix})`,
    onClick: options.onClick,
  });
}
