/**
 * Neutral default skin rules for the `art-row` component: a quiet plate whose height comes from
 * its words, a picture hung from edge to edge, and targets that lighten under the pointer.
 */

import type { ComponentSkinParts, SkinPartStyle } from './contract.ts';
import { neutralFocusRing } from './neutral-focus-ring.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `art-row`. */
export function buildNeutralArtRowSkin(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, fontSize, lineHeight, density, radius, stroke } = t;
  const focused = { focusRing: neutralFocusRing(t, { inset: s.s0, radius: radius.none }) };
  const column: SkinPartStyle = { position: 'relative', minWidth: s.s0, justifyContent: 'center' };
  const target = {
    base: {
      ...column,
      radius: radius.xs,
      cursor: 'pointer',
      hover: { bg: c.hover },
      active: { bg: c.press },
    },
    states: { focused },
  } as const;
  const line: SkinPartStyle = {
    width: 'full',
    minWidth: s.s0,
    truncate: 'end',
    textColor: c.soft,
    textSize: fontSize.xs,
    lineHeight: lineHeight.sm,
  };
  const art = {
    base: {
      position: 'absolute',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: s.s0,
    },
    variants: { fill: { overflowHidden: true } },
  } as const;
  const readout: SkinPartStyle = {
    fontFamily: READOUT_FONT,
    textSize: fontSize.xs,
    lineHeight: lineHeight.sm,
  };
  return {
    root: {
      base: {
        width: 'full',
        flexShrink: s.s0,
        overflowHidden: true,
        bg: c.plate,
        borderWidth: stroke.hairline,
        borderColor: c.rule,
        hover: { borderColor: c.borderStrong },
      },
    },
    row: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: density.regular.rowH + s.s6,
        alignItems: 'stretch',
      },
    },
    edge: { base: { position: 'absolute' } },
    start: target,
    end: target,
    lines: target,
    place: { base: column, variants: { middle: { padding: { y: s.s5 } } } },
    art,
    artTarget: { ...art, base: { ...art.base, cursor: 'pointer' } },
    ring: {
      base: {
        radius: radius.pill,
        borderWidth: stroke.hairline,
        borderStyle: 'dashed',
        borderColor: c.soft,
      },
    },
    title: {
      base: {
        minWidth: s.s0,
        truncate: 'end',
        margin: { right: s.s6 },
        textColor: c.foreground,
        textSize: fontSize.md,
        lineHeight: lineHeight.md,
      },
      variants: { quiet: { textColor: c.soft } },
    },
    line: {
      base: line,
      variants: { body: { textSize: fontSize.sm } },
    },
    lane: {
      base: { position: 'relative', flexShrink: s.s0, overflowHidden: true },
    },
    facts: { base: { minWidth: s.s0, gap: s.s12, margin: { top: s.s4 }, overflowHidden: true } },
    fact: { base: { ...readout, gap: s.s4, textColor: c.soft, flexShrink: s.s0 } },
    when: {
      base: {
        flexShrink: s.s0,
        alignItems: 'end',
        justifyContent: 'center',
        padding: { right: s.s12 },
      },
    },
    time: { base: { ...readout, textColor: c.foreground } },
    note: { base: { ...readout, textColor: c.soft } },
    toggle: {
      base: {
        ...readout,
        alignItems: 'center',
        gap: s.s2,
        radius: radius.xs,
        textColor: c.accent,
        glyph: { size: density.compact.indicator, color: c.accent },
        cursor: 'pointer',
        hover: { bg: c.hover },
        active: { bg: c.press },
      },
      states: { focused },
    },
    detail: {
      base: {
        width: 'full',
        padding: { right: s.s12, top: s.s6, bottom: s.s8 },
        borderWidth: { top: stroke.hairline },
        borderColor: c.rule,
        textColor: c.soft,
        textSize: fontSize.sm,
        lineHeight: lineHeight.sm,
      },
    },
  };
}
