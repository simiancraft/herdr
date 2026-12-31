import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function card(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const rule = t.stroke.hairline;
  const header = {
    width: 'full',
    minHeight: regular.rowH,
    padding: { x: regular.rowInsetX, y: s.s10 },
    gap: s.s2,
    bg: c.plate,
  } as const;
  const densities = {
    compact: { minHeight: compact.rowH, padding: { x: compact.rowInsetX, y: s.s8 } },
  };
  const disabled = { textColor: c.disabled };
  const line = { width: 'full', minWidth: 0, truncate: 'end' } as const;
  return {
    root: {
      base: {
        width: 'full',
        bg: c.glass,
        borderWidth: rule,
        borderColor: c.rule,
        radius: t.radius.none,
        overflowHidden: true,
      },
    },
    art: {
      base: {
        width: 'full',
        height: regular.rowH * 3,
        justifyContent: 'center',
        padding: 0,
        overflowHidden: true,
        bg: c.well,
      },
      densities: { compact: { height: compact.rowH * 3 } },
    },
    identity: {
      base: { ...header, borderWidth: { bottom: rule }, borderColor: c.rule },
      densities,
      variants: { interactive: { padding: 0 } },
    },
    selectTrigger: {
      base: {
        ...header,
        cursor: 'pointer',
        hover: { bg: c.hover },
        active: { bg: c.press },
      },
      densities,
      states: {
        selected: {
          bg: c.selected,
          hover: { bg: c.selectedHover },
          edgeRules: { left: { width: t.stroke.strong, color: c.accent } },
        },
        focused: { focusRing: frame(t) },
        busy: { cursor: 'default', hover: null, active: null },
        disabled: { ...disabled, cursor: 'not-allowed' },
      },
    },
    title: {
      base: {
        ...line,
        fontFamily: HEADING_FONT,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        textColor: c.foreground,
      },
      states: { disabled },
    },
    subtitle: {
      base: {
        ...line,
        fontFamily: HEADING_FONT,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        textColor: c.soft,
      },
      states: { disabled },
    },
    rows: {
      base: {
        width: 'full',
        padding: regular.rowInsetX,
        gap: s.s8,
        textColor: c.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { padding: compact.rowInsetX } },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: regular.rowInsetX, y: s.s8 },
        gap: s.s8,
        alignItems: 'center',
        justifyContent: 'end',
        borderWidth: { top: rule },
        borderColor: c.rule,
      },
      densities: { compact: { padding: { x: compact.rowInsetX, y: s.s6 } } },
    },
  };
}
