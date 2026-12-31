import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { button } from './button.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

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
 * Compact, inline, or full-width disclosure toggle control for expanding and collapsing
 * truncated lists (for example, "+N more" and "Show less").
 * Composes `button()` for `'block'` and `'action'` button-chrome variants.
 */
export function disclosureToggle(t: UiTokens, options: DisclosureToggleOptions): NativeElement {
  const variant: DisclosureVariant = options.variant ?? 'button';
  const tone: DisclosureTone = options.tone ?? 'link';
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const showChevron = options.showChevron === true;
  const textColor = disabled ? t.textDim : DISCLOSURE_TONE_COLOR[tone](t);
  const chevron = showChevron ? renderChevron(options.expanded, textColor) : null;

  if (variant === 'block' || variant === 'action') {
    return button(t, {
      id: options.id,
      variant: 'action',
      layout: variant === 'block' ? 'block' : 'fill',
      label: options.label,
      labelColor: textColor,
      leadingZone: chevron,
      ...(options.tooltip !== undefined ? { tooltip: options.tooltip } : {}),
      disabled,
      focused,
      onClick: options.onToggle,
    });
  }

  const variantStyle = DISCLOSURE_INLINE_META[variant];
  let el = variantStyle.applyBase(h_flex().id(options.id), t).text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.disabled(true).opacity(OPACITY.disabledIcon);
  } else {
    el = onPressClick(
      el.cursor_pointer().hover((s) => variantStyle.applyHover(s, t)),
      options.id,
      (_event, cx) => options.onToggle(cx),
    );
  }

  if (chevron !== null) {
    el = el.child(chevron);
  }
  el = el.child(options.label);

  return applyKeyboardFocusMark(el, t, focused, 'button');
}

function renderChevron(expanded: boolean, textColor: Color): NativeElement {
  return div()
    .flex_none()
    .text_size(TEXT_SIZE.tag)
    .text_color(textColor)
    .child(DISCLOSURE_CHEVRON[expanded ? 'expanded' : 'collapsed']);
}

type ExpandState = 'expanded' | 'collapsed';
type LightweightDisclosureVariant = 'button' | 'inline';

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

const DISCLOSURE_INLINE_META: Record<LightweightDisclosureVariant, DisclosureVariantStyle> = {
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
};
