import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { messageLine } from '../../model/format/request.ts';
import type { UiTokens } from '../theme.ts';

/** 1px horizontal hairline divider. */
export function hairlineH(t: UiTokens): NativeElement {
  return div().w_full().h(1).flex_none().bg(t.hairline);
}

/** Uppercase section eyebrow used above square cards (Endless Space 2 external headings). */
export function sectionEyebrow(
  t: UiTokens,
  title: string,
  rightContent?: string | NativeElement,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .pb(4)
    .child(div().text_size(11).font_semibold().text_color(t.textMuted).child(title.toUpperCase()))
    .when(rightContent !== undefined && rightContent !== '', (el) =>
      rightContent === undefined || rightContent === ''
        ? el
        : el.child(
            typeof rightContent === 'string'
              ? div().text_size(11).text_color(t.textDim).child(rightContent)
              : rightContent,
          ),
    );
}

const KV_ROW_GAP = 12;
const KV_ROW_FONT_PX = 12;

/**
 * Renders a single line that keeps its ending visible (filesystem path, `owner/name` repository,
 * or branch name): the caller hands over the whole text, and GPUI cuts the start using real
 * shaped glyph widths via `text_ellipsis_start()`.
 */
export function tailLine(
  t: UiTokens,
  text: string,
  options?: { id?: string; tooltip?: string; size?: number; color?: Color },
): NativeElement {
  let el = div()
    .min_w(0)
    .overflow_hidden()
    .whitespace_nowrap()
    .text_ellipsis_start()
    .text_color(options?.color ?? t.textMuted);
  if (options?.id) el = el.id(options.id);
  if (options?.tooltip) el = el.tooltip(options.tooltip);
  if (options?.size !== undefined) el = el.text_size(options.size);
  return el.child(text);
}

function kvRowLayout(
  t: UiTokens,
  label: string,
  valueEl: NativeElement,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return h_flex()
    .when(Boolean(options?.id), (el) => el.id(options?.id ?? ''))
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
    .w_full()
    .justify_between()
    .gap(KV_ROW_GAP)
    .text_size(KV_ROW_FONT_PX)
    .child(div().flex_none().text_color(t.textDim).child(label))
    .child(valueEl);
}

/** Aligned key/value metadata row; renders dim text when `muted` (e.g., unknown values). */
export function kvRow(
  t: UiTokens,
  label: string,
  value: string,
  muted = false,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return kvRowLayout(
    t,
    label,
    div()
      .text_color(muted ? t.textDim : t.textMuted)
      .truncate()
      .child(value),
    options,
  );
}

/**
 * Aligned key/value metadata row whose value keeps its ending visible via `tailLine`:
 * the caller hands over the whole text, and the kit cuts the start.
 */
export function kvTailRow(
  t: UiTokens,
  label: string,
  value: string,
  options?: { id?: string; tooltip?: string },
): NativeElement {
  return kvRowLayout(t, label, tailLine(t, value, { color: t.textMuted }), options);
}

/** Renders a nullable reported message with one consistent unknown/absent treatment. */
export function reportedMessage(
  t: UiTokens,
  value: string | null,
  fallback: string,
  options?: { size?: number; mutedTone?: 'muted' | 'dim' },
): NativeElement {
  const known = value !== null && value.trim().length > 0;
  const fallbackColor = options?.mutedTone === 'muted' ? t.textMuted : t.textDim;
  return div()
    .text_size(options?.size ?? 14)
    .text_color(known ? t.text : fallbackColor)
    .child(messageLine(value, fallback));
}
