import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCardRefLabel } from '../model/family.ts';
import { formatCardFlagTag, formatCardNumber } from '../model/format/card.ts';
import { factoryCardTone, ISSUE_KIND_PRESENTATION } from '../model/presentation.ts';
import type { Card } from '../model/types.ts';
import { toneColor, type UiTokens } from '../ui/tokens.ts';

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
  const color = toneColor(t, factoryCardTone(issue, options.highlighted));
  const bg = options.selected ? t.cyanFill : options.highlighted ? t.familyFill : t.cardBg;
  const border = options.selected
    ? t.cyan
    : options.highlighted
      ? t.familyHighlight
      : issue.discrepancy !== null
        ? t.discrepancy
        : issue.flag !== null
          ? t.cardFlag
          : t.hairline;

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

  return h_flex()
    .id(`glyph-${issue.id}`)
    .h(20)
    .px(5)
    .gap(3)
    .items_center()
    .bg(bg)
    .border(1)
    .border_color(border)
    .text_size(11)
    .text_color(color)
    .cursor_pointer()
    .when(options.dimmed, (el) => el.opacity(0.28))
    .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
    .tooltip(`${refLabel} ${issue.title} (${metaSuffix})`)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    })
    .child(meta.glyph)
    .when(issue.isParent, (el) => el.child(div().text_size(9.5).text_color(t.link).child('⑂')));
}
