import type { ComponentSkinParts } from '../contract.ts';
import { type KitTokens, READOUT_FONT } from '../tokens.ts';

export function progress(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s } = t;
  const body = {
    textSize: t.fontSize.md,
    lineHeight: t.lineHeight.body,
    fontWeight: t.fontWeight.regular,
  };
  const compact = {
    textSize: t.fontSize.sm,
    lineHeight: t.lineHeight.sm,
    fontWeight: t.fontWeight.medium,
  };
  return {
    root: { base: { width: 'full', gap: s.s4 }, densities: { compact: { gap: s.s2 } } },
    header: {
      base: { width: 'full', gap: s.s8, alignItems: 'center', justifyContent: 'end' },
      densities: { compact: { gap: s.s6 } },
    },
    label: {
      base: { ...body, minWidth: 0, flexGrow: 1, flexShrink: 1, truncate: true, textColor: c.soft },
      densities: { compact },
      states: { disabled: { textColor: c.muted } },
    },
    value: {
      base: { ...body, fontFamily: READOUT_FONT, flexShrink: 0, textColor: c.foreground },
      densities: { compact },
      variants: { indeterminate: { textColor: c.soft }, unavailable: { textColor: c.unknown } },
    },
    track: {
      base: {
        position: 'relative',
        width: 'full',
        height: t.control.progressH,
        bg: c.well,
        radius: t.radius.pill,
        overflowHidden: true,
        alignItems: 'center',
      },
      densities: { compact: { height: t.control.sliderTrackH } },
    },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.normalMs, easing: 'ease-out' }],
        height: 'full',
        bg: c.accent,
        radius: t.radius.pill,
      },
      tones: {
        neutral: { bg: c.soft },
        info: { bg: c.info },
        success: { bg: c.success },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
      states: {
        indeterminate: {
          position: 'absolute',
          inset: { left: 0, top: 0 },
          width: s.s32,
          loops: [
            {
              property: 'left',
              from: 0,
              to: s.s32,
              period: t.motion.cycleMs,
              easing: 'ease-in-out',
            },
          ],
        },
        disabled: { bg: c.disabled },
      },
    },
  };
}
