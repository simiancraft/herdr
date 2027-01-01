/**
 * Skin rules of the carousel's card row, the same in every skin: the large arrows that lie on
 * the cards, and the line of marks below them. All values come from the skin's own tokens.
 */

import type { ComponentSkinParts, SkinFocusRingSpec, SkinPartStyle } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** An arrow on top of the cards: opaque, since a card of any color may lie behind it. */
export function overlayArrowStyle(t: KitTokens): SkinPartStyle {
  const size = t.space.s32 + t.space.s8;
  return {
    width: size,
    height: size,
    bg: t.colors.popover,
    borderColor: t.colors.borderStrong,
    shadow: 'md',
    glyph: { size: t.space.s20, color: t.colors.foreground },
    textColor: t.colors.foreground,
    textSize: t.fontSize.xl,
  };
}

/** A card that wants attention lies this way: the arrow has room for its sign, in its color. */
export function overlayArrowAlert(t: KitTokens): SkinPartStyle {
  return {
    width: 2 * t.space.s32,
    gap: t.space.s4,
    borderColor: t.colors.danger,
    borderWidth: t.stroke.strong,
    glyph: { color: t.colors.danger },
    textColor: t.colors.danger,
    hover: { borderColor: t.colors.danger, textColor: t.colors.danger },
  };
}

/** The focus mark of an arrow that lies on the cards follows its round shape. */
export function overlayArrowFocus(
  t: KitTokens,
  ring: SkinFocusRingSpec,
): ComponentSkinParts[string]['whenStates'] {
  const focusRing = { ...ring, inset: 0, radius: t.radius.pill };
  return [{ all: ['focused'], variant: 'overlay', style: { focusRing } }];
}

/** The position text beside the marks instead of on a line of its own. */
export function besidePositionStyle(t: KitTokens): SkinPartStyle {
  return { width: 'auto', flexShrink: 0, padding: { left: t.space.s10 } };
}

export function markParts(t: KitTokens, focusRing: SkinFocusRingSpec): ComponentSkinParts {
  return {
    marks: {
      base: {
        width: 'full',
        padding: { top: t.space.s8 },
        alignItems: 'center',
        justifyContent: 'center',
      },
      variants: {
        line: { width: 'auto', minWidth: 0, padding: { top: t.space.s0 }, justifyContent: 'start' },
      },
    },
    mark: {
      base: {
        position: 'relative',
        width: t.space.s24,
        height: t.space.s24,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        hover: { bg: t.colors.hover },
        active: { bg: t.colors.press },
      },
      states: {
        // A line under the marks in view reads as one bar and does not rest on color or size.
        active: { edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.accent } } },
        focused: { focusRing },
      },
    },
  };
}
