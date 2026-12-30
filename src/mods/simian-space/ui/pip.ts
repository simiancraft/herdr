import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DotSize, DotTone } from './dot.ts';
import { dot } from './dot.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export interface InteractiveDotOptions {
  id: string;
  tone: DotTone;
  size?: DotSize | undefined;
  hollow?: boolean | undefined;
  label?: string | undefined;
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  tooltip?: string | undefined;
  onClick: (cx: Context) => void;
}

const INTERACTIVE_DOT_LABEL_MAX_W = 140;

/**
 * Interactive timeline or status pip wrapping a semantic dot with optional truncated label,
 * independent selection, disabled, and keyboard focus states, and click propagation stop.
 */
export function interactiveDot(t: UiTokens, options: InteractiveDotOptions): NativeElement {
  const selected = options.selected === true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const hasLabel = options.label !== undefined && options.label.length > 0;

  let el = h_flex().id(options.id).h(CONTROL.buttonSmH).px(SPACE.s8).items_center();
  if (hasLabel) {
    el = el.gap(SPACE.s6);
  } else {
    el = el.justify_center();
  }

  if (selected && !disabled) {
    el = el.bg(t.cyanFill).border(RULE.hairline).border_color(t.cyan);
  } else {
    el = el.border(RULE.hairline).border_color(t.transparent);
  }

  el = el
    .text_size(TEXT_SIZE.compact)
    .text_color(disabled ? t.textDim : selected ? t.cyan : t.textMuted);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.opacity(OPACITY.disabledIcon);
  } else {
    el = el
      .cursor_pointer()
      .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text)))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        options.onClick(cx);
      });
  }

  el = el.child(dot(t, { tone: options.tone, size: options.size, hollow: options.hollow }));

  if (hasLabel && options.label !== undefined) {
    el = el.child(div().max_w(INTERACTIVE_DOT_LABEL_MAX_W).truncate().child(options.label));
  }

  return applyKeyboardFocusMark(el, t, focused, 'button');
}
