import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCardRefLabel } from '../../model/family.ts';
import { formatBodyStatusBadgeText, formatTokens } from '../../model/format/agent.ts';
import { formatCardFlagTag, formatCardNumber } from '../../model/format/card.ts';
import { contextBand } from '../../model/select/fleet.ts';
import type { AgentStatus, BlockedKind, Card } from '../../model/types.ts';
import { ISSUE_GLYPH_META, STATUS_META } from '../meta.ts';
import type { UiTokens } from '../theme.ts';

/** Status badge that always pairs color with a distinct glyph and text label. */
export function statusBadge(
  t: UiTokens,
  status: AgentStatus,
  options?: { compact?: boolean; suffix?: string; tooltip?: string; lastKnown?: boolean },
): NativeElement {
  const meta = STATUS_META[status];
  const color = meta.color(t);
  const fill = meta.fill(t);
  const text = formatBodyStatusBadgeText(meta.label, options);
  return h_flex()
    .flex_none()
    .items_center()
    .gap(5)
    .px(options?.compact ? 5 : 7)
    .py(2)
    .bg(fill)
    .border(1)
    .border_color(color)
    .text_size(11.5)
    .font_semibold()
    .text_color(color)
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
    .child(meta.glyph)
    .child(
      text.secondary !== null
        ? v_flex()
            .gap(1)
            .child(div().child(text.primary))
            .child(div().text_size(9.5).font_medium().text_color(t.textMuted).child(text.secondary))
        : text.primary,
    );
}

/** Blocked request kind tag (permission / question / auth). */
export function blockedKindBadge(t: UiTokens, kind: BlockedKind): NativeElement {
  return div()
    .px(6)
    .py(1)
    .border(1)
    .border_color(t.blocked)
    .text_size(10.5)
    .font_semibold()
    .text_color(t.blocked)
    .child(kind.toUpperCase());
}

/** Compact aligned metric row (12px value + muted label, optional second-line qualifier). */
export function metricPill(
  t: UiTokens,
  glyph: string,
  value: string,
  label: string,
  accent?: Color,
  options?: { id?: string; tooltip?: string; secondary?: string | null },
): NativeElement {
  const row = h_flex()
    .items_center()
    .gap(4)
    .text_size(12)
    .child(
      div()
        .text_color(accent ?? t.textDim)
        .child(glyph),
    )
    .child(
      div()
        .font_semibold()
        .text_color(accent ?? t.text)
        .child(value),
    )
    .child(div().text_size(11).text_color(t.textDim).child(label));

  const secondary = options?.secondary ?? null;
  if (secondary !== null) {
    return v_flex()
      .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
      .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
      .gap(1)
      .child(row)
      .child(div().text_size(10).text_color(t.textDim).child(secondary));
  }

  return row
    .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''));
}

/** Segmented context capacity indicator; explicitly renders unknown when capacity is missing. */
export function contextMeter(
  t: UiTokens,
  used: number | null,
  capacity: number | null,
  compact = false,
): NativeElement {
  const band = contextBand(used, capacity);
  const known = band !== 'unknown' && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const barColor: Color =
    band === 'unknown'
      ? t.textDim
      : band === 'full'
        ? t.contextFull
        : band === 'warm'
          ? t.cyan
          : t.working;
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : 'unknown';

  const segNodes: NativeElement[] = [];
  for (let i = 0; i < segments; i += 1) {
    const active = known && i < filled;
    segNodes.push(
      div()
        .h(compact ? 4 : 5)
        .flex_1()
        .border(1)
        .border_color(active ? barColor : t.hairline)
        .when(active, (el) => el.bg(barColor)),
    );
  }

  return v_flex()
    .w_full()
    .gap(3)
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .text_size(11)
        .child(div().text_color(t.textDim).child('CTX'))
        .child(
          div()
            .font_medium()
            .text_color(known ? t.textMuted : t.textDim)
            .child(label),
        ),
    )
    .child(h_flex().w_full().gap(2).children(segNodes));
}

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
  const meta = ISSUE_GLYPH_META[issue.kind];
  const color = options.selected ? t.cyan : options.highlighted ? t.familyHighlight : meta.color(t);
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
