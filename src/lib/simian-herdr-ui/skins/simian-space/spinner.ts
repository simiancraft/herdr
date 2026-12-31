import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

const arcFrames = ['◜', '◠', '◝', '◞', '◡', '◟'] as const;

export function spinner(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { regular, compact },
  } = t;
  const arc = (size: number) => ({
    width: size,
    height: size,
    textSize: size,
    pendingIndicator: { size },
  });
  return {
    root: {
      base: { alignItems: 'center', gap: s.s6, padding: { x: s.s8, y: s.s4 }, bg: c.plate },
      variants: { inline: { padding: 0, bg: c.transparent } },
    },
    arc: {
      base: {
        ...arc(regular.glyph),
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        textColor: c.accent,
        pendingIndicator: {
          size: regular.glyph,
          frames: arcFrames,
          frameMs: t.motion.cycleMs / arcFrames.length,
          staticMark: '◠',
        },
      },
      densities: { compact: arc(compact.glyph) },
      tones: {
        neutral: { textColor: c.soft },
        info: { textColor: c.info },
        success: { textColor: c.success },
        warning: { textColor: c.warning },
        danger: { textColor: c.danger },
      },
      states: { disabled: { textColor: c.disabled } },
    },
    label: {
      base: { textColor: c.foreground, textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm },
      sizes: {
        xs: { textSize: t.fontSize.xs },
        sm: { textSize: t.fontSize.xs },
        lg: { textSize: t.fontSize.md },
      },
      states: { disabled: { textColor: c.muted } },
    },
  };
}
