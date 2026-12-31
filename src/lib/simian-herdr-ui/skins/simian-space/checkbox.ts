import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function checkbox(t: KitTokens): ComponentSkinParts {
  const { colors: c, density: d, space: s } = t;
  const square = (size: number) => ({ width: size, height: size });
  const fill = (bg: typeof c.accent) => ({ bg, borderColor: bg });
  const passive = { cursor: 'default', hover: null, active: null } as const;
  const textStates = { invalid: { textColor: c.danger }, disabled: { textColor: c.disabled } };
  return {
    root: {
      base: {
        minHeight: d.regular.hitH,
        gap: s.s6,
        padding: { x: s.s6, y: s.s4 },
        alignItems: 'center',
        cursor: 'pointer',
        bg: c.plate,
        textColor: c.soft,
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press, textColor: c.foreground },
      },
      densities: { compact: { minHeight: d.compact.hitH } },
      states: {
        readonly: passive,
        busy: passive,
        disabled: { cursor: 'not-allowed', textColor: c.disabled },
        focused: { focusRing: { ...frame(t), inset: 0 } },
      },
    },
    box: {
      base: {
        ...square(d.regular.glyph),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        radius: t.radius.none,
        bg: c.well,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
      },
      densities: { compact: square(d.compact.glyph) },
      states: {
        checked: fill(c.accent),
        indeterminate: { borderColor: c.accent },
        invalid: { borderColor: c.danger },
        disabled: { borderColor: c.disabled },
      },
      compoundStates: {
        'neutral:checked': fill(c.foreground),
        'success:checked': fill(c.success),
        'warning:checked': fill(c.warning),
        'danger:checked': fill(c.danger),
        'info:checked': fill(c.info),
      },
      whenStates: [
        { all: ['checked', 'invalid'], style: fill(c.danger) },
        { all: ['checked', 'disabled'], style: fill(c.disabled) },
      ],
    },
    indicator: {
      base: {
        textColor: c.well,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.bold,
        lineHeight: t.lineHeight.tight,
      },
      densities: { compact: { textSize: t.fontSize.xs } },
      states: { indeterminate: { textColor: c.accent } },
      whenStates: [
        { all: ['indeterminate', 'invalid'], style: textStates.invalid },
        { all: ['indeterminate', 'disabled'], style: textStates.disabled },
      ],
    },
    label: {
      base: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body },
      sizes: {
        xs: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
        sm: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm },
        lg: { textSize: t.fontSize.lg, lineHeight: t.lineHeight.lg },
      },
      states: textStates,
    },
    description: {
      base: { textColor: c.muted, textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
      states: textStates,
    },
    spinner: pending(t),
  };
}
