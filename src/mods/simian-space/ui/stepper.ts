/**
 * Domain-free numeric stepper primitive combining decrement button, value readout,
 * and increment button with independent closed lookup tables for size and tone.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type StepperSize = 'sm' | 'md';
export type StepperTone = 'neutral' | 'cyan';
export type StepperFocusTarget = 'decrement' | 'increment';

export interface NumericStepperOptions {
  readonly id?: string | undefined;
  readonly decId?: string | undefined;
  readonly incId?: string | undefined;
  readonly valueId?: string | undefined;
  readonly valueLabel: string;
  readonly decrementLabel?: string | undefined;
  readonly incrementLabel?: string | undefined;
  readonly size?: StepperSize | undefined;
  readonly tone?: StepperTone | undefined;
  readonly canDecrement?: boolean | undefined;
  readonly canIncrement?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focusedTarget?: StepperFocusTarget | null | undefined;
  readonly tooltip?: string | undefined;
  readonly decrementTooltip?: string | undefined;
  readonly incrementTooltip?: string | undefined;
  readonly onDecrement: (cx: Context) => void;
  readonly onIncrement: (cx: Context) => void;
}

interface StepperSizeSpec {
  readonly height: number;
  readonly buttonPx: number;
  readonly valuePx: number;
  readonly gap: number;
  readonly buttonTextSize: number;
  readonly valueTextSize: number;
}

interface StepperToneSpec {
  readonly bg: (t: UiTokens) => Color;
  readonly border: (t: UiTokens) => Color;
  readonly text: (t: UiTokens) => Color;
  readonly valueText: (t: UiTokens) => Color;
  readonly hoverBg: (t: UiTokens) => Color;
  readonly hoverBorder: (t: UiTokens) => Color;
  readonly hoverText: (t: UiTokens) => Color;
}

const STEPPER_SIZE_TABLE: Readonly<Record<StepperSize, StepperSizeSpec>> = {
  sm: {
    height: CONTROL.buttonSmH,
    buttonPx: SPACE.s8,
    valuePx: SPACE.s4,
    gap: SPACE.s6,
    buttonTextSize: TEXT_SIZE.compact,
    valueTextSize: TEXT_SIZE.compact,
  },
  md: {
    height: CONTROL.actionButtonH,
    buttonPx: SPACE.s10,
    valuePx: SPACE.s6,
    gap: SPACE.s6,
    buttonTextSize: TEXT_SIZE.body,
    valueTextSize: TEXT_SIZE.body,
  },
};

const STEPPER_TONE_TABLE: Readonly<Record<StepperTone, StepperToneSpec>> = {
  neutral: {
    bg: (t) => t.panelBg,
    border: (t) => t.hairline,
    text: (t) => t.textMuted,
    valueText: (t) => t.text,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.borderStrong,
    hoverText: (t) => t.text,
  },
  cyan: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    valueText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
    hoverText: (t) => t.cyan,
  },
};

/**
 * Renders a numeric stepper (`-` / value readout / `+`) with closed size and tone
 * lookup tables, bounded decrement/increment disabling, click propagation isolation,
 * pointer tooltips, and per-trigger keyboard focus marks.
 */
export function numericStepper(t: UiTokens, options: NumericStepperOptions): NativeElement {
  const size: StepperSize = options.size ?? 'sm';
  const tone: StepperTone = options.tone ?? 'neutral';
  const disabled = options.disabled === true;
  const canDecrement = !disabled && options.canDecrement !== false;
  const canIncrement = !disabled && options.canIncrement !== false;
  const focusedTarget = options.focusedTarget ?? null;

  const sizeSpec = STEPPER_SIZE_TABLE[size];
  const toneSpec = STEPPER_TONE_TABLE[tone];

  const decButton = renderStepButton(t, {
    id: options.decId,
    label: options.decrementLabel ?? '-',
    enabled: canDecrement,
    focused: focusedTarget === 'decrement',
    tooltip: options.decrementTooltip,
    sizeSpec,
    toneSpec,
    onClick: options.onDecrement,
  });

  const valueEl = div()
    .px(sizeSpec.valuePx)
    .text_size(sizeSpec.valueTextSize)
    .font_semibold()
    .text_color(disabled ? t.textDim : toneSpec.valueText(t))
    .child(options.valueLabel);
  if (options.valueId !== undefined) {
    valueEl.id(options.valueId);
  }

  const incButton = renderStepButton(t, {
    id: options.incId,
    label: options.incrementLabel ?? '+',
    enabled: canIncrement,
    focused: focusedTarget === 'increment',
    tooltip: options.incrementTooltip,
    sizeSpec,
    toneSpec,
    onClick: options.onIncrement,
  });

  const root = h_flex().items_center().gap(sizeSpec.gap);
  if (options.id !== undefined) {
    root.id(options.id);
  }
  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    root.tooltip(options.tooltip);
  }
  return root.child(decButton).child(valueEl).child(incButton);
}

interface StepButtonConfig {
  readonly id: string | undefined;
  readonly label: string;
  readonly enabled: boolean;
  readonly focused: boolean;
  readonly tooltip: string | undefined;
  readonly sizeSpec: StepperSizeSpec;
  readonly toneSpec: StepperToneSpec;
  readonly onClick: (cx: Context) => void;
}

function renderStepButton(t: UiTokens, cfg: StepButtonConfig): NativeElement {
  const bg = cfg.enabled ? cfg.toneSpec.bg(t) : t.panelBg;
  const border = cfg.enabled ? cfg.toneSpec.border(t) : t.hairline;
  const text = cfg.enabled ? cfg.toneSpec.text(t) : t.textDim;

  const btn = h_flex()
    .h(cfg.sizeSpec.height)
    .px(cfg.sizeSpec.buttonPx)
    .items_center()
    .justify_center()
    .bg(bg)
    .border(RULE.hairline)
    .border_color(border)
    .text_size(cfg.sizeSpec.buttonTextSize)
    .font_medium()
    .text_color(text);

  if (cfg.id !== undefined) {
    btn.id(cfg.id);
  }
  if (cfg.tooltip !== undefined && cfg.tooltip.trim().length > 0) {
    btn.tooltip(cfg.tooltip);
  }

  if (cfg.enabled) {
    btn
      .cursor_pointer()
      .hover((st) =>
        st
          .bg(cfg.toneSpec.hoverBg(t))
          .border_color(cfg.toneSpec.hoverBorder(t))
          .text_color(cfg.toneSpec.hoverText(t)),
      );
    onPressClick(btn, cfg.id ?? `stepper:${cfg.label}`, (_event, cx) => cfg.onClick(cx));
  } else {
    btn.opacity(OPACITY.disabled);
  }

  btn.child(cfg.label);
  return applyKeyboardFocusMark(btn, t, cfg.focused, 'button');
}
