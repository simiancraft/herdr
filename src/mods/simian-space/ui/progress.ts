import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { CONTROL, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type ProgressTone = 'success' | 'cyan' | 'full' | 'muted' | 'info' | 'warning';

export type ProgressSize = 'sm' | 'md';

export interface SegmentedProgressOptions {
  segments: number;
  filled: number;
  tone?: ProgressTone | undefined;
  size?: ProgressSize | undefined;
  label?: string | undefined;
  valueLabel?: string | undefined;
  known?: boolean | undefined;
  /** False for a known value without a share, such as tokens used of a size nobody reports. */
  hasBar?: boolean | undefined;
  tooltip?: string | undefined;
  id?: string | undefined;
}

const PROGRESS_TONE_COLOR: Record<ProgressTone, (t: UiTokens) => Color> = {
  success: (t) => t.working,
  cyan: (t) => t.cyan,
  full: (t) => t.contextFull,
  muted: (t) => t.textDim,
  info: (t) => t.done,
  warning: (t) => t.blocked,
};

const PROGRESS_SEGMENT_HEIGHT: Record<ProgressSize, number> = {
  sm: CONTROL.meterBarCompactH,
  md: CONTROL.meterBarH,
};

/**
 * Domain-free segmented progress meter with an optional label and value header.
 * When `known` is false, the value uses dim ink, and the place of the bar stays empty: a bar without
 * a filled segment would read as zero.
 */
export function segmentedProgress(t: UiTokens, options: SegmentedProgressOptions): NativeElement {
  const known = options.known ?? true;
  const tone = options.tone ?? 'success';
  const size = options.size ?? 'md';
  const segmentCount = Math.max(1, Math.floor(options.segments));
  const filledCount = known ? Math.min(segmentCount, Math.max(0, Math.round(options.filled))) : 0;
  const barColor = known ? PROGRESS_TONE_COLOR[tone](t) : t.textDim;
  const segmentHeight = PROGRESS_SEGMENT_HEIGHT[size];

  const segNodes: NativeElement[] = [];
  for (let i = 0; i < segmentCount; i += 1) {
    const active = known && i < filledCount;
    segNodes.push(
      div()
        .h(segmentHeight)
        .flex_1()
        .border(RULE.hairline)
        .border_color(active ? barColor : t.hairline)
        .when(active, (el) => el.bg(barColor)),
    );
  }

  let root = v_flex().w_full().gap(SPACE.s3);
  if (options.id !== undefined) root = root.id(options.id);
  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    root = root.tooltip(options.tooltip);
  }

  const hasHeader = options.label !== undefined || options.valueLabel !== undefined;
  if (hasHeader) {
    let header = h_flex().w_full().justify_between().text_size(TEXT_SIZE.caption);
    if (options.label !== undefined) {
      header = header.child(div().text_color(t.textDim).child(options.label));
    }
    if (options.valueLabel !== undefined) {
      header = header.child(
        div()
          .font_medium()
          .text_color(known ? t.textMuted : t.textDim)
          .child(options.valueLabel),
      );
    }
    root = root.child(header);
  }

  if (!(known && options.hasBar !== false)) return root.child(div().w_full().h(segmentHeight));
  return root.child(h_flex().w_full().gap(SPACE.s2).children(segNodes));
}
