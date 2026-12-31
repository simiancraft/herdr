import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function switchSkin(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  type Metrics = KitTokens['density']['regular' | 'compact'];
  // The luminous disc stands proud of the rail. Keep the outer footprint constant.
  const track = (m: Metrics) => ({ width: m.switchTrackW, height: m.switchThumb });
  const offset = (m: Metrics, checked: boolean) => ({
    left: checked ? m.switchTrackW - m.switchTrackH : 0,
    top: (m.switchThumb - m.switchTrackH) / 2,
  });
  const thumb = (m: Metrics) => ({
    width: m.switchTrackH,
    height: m.switchTrackH,
    inset: offset(m, false),
  });
  const passive = { hover: null, active: null, cursor: 'default' } as const;
  const unavailable = { bg: c.rule };
  const disabled = { textColor: c.disabled };
  return {
    root: {
      base: {
        gap: s.s8,
        alignItems: 'center',
        minHeight: regular.hitH,
        padding: { x: s.s8, y: s.s4 },
        cursor: 'pointer',
        hover: { bg: c.hover },
        active: { bg: c.press },
      },
      densities: { compact: { minHeight: compact.hitH, gap: s.s6 } },
      states: {
        focused: { focusRing: { ...frame(t), inset: 0 } },
        readonly: passive,
        busy: passive,
        disabled: { cursor: 'not-allowed' },
      },
    },
    track: {
      base: {
        ...track(regular),
        position: 'relative',
        flexShrink: 0,
        bg: c.edge,
        radius: t.radius.pill,
      },
      densities: { compact: track(compact) },
      states: {
        checked: { bg: c.selectedHover },
        disabled: unavailable,
      },
      compoundStates: {
        'success:checked': { bg: c.successSubtle },
        'warning:checked': { bg: c.warningSubtle },
        'danger:checked': { bg: c.dangerSubtle },
        'info:checked': { bg: c.infoSubtle },
        'neutral:checked': { bg: c.edge },
      },
    },
    thumb: {
      base: {
        ...thumb(regular),
        position: 'absolute',
        bg: c.foreground,
        radius: t.radius.pill,
        transitions: [{ property: 'left', duration: t.motion.fastMs, easing: 'ease-out' }],
      },
      densities: { compact: thumb(compact) },
      states: {
        checked: { inset: offset(regular, true), bg: c.accent },
        disabled: { bg: c.disabled },
      },
      compoundStates: {
        'success:checked': { bg: c.success },
        'warning:checked': { bg: c.warning },
        'danger:checked': { bg: c.danger },
        'info:checked': { bg: c.info },
        'neutral:checked': { bg: c.foreground },
      },
      whenStates: [
        { all: ['checked'], density: 'compact', style: { inset: offset(compact, true) } },
      ],
    },
    label: {
      base: { textSize: t.fontSize.title, lineHeight: t.lineHeight.title, textColor: c.foreground },
      densities: { compact: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body } },
      sizes: { sm: { textSize: t.fontSize.sm }, lg: { textSize: t.fontSize.lg } },
      states: { disabled },
    },
    description: {
      base: { textSize: t.fontSize.sm, textColor: c.soft, lineHeight: t.lineHeight.sm },
      densities: { compact: { textSize: t.fontSize.xs } },
      states: { disabled },
    },
    spinner: pending(t),
  };
}
