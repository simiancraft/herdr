import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function slider(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const control = {
    textSize: t.fontSize.sm,
    lineHeight: t.lineHeight.sm,
    fontWeight: t.fontWeight.medium,
  };
  const rail = { height: t.control.sliderTrackH, radius: t.radius.pill };
  const disc = (size: number) => ({ width: size, height: size });
  const passive = { cursor: 'default', hover: null, active: null } as const;
  return {
    root: {
      base: { minHeight: regular.hitH, gap: s.s8, alignItems: 'center' },
      densities: { compact: { minHeight: compact.hitH } },
    },
    label: {
      base: {
        ...control,
        width: 3 * s.s32,
        minWidth: 0,
        flexShrink: 1,
        truncate: true,
        textColor: c.soft,
      },
      states: { disabled: { textColor: c.disabled } },
    },
    track: {
      base: {
        height: t.density.regular.hitH,
        justifyContent: 'center',
        flexShrink: 0,
        cursor: 'pointer',
      },
      densities: { compact: { height: t.density.compact.hitH } },
      states: { readonly: { cursor: 'default' }, disabled: { cursor: 'not-allowed' } },
    },
    rail: {
      base: { ...rail, position: 'relative', flexShrink: 0, bg: c.well, cursor: 'pointer' },
      states: { readonly: { cursor: 'default' }, disabled: { bg: c.rule, cursor: 'not-allowed' } },
    },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.tintMs, easing: 'ease-out' }],
        ...rail,
        position: 'absolute',
        inset: { left: 0, top: 0 },
        bg: c.accent,
      },
      tones: {
        neutral: { bg: c.soft },
        info: { bg: c.info },
        success: { bg: c.success },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
      states: { disabled: { bg: c.muted } },
    },
    thumb: {
      base: {
        transitions: [{ property: 'left', duration: t.motion.tintMs, easing: 'ease-out' }],
        ...disc(regular.indicator),
        position: 'absolute',
        bg: c.foreground,
        radius: t.radius.pill,
        borderWidth: t.stroke.hairline,
        borderColor: c.well,
        cursor: 'pointer',
        hover: { borderColor: c.accent },
        active: { bg: c.accent, borderColor: c.well },
      },
      densities: { compact: disc(compact.indicator) },
      states: {
        readonly: passive,
        focused: { focusRing: { ...frame(t), inset: 0 } },
        disabled: { bg: c.disabled, cursor: 'not-allowed' },
      },
    },
    value: {
      base: {
        ...control,
        minWidth: s.s32,
        flexShrink: 0,
        justifyContent: 'end',
        alignItems: 'center',
        textColor: c.foreground,
      },
    },
    spinner: pending(t),
  };
}
