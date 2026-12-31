/**
 * Neutral default skin rules for the `drawer` component.
 *
 * Uses `KitTokens` exclusively: a flexible spatial context region, an edge-docked
 * panel with an inward border and accent edge rule (`left` for `side='right'`,
 * `right` for `side='left'`, and `top` for `side='bottom'`), a translucent veil
 * for modal overlays, plate header and footer bands, and a warm focus frame on
 * trigger and close controls.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const DRAWER_DEFAULT_WIDTH = 320;
const DRAWER_DEFAULT_HEIGHT = 220;

/** Builds the neutral skin part table for `drawer`. */
export function buildNeutralDrawerSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };

  const rightDock = {
    width: DRAWER_DEFAULT_WIDTH,
    height: 'full' as const,
    borderWidth: { left: t.stroke.hairline },
    borderColor: t.colors.edge,
    edgeRules: { left: { width: t.stroke.strong, color: t.colors.accent } },
  };

  const leftDock = {
    width: DRAWER_DEFAULT_WIDTH,
    height: 'full' as const,
    borderWidth: { right: t.stroke.hairline },
    borderColor: t.colors.edge,
    edgeRules: { right: { width: t.stroke.strong, color: t.colors.accent } },
  };

  const bottomDock = {
    width: 'full' as const,
    height: DRAWER_DEFAULT_HEIGHT,
    borderWidth: { top: t.stroke.hairline },
    borderColor: t.colors.edge,
    edgeRules: { top: { width: t.stroke.strong, color: t.colors.accent } },
  };

  return {
    root: {
      base: {
        position: 'relative',
        width: 'full',
        height: 'full',
        alignItems: 'stretch',
        overflowHidden: true,
        bg: t.colors.transparent,
      },
    },
    context: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        minHeight: t.space.s0,
        width: 'full',
        height: 'full',
        gap: t.space.s10,
        overflowHidden: true,
        bg: t.colors.transparent,
      },
    },
    trigger: {
      base: {
        height: t.control.mdH,
        padding: { x: t.space.s12 },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.selected,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    veil: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        bg: t.colors.veil,
        cursor: 'pointer',
      },
      variants: {
        dismissible: {
          cursor: 'pointer',
        },
        'non-dismissible': {
          cursor: 'default',
        },
      },
    },
    panel: {
      base: {
        flexShrink: t.space.s0,
        bg: t.colors.surface,
        borderColor: t.colors.edge,
        overflowHidden: true,
        shadow: 'md',
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      variants: {
        right: {
          ...rightDock,
          shadow: 'sm',
        },
        left: {
          ...leftDock,
          shadow: 'sm',
        },
        bottom: {
          ...bottomDock,
          shadow: 'sm',
        },
        'right-modal': {
          ...rightDock,
          bg: t.colors.popover,
          shadow: 'lg',
        },
        'left-modal': {
          ...leftDock,
          bg: t.colors.popover,
          shadow: 'lg',
        },
        'bottom-modal': {
          ...bottomDock,
          bg: t.colors.popover,
          shadow: 'lg',
        },
      },
    },
    header: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'start',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
        flexShrink: t.space.s0,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
          gap: t.space.s8,
        },
      },
    },
    title: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.lg,
        lineHeight: t.lineHeight.lg,
        fontWeight: t.fontWeight.semibold,
      },
    },
    description: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
    },
    body: {
      base: {
        width: 'full',
        flexGrow: t.space.s1,
        minHeight: t.space.s0,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s12,
        bg: t.colors.transparent,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
          gap: t.space.s8,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
          gap: t.space.s12,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
        bg: t.colors.plate,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        flexShrink: t.space.s0,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
          gap: t.space.s8,
        },
      },
    },
    close: {
      base: {
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.lg,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.border,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.hitH,
          height: t.density.compact.hitH,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.density.regular.hitH,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
  };
}
