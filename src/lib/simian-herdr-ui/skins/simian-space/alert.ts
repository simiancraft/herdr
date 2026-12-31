import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';
import { pending } from './shared.ts';

export function alert(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const size = t.control.iconMd;
  const edge = (color: typeof c.info) => ({
    edgeRules: { left: { width: t.stroke.strong, color } },
  });
  const mark = (textColor: typeof c.info, text: string) => ({ textColor, glyph: { text, size } });
  const spinner = pending(t);
  const tint = (color: typeof c.info) => ({ textColor: color, pendingIndicator: { color } });
  return {
    root: {
      base: {
        width: 'full',
        alignItems: 'start',
        gap: s.s10,
        padding: regular.rowInsetX,
        bg: c.plate,
        ...edge(c.info),
      },
      densities: { compact: { padding: compact.rowInsetX, gap: s.s8 } },
      tones: {
        neutral: edge(c.soft),
        accent: edge(c.accent),
        warning: edge(c.warning),
        danger: edge(c.danger),
        success: edge(c.success),
      },
    },
    toneMark: {
      base: {
        width: size,
        height: size,
        flexShrink: 0,
        margin: { top: s.s2 },
        alignItems: 'center',
        justifyContent: 'center',
        textSize: size,
        lineHeight: size,
        ...mark(c.info, 'ⓘ'),
      },
      tones: {
        neutral: mark(c.soft, '●'),
        accent: mark(c.accent, '◈'),
        warning: mark(c.warning, '△'),
        danger: mark(c.danger, '✕'),
        success: mark(c.success, '✓'),
      },
    },
    content: {
      base: { minWidth: 0, flexGrow: 1, flexShrink: 1, gap: s.s4 },
      densities: { compact: { gap: s.s2 } },
    },
    heading: {
      base: {
        fontFamily: HEADING_FONT,
        width: 'full',
        textColor: c.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
      },
      densities: { compact: { textSize: t.fontSize.md } },
    },
    message: {
      base: {
        fontFamily: HEADING_FONT,
        width: 'full',
        textColor: c.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm } },
    },
    actions: {
      base: { flexShrink: 0, alignItems: 'center', gap: s.s8 },
      densities: { compact: { gap: s.s6 } },
    },
    spinner: {
      base: {
        ...spinner.base,
        textColor: c.info,
        pendingIndicator: { ...spinner.base.pendingIndicator, color: c.info },
      },
      tones: {
        neutral: tint(c.soft),
        accent: tint(c.accent),
        warning: tint(c.warning),
        danger: tint(c.danger),
        success: tint(c.success),
      },
    },
  };
}
