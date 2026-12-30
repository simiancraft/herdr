/**
 * Styled text input frame wrapping `gpui-base` `Input.new(state)`.
 *
 * Uses closed lookup tables for size, variant, and validation tone, supports
 * leading and trailing named zones, stops left mouse-down propagation while
 * enabled, and attaches the keyboard focus mark when focused.
 */

import type { InputState } from 'gpui-base';
import { h_flex, Input } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type InputSize = 'sm' | 'md';
export type InputTone = 'default' | 'valid' | 'invalid';
export type InputVariant = 'box' | 'plain';

export interface TextInputOptions {
  id?: string | undefined;
  state: InputState;
  size?: InputSize | undefined;
  variant?: InputVariant | undefined;
  tone?: InputTone | undefined;
  invalid?: boolean | undefined;
  leadingZone?: NativeElement | null | undefined;
  trailingZone?: NativeElement | null | undefined;
  stopMouseDown?: boolean | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  tooltip?: string | undefined;
}

interface InputSizeSpec {
  applyBoxFrame: (el: NativeElement) => NativeElement;
  applyPlainFrame: (el: NativeElement) => NativeElement;
}

interface InputToneSpec {
  bg: (t: UiTokens) => Color;
  border: (t: UiTokens) => Color;
  text: (t: UiTokens) => Color;
}

const INPUT_SIZE_TABLE: Readonly<Record<InputSize, InputSizeSpec>> = {
  sm: {
    applyBoxFrame: (el) => el.px(SPACE.s9).py(SPACE.s6).gap(SPACE.s6).text_size(TEXT_SIZE.bodyLg),
    applyPlainFrame: (el) => el.px(SPACE.s9).py(SPACE.s6),
  },
  md: {
    applyBoxFrame: (el) =>
      el.h(CONTROL.inputH).px(SPACE.s10).gap(SPACE.s6).text_size(TEXT_SIZE.bodyLg),
    applyPlainFrame: (el) => el.h(CONTROL.inputH).px(SPACE.s10).flex().items_center(),
  },
};

const INPUT_TONE_TABLE: Readonly<Record<InputTone, InputToneSpec>> = {
  default: {
    bg: (t) => t.cardBg,
    border: (t) => t.borderStrong,
    text: (t) => t.text,
  },
  valid: {
    bg: (t) => t.cardBg,
    border: (t) => t.working,
    text: (t) => t.text,
  },
  invalid: {
    bg: (t) => t.cardBg,
    border: (t) => t.error,
    text: (t) => t.text,
  },
};

/**
 * Domain-free text input primitive wrapping `gpui-base` `Input.new(state)`.
 */
export function textInput(t: UiTokens, options: TextInputOptions): NativeElement {
  const size = options.size ?? 'md';
  const variant = options.variant ?? 'box';
  const disabled = options.disabled === true;
  const tone = resolveInputTone(options);
  const sizeSpec = INPUT_SIZE_TABLE[size];
  const toneSpec = INPUT_TONE_TABLE[tone];

  const bgColor = disabled ? t.panelBg : toneSpec.bg(t);
  const borderColor = disabled ? t.hairline : toneSpec.border(t);
  const textColor = disabled ? t.textDim : toneSpec.text(t);

  if (variant === 'plain') {
    const plain = div();
    if (options.id !== undefined) {
      plain.id(options.id);
    }
    plain.w_full();
    sizeSpec.applyPlainFrame(plain);
    plain
      .bg(bgColor)
      .border(RULE.hairline)
      .border_color(borderColor)
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(textColor);
    if (!disabled && options.stopMouseDown === true) {
      plain.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
    }
    if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
      plain.tooltip(options.tooltip);
    }
    if (disabled) {
      plain.opacity(OPACITY.disabledText).child(options.state.value());
    } else {
      plain.child(Input.new(options.state));
    }
    return applyKeyboardFocusMark(plain, t, options.focused === true, 'text_input');
  }

  const frame = h_flex().w_full().min_w(SPACE.s0).items_center();
  if (options.id !== undefined) {
    frame.id(options.id);
  }
  sizeSpec.applyBoxFrame(frame);
  frame.bg(bgColor).border(RULE.hairline).border_color(borderColor).text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    frame.tooltip(options.tooltip);
  }

  if (disabled) {
    frame.opacity(OPACITY.disabledText);
  } else {
    frame.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
  }

  if (options.leadingZone !== undefined && options.leadingZone !== null) {
    frame.child(options.leadingZone);
  }

  if (disabled) {
    frame.child(
      div().flex_1().min_w(SPACE.s0).truncate().text_color(t.textDim).child(options.state.value()),
    );
  } else {
    frame.child(Input.new(options.state).flex_1().min_w(SPACE.s0));
  }

  if (options.trailingZone !== undefined && options.trailingZone !== null) {
    frame.child(options.trailingZone);
  }

  return applyKeyboardFocusMark(frame, t, options.focused === true, 'text_input');
}

function resolveInputTone(options: TextInputOptions): InputTone {
  if (options.invalid === true) return 'invalid';
  return options.tone ?? 'default';
}
