import type { ComponentSkinParts } from '../contract.ts';
import { type KitTokens, READOUT_FONT } from '../tokens.ts';
import { pending } from './shared.ts';

export function meter(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const control = {
    textSize: t.fontSize.sm,
    lineHeight: t.lineHeight.sm,
    fontWeight: t.fontWeight.medium,
  };
  const body = {
    textSize: t.fontSize.md,
    lineHeight: t.lineHeight.body,
    fontWeight: t.fontWeight.regular,
  };
  const title = {
    textSize: t.fontSize.title,
    lineHeight: t.lineHeight.title,
    fontWeight: t.fontWeight.semibold,
  };
  const glyph = (size: number) => ({ width: size, height: size });
  const compactGlyph = glyph(compact.glyph);
  // Keep the value column fixed when a reading goes missing.
  const rail = { width: 3 * s.s32, height: t.control.progressH, flexShrink: 0 };
  const variants = {
    compact: { width: 3 * s.s24, height: t.control.sliderTrackH },
    standalone: { width: 'full' },
  } as const;
  const well = {
    bg: c.well,
    borderWidth: { x: t.stroke.hairline },
    borderColor: c.edge,
    radius: t.radius.none,
  };
  return {
    root: {
      base: { minHeight: s.s24, gap: s.s8, alignItems: 'center' },
      variants: {
        compact: { minHeight: s.s20, gap: s.s6 },
        standalone: { width: 'full', gap: s.s6, alignItems: 'stretch' },
      },
    },
    glyph: {
      base: {
        ...glyph(regular.glyph),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: c.accent,
        ...control,
      },
      densities: { compact: compactGlyph },
      variants: { compact: compactGlyph },
      tones: {
        neutral: { textColor: c.soft },
        info: { textColor: c.info },
        success: { textColor: c.success },
        warning: { textColor: c.warning },
        danger: { textColor: c.danger },
      },
    },
    label: {
      base: {
        width: 3 * s.s32 + s.s24,
        minWidth: 0,
        flexShrink: 1,
        truncate: true,
        textColor: c.soft,
        ...body,
      },
      variants: {
        compact: { width: 2 * s.s32, ...control },
        standalone: { width: 'auto', flexGrow: 1, textColor: c.foreground, ...title },
      },
    },
    track: { base: { ...rail, ...well, position: 'relative', alignItems: 'center' }, variants },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.normalMs, easing: 'ease-out' }],
        height: 'full',
        bg: c.accent,
        radius: t.radius.none,
      },
      tones: {
        neutral: { bg: c.soft },
        info: { bg: c.info },
        success: { bg: c.success },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
    },
    segment: {
      base: {
        transitions: [{ property: 'opacity', duration: t.motion.fastMs, easing: 'ease-out' }],
        ...well,
        flexGrow: 1,
        height: 'full',
        overflowHidden: true,
      },
      states: { active: { bg: c.accent, borderWidth: t.stroke.none } },
      compoundStates: {
        'neutral:active': { bg: c.solid },
        'info:active': { bg: c.info },
        'success:active': { bg: c.success },
        'warning:active': { bg: c.warning },
        'danger:active': { bg: c.danger },
      },
    },
    threshold: {
      base: {
        position: 'absolute',
        inset: { top: 0 },
        height: 'full',
        width: t.stroke.strong,
        bg: c.foreground,
      },
    },
    reference: {
      base: {
        position: 'absolute',
        inset: { top: -s.s3, bottom: -s.s3 },
        margin: { left: -s.s2 },
        width: s.s4,
        bg: c.foreground,
        borderWidth: { x: t.stroke.hairline },
        borderColor: c.well,
      },
    },
    value: {
      base: {
        ...body,
        fontFamily: READOUT_FONT,
        minWidth: 3 * s.s32,
        flexShrink: 0,
        justifyContent: 'end',
        alignItems: 'center',
        textColor: c.foreground,
      },
      variants: {
        compact: { ...control, minWidth: 2 * s.s32 + s.s24, margin: { left: s.s2 } },
        standalone: { ...title, minWidth: 0 },
      },
    },
    status: {
      base: { ...control, textSize: t.fontSize.xs, flexShrink: 0, textColor: c.muted },
      states: { active: { textColor: c.warning, fontWeight: t.fontWeight.semibold } },
      compoundStates: { 'danger:active': { textColor: c.danger } },
    },
    spinner: pending(t),
    missing: {
      base: {
        ...rail,
        borderWidth: { bottom: t.stroke.strong },
        borderColor: c.unknown,
        borderStyle: 'dashed',
      },
      variants,
    },
  };
}
