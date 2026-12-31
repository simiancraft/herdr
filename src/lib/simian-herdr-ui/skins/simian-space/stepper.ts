import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function stepper(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d } = t;
  const edge = { width: t.stroke.strong, color: c.accent };
  const disabled = { textColor: c.disabled };
  const bright = { textColor: c.foreground };
  const row = { gap: s.s4, alignItems: 'center' } as const;
  // Place the inset on the mark so passive and interactive steps share one axis.
  const mark = (size: number, inset: number) => ({
    width: size,
    height: size,
    margin: { left: inset },
  });
  const axis = (size: number, inset: number) => ({ left: inset + (size - t.stroke.hairline) / 2 });
  return {
    root: {
      base: { width: 'full', gap: s.s4, alignItems: 'center' },
      variants: { vertical: { gap: s.s2, alignItems: 'stretch' } },
    },
    step: {
      base: { ...row, flexShrink: 0 },
      variants: { vertical: { width: 'full' } },
    },
    trigger: {
      base: {
        ...row,
        minHeight: d.regular.hitH,
        padding: { right: s.s8, y: s.s6 },
        bg: c.plate,
        textColor: c.soft,
        cursor: 'pointer',
        hover: { bg: c.hover, ...bright },
        active: { bg: c.press, ...bright },
      },
      densities: { compact: { minHeight: d.compact.hitH, padding: { right: s.s6, y: s.s4 } } },
      variants: { vertical: { width: 'full' } },
      states: {
        checked: bright,
        selected: {
          ...bright,
          bg: c.selected,
          hover: { bg: c.selectedHover },
          edgeRules: { bottom: edge },
        },
        focused: { focusRing: frame(t) },
        disabled: { ...disabled, cursor: 'not-allowed', bg: c.plate },
      },
      compoundStates: { 'vertical:selected': { edgeRules: { bottom: null, left: edge } } },
    },
    mark: {
      base: {
        ...mark(s.s20, s.s8),
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        bg: c.well,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
        radius: t.radius.pill,
        textColor: c.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      densities: { compact: { ...mark(s.s16, s.s6), textSize: t.fontSize.nano } },
      states: {
        checked: { bg: c.accent, textColor: c.well, borderColor: c.accent },
        selected: { ...bright, borderColor: c.accent, borderWidth: t.stroke.strong },
        disabled: { ...disabled, bg: c.well, borderColor: c.rule },
      },
    },
    label: {
      base: {
        minWidth: 0,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        truncate: true,
      },
      states: { checked: bright, selected: bright, disabled },
    },
    description: {
      base: {
        textColor: c.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        truncate: true,
      },
      states: { disabled },
    },
    connector: {
      base: { bg: c.rule, height: t.stroke.hairline, minWidth: s.s8, flexGrow: 1 },
      densities: { compact: { margin: axis(s.s16, s.s6) }, regular: { margin: axis(s.s20, s.s8) } },
      variants: {
        horizontal: { margin: 0 },
        vertical: { width: t.stroke.hairline, minWidth: 0, height: s.s14, flexGrow: 0 },
      },
      states: { checked: { bg: c.accent }, disabled: { bg: c.rule } },
    },
    spinner: pending(t),
  };
}
