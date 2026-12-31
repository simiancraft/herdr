/**
 * Neutral default skin rules for the `resizable` component.
 *
 * Uses `KitTokens` exclusively: a 1px structural edge line centered inside a
 * 10px compact or 12px regular hit strip, a centered 2x20 (horizontal split)
 * or 20x2 (vertical split) grip that shifts from soft at rest to foreground
 * ink on hover and accent cyan on active press, a warm inset focus frame on
 * the handle only, and muted divider and grip styling when disabled.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `resizable`. */
export function buildNeutralResizableSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };

  const paneRule = {
    base: {
      minWidth: t.space.s0,
      minHeight: t.space.s0,
      flexShrink: t.space.s1,
      overflowHidden: true,
      bg: t.colors.plate,
      padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
      gap: t.space.s6,
      textColor: t.colors.foreground,
      textSize: t.fontSize.md,
      lineHeight: t.lineHeight.body,
    },
    variants: {
      horizontal: {
        width: t.space.s0,
      },
      vertical: {
        height: t.space.s0,
      },
    },
    densities: {
      compact: {
        padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        gap: t.space.s4,
      },
      regular: {
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s6,
      },
    },
  };

  return {
    root: {
      base: {
        width: 'full',
        height: 'full',
        alignItems: 'stretch',
        overflowHidden: true,
        bg: t.colors.transparent,
      },
    },
    firstPane: paneRule,
    secondPane: paneRule,
    handle: {
      base: {
        position: 'relative',
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        cursor: 'pointer',
      },
      variants: {
        horizontal: {
          width: t.space.s12,
          height: 'full',
        },
        'horizontal-compact': {
          width: t.space.s10,
          height: 'full',
        },
        'horizontal-regular': {
          width: t.space.s12,
          height: 'full',
        },
        vertical: {
          width: 'full',
          height: t.space.s12,
        },
        'vertical-compact': {
          width: 'full',
          height: t.space.s10,
        },
        'vertical-regular': {
          width: 'full',
          height: t.space.s12,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    line: {
      base: {
        bg: t.colors.edge,
        flexShrink: t.space.s0,
      },
      variants: {
        horizontal: {
          width: t.stroke.hairline,
          height: 'full',
        },
        vertical: {
          width: 'full',
          height: t.stroke.hairline,
        },
      },
      states: {
        disabled: {
          bg: t.colors.rule,
        },
      },
    },
    grip: {
      base: {
        position: 'absolute',
        bg: t.colors.soft,
        radius: t.radius.pill,
        flexShrink: t.space.s0,
        hover: {
          bg: t.colors.foreground,
        },
        active: {
          bg: t.colors.accent,
        },
      },
      variants: {
        horizontal: {
          width: t.stroke.strong,
          height: t.space.s20,
        },
        vertical: {
          width: t.space.s20,
          height: t.stroke.strong,
        },
      },
      states: {
        highlighted: {
          bg: t.colors.foreground,
        },
        active: {
          bg: t.colors.accent,
        },
        pressed: {
          bg: t.colors.accent,
        },
        disabled: {
          bg: t.colors.disabled,
          hover: null,
          active: null,
        },
      },
    },
  };
}
