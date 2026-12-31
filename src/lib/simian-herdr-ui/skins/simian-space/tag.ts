import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function tag(t: KitTokens): ComponentSkinParts {
  const { colors: c, density: d, space: s } = t;
  const square = (size: number) => ({ width: size, height: size });
  const flexible = { minWidth: 0, flexGrow: 1, flexShrink: 1 };
  const disabled = { textColor: c.disabled };
  const target = {
    position: 'relative',
    alignItems: 'center',
    cursor: 'pointer',
    hover: { bg: c.hover, textColor: c.foreground },
    active: { bg: c.press, textColor: c.foreground },
  } as const;
  const states = {
    busy: { cursor: 'default', hover: null, active: null },
    disabled: { ...disabled, cursor: 'not-allowed' },
    focused: { focusRing: { ...frame(t), inset: 0 } },
  } as const;
  const mark = { width: t.stroke.strong, color: c.accent };
  return {
    root: {
      base: {
        minWidth: 0,
        minHeight: d.regular.hitH,
        padding: { x: s.s8 },
        gap: s.s4,
        alignItems: 'center',
        overflowHidden: true,
        bg: c.plate,
        borderWidth: t.stroke.hairline,
        borderColor: c.rule,
        radius: t.radius.none,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: { compact: { minHeight: d.compact.hitH, padding: { x: s.s6 } } },
      variants: {
        'passive-removable-compact': { padding: { left: s.s6, right: 0 } },
        'passive-removable-regular': { padding: { left: s.s8, right: 0 } },
        interactive: { padding: 0, gap: 0 },
      },
      states: { disabled },
    },
    action: {
      base: {
        ...target,
        ...flexible,
        height: d.regular.hitH,
        padding: { x: s.s8 },
        gap: s.s4,
        overflowHidden: true,
      },
      densities: { compact: { height: d.compact.hitH, padding: { x: s.s6 } } },
      states: {
        ...states,
        selected: {
          bg: c.selected,
          textColor: c.foreground,
          edgeRules: { left: mark, bottom: mark },
          hover: { bg: c.selectedHover },
        },
        disabled: { ...states.disabled, bg: c.plate },
      },
      whenStates: [{ all: ['selected', 'focused'], style: { focusRing: frame(t) } }],
    },
    glyph: {
      base: {
        ...square(d.regular.glyph),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: c.soft,
      },
      densities: { compact: { ...square(d.compact.glyph), textSize: t.fontSize.xs } },
      tones: {
        accent: { textColor: c.accent },
        info: { textColor: c.info },
        success: { textColor: c.success },
        warning: { textColor: c.warning },
        danger: { textColor: c.danger },
      },
      states: { selected: { textColor: c.foreground }, disabled },
    },
    label: { base: { ...flexible, truncate: true }, states: { disabled } },
    remove: {
      base: {
        ...target,
        ...square(d.regular.hitH),
        flexShrink: 0,
        justifyContent: 'center',
        borderWidth: { left: t.stroke.hairline },
        borderColor: c.rule,
        textColor: c.soft,
      },
      densities: { compact: square(d.compact.hitH) },
      states,
    },
    spinner: pending(t),
  };
}
