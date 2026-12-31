import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function timeline(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { regular, compact },
  } = t;
  // Center the timestamp and node on the first line, even when the detail wraps.
  const center = s.s8 + t.lineHeight.title / 2;
  const compactCenter = s.s6 + t.lineHeight.sm / 2;
  const offset = (mid: number, height: number) => ({ padding: { top: mid - height / 2 } });
  const node = (size: number) => ({ width: size, height: size, lineHeight: size });
  const disabled = { textColor: c.disabled };
  return {
    root: { base: { width: 'full', gap: s.s4 } },
    row: { base: { width: 'full', alignItems: 'stretch', gap: s.s8 } },
    timestamp: {
      base: {
        ...offset(center, t.lineHeight.sm),
        width: 2 * s.s32 + s.s24,
        flexShrink: 0,
        justifyContent: 'end',
        alignItems: 'start',
        textColor: c.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        truncate: true,
      },
      densities: {
        compact: { ...offset(compactCenter, t.lineHeight.sm), width: 2 * s.s32 + s.s16 },
      },
      variants: { unreported: { textColor: c.unknown } },
    },
    rail: {
      base: { ...offset(center, s.s10), width: s.s10, alignItems: 'center', flexShrink: 0 },
      densities: { compact: { ...offset(compactCenter, s.s8), width: s.s8 } },
    },
    node: {
      base: {
        ...node(s.s10),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: c.soft,
        radius: t.radius.pill,
        textColor: c.well,
        textSize: t.fontSize.nano,
      },
      densities: { compact: node(s.s8) },
      tones: {
        accent: { bg: c.accent },
        info: { bg: c.info },
        success: { bg: c.success },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
    },
    spine: {
      base: {
        width: t.stroke.hairline,
        flexGrow: 1,
        bg: c.rule,
        margin: { bottom: -(s.s4 + center - s.s10 / 2) },
      },
      densities: { compact: { margin: { bottom: -(s.s4 + compactCenter - s.s8 / 2) } } },
    },
    entry: {
      base: {
        minWidth: 0,
        flexGrow: 1,
        padding: { x: regular.rowInsetX, y: s.s8 },
        gap: s.s2,
        bg: c.plate,
        pendingIndicator: pending(t).base.pendingIndicator,
      },
      densities: { compact: { padding: { x: compact.rowInsetX, y: s.s6 } } },
      variants: {
        interactive: { cursor: 'pointer', hover: { bg: c.hover }, active: { bg: c.press } },
      },
      states: {
        selected: {
          bg: c.selected,
          edgeRules: { left: { width: t.stroke.strong, color: c.accent } },
        },
        focused: { focusRing: frame(t) },
        disabled: { cursor: 'not-allowed' },
      },
      compoundStates: { 'interactive:selected': { hover: { bg: c.selectedHover } } },
    },
    title: {
      base: {
        width: 'full',
        gap: s.s8,
        alignItems: 'center',
        justifyContent: 'between',
        fontFamily: HEADING_FONT,
        textColor: c.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        truncate: true,
      },
      densities: { compact: { textSize: t.fontSize.md, lineHeight: t.lineHeight.sm } },
      states: { disabled },
    },
    detail: {
      base: {
        width: 'full',
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: { compact: { textSize: t.fontSize.xs } },
      states: { disabled },
    },
  };
}
