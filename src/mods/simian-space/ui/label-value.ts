import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { tailLine } from './tail-line.ts';
import type { UiTokens } from './tokens.ts';
import { SPACE, TEXT_SIZE } from './tokens.ts';

export type LabelValueTone =
  | 'default'
  | 'muted'
  | 'primary'
  | 'cyan'
  | 'link'
  | 'working'
  | 'blocked'
  | 'done'
  | 'error'
  | 'decision';

export type LabelValueTruncate = 'end' | 'start';

export interface LabelValueOptions {
  label: string;
  value?: string | undefined;
  valueZone?: NativeElement | undefined;
  tone?: LabelValueTone | undefined;
  muted?: boolean | undefined;
  truncate?: LabelValueTruncate | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
}

const LABEL_VALUE_TONE_COLOR: Record<LabelValueTone, (t: UiTokens) => Color> = {
  default: (t) => t.textMuted,
  muted: (t) => t.textDim,
  primary: (t) => t.text,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  error: (t) => t.error,
  decision: (t) => t.decision,
};

const BUILD_VALUE_TEXT: Record<
  LabelValueTruncate,
  (t: UiTokens, value: string, color: Color) => NativeElement
> = {
  end: (_t, value, color) => div().text_color(color).truncate().child(value),
  start: (t, value, color) => tailLine(t, value, { color }),
};

/**
 * Aligned label and value row supporting plain text, tail-truncated text, or a custom value zone.
 * Matches standard key-value and tail-truncated key-value row structure one-to-one.
 */
export function labelValue(t: UiTokens, options: LabelValueOptions): NativeElement {
  const tone: LabelValueTone = options.tone ?? (options.muted === true ? 'muted' : 'default');
  const valueColor = LABEL_VALUE_TONE_COLOR[tone](t);
  const truncate = options.truncate ?? 'end';
  const valueEl =
    options.valueZone ?? BUILD_VALUE_TEXT[truncate](t, options.value ?? '', valueColor);

  return h_flex()
    .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
    .w_full()
    .justify_between()
    .gap(SPACE.s12)
    .text_size(TEXT_SIZE.body)
    .child(div().flex_none().text_color(t.textDim).child(options.label))
    .child(valueEl);
}
