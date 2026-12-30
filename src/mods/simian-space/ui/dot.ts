import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { CONTROL, RADIUS, RULE, SPACE } from './tokens.ts';

export type DotTone =
  | 'neutral'
  | 'muted'
  | 'cyan'
  | 'link'
  | 'working'
  | 'blocked'
  | 'done'
  | 'idle'
  | 'error'
  | 'decision'
  | 'flag'
  | 'discrepancy'
  | 'paused'
  | 'inspection'
  | 'family';

export type DotSize = 'xs' | 'sm' | 'md';

export interface DotOptions {
  tone: DotTone;
  size?: DotSize | undefined;
  hollow?: boolean | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
}

interface DotSizeSpec {
  diameter: number;
  radius: number;
  borderWidth: number;
}

const DOT_TONE_COLOR: Record<DotTone, (t: UiTokens) => Color> = {
  neutral: (t) => t.text,
  muted: (t) => t.textMuted,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  decision: (t) => t.decision,
  flag: (t) => t.cardFlag,
  discrepancy: (t) => t.discrepancy,
  paused: (t) => t.paused,
  inspection: (t) => t.eventInspection,
  family: (t) => t.familyHighlight,
};

const DOT_SIZE_SPEC: Record<DotSize, DotSizeSpec> = {
  xs: { diameter: SPACE.s4, radius: RADIUS.swatch, borderWidth: RULE.hairline },
  sm: { diameter: CONTROL.dotSize, radius: RADIUS.dot, borderWidth: RULE.hairline },
  md: { diameter: SPACE.s8, radius: SPACE.s4, borderWidth: RULE.strong },
};

/** Semantic indicator dot with closed tone, size, and hollow ring axes. */
export function dot(t: UiTokens, options: DotOptions): NativeElement {
  const sizeSpec = DOT_SIZE_SPEC[options.size ?? 'sm'];
  const color = DOT_TONE_COLOR[options.tone](t);
  const hollow = options.hollow === true;

  let el = div().w(sizeSpec.diameter).h(sizeSpec.diameter).rounded(sizeSpec.radius).flex_none();
  if (hollow) {
    el = el.border(sizeSpec.borderWidth).border_color(color);
  } else {
    el = el.bg(color);
  }
  if (options.id !== undefined) el = el.id(options.id);
  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }
  return el;
}
