import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type DisclosureVariant = 'button' | 'inline' | 'block' | 'action';
export type DisclosureTone = 'link' | 'neutral' | 'cyan' | 'primary';

export interface DisclosureToggleOptions {
  id: string;
  label: string;
  expanded: boolean;
  variant?: DisclosureVariant | undefined;
  tone?: DisclosureTone | undefined;
  showChevron?: boolean | undefined;
  tooltip?: string | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  onToggle: (cx: Context) => void;
}

/**
 * Compact or full-width disclosure toggle control for expanding and collapsing
 * truncated lists (for example, "+N more" and "Show less").
 */
export function disclosureToggle(t: UiTokens, options: DisclosureToggleOptions): NativeElement {
  const variant: DisclosureVariant = options.variant ?? 'button';
  const tone: DisclosureTone = options.tone ?? 'link';
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const showChevron = options.showChevron === true;

  const variantStyle = DISCLOSURE_VARIANT_META[variant];
  const textColor = disabled ? t.textDim : DISCLOSURE_TONE_COLOR[tone](t);

  let el = variantStyle.applyBase(h_flex().id(options.id), t).text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.disabled(true).opacity(OPACITY.disabledIcon);
  } else {
    el = el
      .cursor_pointer()
      .hover((s) => variantStyle.applyHover(s, t))
      .on_click((_event, cx) => {
        cx.stop_propagation();
        options.onToggle(cx);
      });
  }

  if (showChevron) {
    el = el.child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.tag)
        .text_color(textColor)
        .child(DISCLOSURE_CHEVRON[options.expanded ? 'expanded' : 'collapsed']),
    );
  }

  el = el.child(options.label);

  return applyKeyboardFocusMark(el, t, focused, 'button');
}

type ExpandState = 'expanded' | 'collapsed';

const DISCLOSURE_CHEVRON: Record<ExpandState, string> = {
  expanded: '▴',
  collapsed: '▾',
};

const DISCLOSURE_TONE_COLOR: Record<DisclosureTone, (t: UiTokens) => Color> = {
  link: (t) => t.link,
  neutral: (t) => t.textMuted,
  cyan: (t) => t.cyan,
  primary: (t) => t.text,
};

interface DisclosureVariantStyle {
  applyBase: (el: NativeElement, t: UiTokens) => NativeElement;
  applyHover: <
    S extends {
      bg: (c: Color) => S;
      border_color: (c: Color) => S;
      text_color: (c: Color) => S;
    },
  >(
    s: S,
    t: UiTokens,
  ) => S;
}

const DISCLOSURE_VARIANT_META: Record<DisclosureVariant, DisclosureVariantStyle> = {
  button: {
    applyBase: (el, t) =>
      el
        .items_center()
        .gap(SPACE.s5)
        .px(SPACE.s8)
        .py(SPACE.s5)
        .bg(t.panelBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .text_size(TEXT_SIZE.compact),
    applyHover: (s, t) => s.border_color(t.cyan).bg(t.hoverBg),
  },
  inline: {
    applyBase: (el) => el.items_center().gap(SPACE.s5).text_size(TEXT_SIZE.body),
    applyHover: (s, t) => s.text_color(t.cyan),
  },
  block: {
    applyBase: (el, t) =>
      el
        .items_center()
        .gap(SPACE.s5)
        .w_full()
        .h(CONTROL.actionButtonH)
        .px(SPACE.s8)
        .justify_center()
        .bg(t.cardBg)
        .border(RULE.hairline)
        .border_color(t.borderStrong)
        .text_size(TEXT_SIZE.body)
        .font_medium(),
    applyHover: (s, t) => s.bg(t.hoverBg).border_color(t.cyan),
  },
  action: {
    applyBase: (el, t) =>
      el
        .flex_1()
        .h(CONTROL.actionButtonH)
        .px(SPACE.s8)
        .gap(SPACE.s5)
        .items_center()
        .justify_center()
        .bg(t.cardBg)
        .border(RULE.hairline)
        .border_color(t.borderStrong)
        .text_size(TEXT_SIZE.body)
        .font_medium(),
    applyHover: (s, t) => s.bg(t.hoverBg).border_color(t.cyan),
  },
};
