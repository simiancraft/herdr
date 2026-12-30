import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { SPACE, TEXT_SIZE } from './tokens.ts';

export type TextTone =
  | 'primary'
  | 'muted'
  | 'dim'
  | 'cyan'
  | 'link'
  | 'working'
  | 'blocked'
  | 'done'
  | 'error'
  | 'decision';

export type TextSize = '2xs' | 'xs' | 'sm' | 'md' | 'base' | 'lg' | 'xl';

export type TextWeight = 'regular' | 'medium' | 'semibold' | 'bold';

export type TextWrap = 'truncate' | 'tail' | 'wrap' | 'nowrap';

export interface TextLineOptions {
  text: string;
  tone?: TextTone | undefined;
  size?: TextSize | undefined;
  weight?: TextWeight | undefined;
  wrap?: TextWrap | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
}

const TEXT_TONE_COLOR: Record<TextTone, (t: UiTokens) => Color> = {
  primary: (t) => t.text,
  muted: (t) => t.textMuted,
  dim: (t) => t.textDim,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  error: (t) => t.error,
  decision: (t) => t.decision,
};

const TEXT_SIZE_PX: Record<TextSize, number> = {
  '2xs': TEXT_SIZE.micro,
  xs: TEXT_SIZE.caption,
  sm: TEXT_SIZE.compact,
  md: TEXT_SIZE.body,
  base: TEXT_SIZE.lead,
  lg: TEXT_SIZE.subhead,
  xl: TEXT_SIZE.title,
};

const APPLY_TEXT_WEIGHT: Record<TextWeight, (el: NativeElement) => NativeElement> = {
  regular: (el) => el,
  medium: (el) => el.font_medium(),
  semibold: (el) => el.font_semibold(),
  bold: (el) => el.font_bold(),
};

const APPLY_TEXT_WRAP: Record<TextWrap, (el: NativeElement) => NativeElement> = {
  truncate: (el) => el.min_w(SPACE.s0).truncate(),
  tail: (el) => el.min_w(SPACE.s0).overflow_hidden().whitespace_nowrap().text_ellipsis_start(),
  wrap: (el) => el.min_w(SPACE.s0).whitespace_normal(),
  nowrap: (el) => el.whitespace_nowrap(),
};

/** Renders styled text with independent closed axes for tone, size, weight, and wrapping. */
export function textLine(t: UiTokens, options: TextLineOptions): NativeElement {
  const tone = options.tone ?? 'primary';
  const size = options.size ?? 'md';
  const weight = options.weight ?? 'regular';
  const wrap = options.wrap ?? 'truncate';

  let el = APPLY_TEXT_WRAP[wrap](div());
  el = el.text_size(TEXT_SIZE_PX[size]);
  el = APPLY_TEXT_WEIGHT[weight](el);
  el = el.text_color(TEXT_TONE_COLOR[tone](t));
  if (options.id !== undefined) el = el.id(options.id);
  if (options.tooltip !== undefined) el = el.tooltip(options.tooltip);
  return el.child(options.text);
}
