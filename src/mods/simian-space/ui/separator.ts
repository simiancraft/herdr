import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { RULE } from './tokens.ts';

type SeparatorOrientation = 'horizontal' | 'vertical';
type SeparatorTone = 'hairline' | 'strong';

export interface SeparatorOptions {
  orientation?: SeparatorOrientation | undefined;
  tone?: SeparatorTone | undefined;
}

/** 1 px visual divider along the horizontal or vertical axis. */
export function separator(t: UiTokens, options?: SeparatorOptions): NativeElement {
  const orientation: SeparatorOrientation = options?.orientation ?? 'horizontal';
  const tone: SeparatorTone = options?.tone ?? 'hairline';
  return SEPARATOR_ORIENTATION_APPLY[orientation](div())
    .flex_none()
    .bg(SEPARATOR_TONE_COLOR[tone](t));
}

const SEPARATOR_TONE_COLOR: Record<SeparatorTone, (t: UiTokens) => Color> = {
  hairline: (t) => t.hairline,
  strong: (t) => t.borderStrong,
};

const SEPARATOR_ORIENTATION_APPLY: Record<
  SeparatorOrientation,
  (el: NativeElement) => NativeElement
> = {
  horizontal: (el) => el.w_full().h(RULE.hairline),
  vertical: (el) => el.w(RULE.hairline).h_full(),
};
