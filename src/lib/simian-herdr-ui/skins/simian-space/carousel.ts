import {
  besidePositionStyle,
  markParts,
  overlayArrowAlert,
  overlayArrowFocus,
  overlayArrowStyle,
} from '../card-row.ts';
import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function carousel(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d } = t;
  const regular = { width: 4 * s.s32 + s.s16, height: 2 * s.s32 + s.s16 };
  const compact = { width: 3 * s.s32 + s.s16, height: 2 * s.s32 };
  const centered = { alignItems: 'center', justifyContent: 'center' } as const;
  const caption = { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm };
  const disabled = { textColor: c.disabled };
  const hover = { bg: c.hover, textColor: c.foreground };
  const active = { bg: c.press, textColor: c.foreground };
  const arrow = (orientation: 'left' | 'right'): ComponentSkinParts[string] => ({
    base: {
      ...centered,
      width: d.regular.discSize,
      height: d.regular.discSize,
      flexShrink: 0,
      radius: t.radius.pill,
      borderWidth: t.stroke.hairline,
      borderColor: c.edge,
      bg: c.plate,
      textColor: c.soft,
      glyph: { orientation, size: d.regular.indicator, color: c.soft },
      cursor: 'pointer',
      hover: { ...hover, borderColor: c.foreground },
      active,
    },
    densities: {
      compact: {
        width: d.compact.discSize,
        height: d.compact.discSize,
        glyph: { size: d.compact.indicator },
      },
    },
    variants: { overlay: overlayArrowStyle(t) },
    compound: { 'overlay:danger': overlayArrowAlert(t) },
    whenStates: overlayArrowFocus(t, frame(t)),
    states: {
      focused: { focusRing: { ...frame(t), inset: 0 } },
      disabled: {
        ...disabled,
        glyph: { color: c.disabled },
        borderColor: c.rule,
        cursor: 'not-allowed',
      },
    },
  });
  return {
    root: { base: { width: 'full', gap: s.s6 }, densities: { compact: { gap: s.s4 } } },
    controls: { base: { width: 'full', gap: s.s8, alignItems: 'center' } },
    previous: arrow('left'),
    next: arrow('right'),
    viewport: { base: { flexGrow: 1, minWidth: 0, overflowHidden: true } },
    track: { base: { gap: s.s8, alignItems: 'stretch' } },
    slide: {
      base: {
        position: 'relative',
        width: regular.width,
        flexShrink: 0,
        overflowHidden: true,
        bg: c.plate,
        cursor: 'pointer',
        hover,
        active,
      },
      densities: { compact: { width: compact.width } },
      states: {
        focused: { focusRing: frame(t) },
        disabled: { cursor: 'not-allowed' },
      },
    },
    media: {
      base: { ...regular, ...centered, ...caption, bg: c.well, overflowHidden: true },
      densities: { compact },
      variants: {
        unavailable: {
          textColor: c.unknown,
          borderWidth: { bottom: t.stroke.hairline },
          borderColor: c.rule,
          padding: { x: s.s6 },
        },
      },
    },
    caption: {
      base: {
        position: 'relative',
        width: 'full',
        padding: { x: s.s8, y: s.s6 },
        alignItems: 'center',
        fontFamily: HEADING_FONT,
        fontWeight: t.fontWeight.medium,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        textColor: c.soft,
        truncate: true,
        bg: c.plate,
        hover,
        active,
      },
      densities: { compact: { padding: { x: s.s6, y: s.s4 }, textSize: t.fontSize.xs } },
      states: {
        selected: {
          bg: c.selected,
          textColor: c.foreground,
          edgeRules: { bottom: { width: t.stroke.strong, color: c.accent } },
          hover: { bg: c.selectedHover },
        },
        disabled: { ...disabled, bg: c.plate },
      },
    },
    position: {
      base: {
        ...caption,
        width: 'full',
        alignItems: 'center',
        justifyContent: 'end',
        textColor: c.soft,
      },
      variants: { beside: besidePositionStyle(t) },
      states: { disabled },
    },
    ...markParts(t, frame(t)),
  };
}
