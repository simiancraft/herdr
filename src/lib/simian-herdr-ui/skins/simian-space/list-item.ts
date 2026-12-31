import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function listItem(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const row = { minHeight: regular.rowH, alignItems: 'center', bg: c.plate } as const;
  const twoLines = {
    'two-line-compact': { minHeight: compact.rowH + t.lineHeight.sm },
    'two-line-regular': { minHeight: regular.rowH + t.lineHeight.sm },
  };
  const passive = { cursor: 'default', hover: null, active: null } as const;
  const disabled = { textColor: c.disabled };
  const selected = { bg: c.selected };
  const fixed = { flexShrink: 0, alignItems: 'center', justifyContent: 'center' } as const;
  const glyph = (size: number) => ({ width: size, height: size, textSize: size, lineHeight: size });
  const tones = {
    accent: { textColor: c.accent },
    warning: { textColor: c.warning },
    danger: { textColor: c.danger },
    success: { textColor: c.success },
    info: { textColor: c.info },
  };
  return {
    root: {
      base: { ...row, width: 'full' },
      densities: { compact: { minHeight: compact.rowH } },
      variants: twoLines,
      states: { selected },
    },
    main: {
      base: {
        ...row,
        flexGrow: 1,
        minWidth: 0,
        padding: { x: regular.rowInsetX },
        gap: s.s8,
        cursor: 'pointer',
        hover: { bg: c.hover },
        active: { bg: c.press },
      },
      densities: { compact: { minHeight: compact.rowH, padding: { x: compact.rowInsetX } } },
      variants: {
        ...twoLines,
        'passive-single': passive,
        'passive-two-line-compact': { ...passive, ...twoLines['two-line-compact'] },
        'passive-two-line-regular': { ...passive, ...twoLines['two-line-regular'] },
      },
      states: {
        selected: { ...selected, edgeRules: { left: { width: t.stroke.strong, color: c.accent } } },
        pressed: { bg: c.press },
        focused: { focusRing: frame(t) },
        busy: passive,
        disabled: { ...disabled, cursor: 'not-allowed' },
      },
      compoundStates: {
        'single:selected': { hover: { bg: c.selectedHover } },
        'two-line-compact:selected': { hover: { bg: c.selectedHover } },
        'two-line-regular:selected': { hover: { bg: c.selectedHover } },
      },
    },
    glyph: {
      base: { ...fixed, ...glyph(regular.glyph), textColor: c.soft },
      densities: { compact: glyph(compact.glyph) },
      tones,
      states: { disabled },
    },
    content: {
      base: { minWidth: 0, flexGrow: 1, justifyContent: 'center', gap: s.s2, overflowHidden: true },
    },
    title: {
      base: {
        width: 'full',
        minWidth: 0,
        truncate: 'end',
        fontFamily: HEADING_FONT,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        textColor: c.foreground,
      },
      states: { disabled },
    },
    subtitle: {
      base: {
        width: 'full',
        minWidth: 0,
        truncate: 'end',
        fontFamily: HEADING_FONT,
        textColor: c.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      variants: {
        illustrated: { truncate: false, textSize: t.fontSize.sm },
        start: { truncate: 'start', fontFamily: READOUT_FONT },
      },
      states: { disabled },
    },
    metadata: {
      base: {
        ...fixed,
        justifyContent: 'end',
        gap: s.s4,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      tones,
      states: { disabled },
    },
    spinner: pending(t),
    trailingAction: {
      base: { ...fixed, padding: { right: regular.rowInsetX } },
      densities: { compact: { padding: { right: compact.rowInsetX } } },
    },
  };
}
