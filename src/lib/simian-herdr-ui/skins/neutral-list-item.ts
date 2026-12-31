/**
 * Neutral default skin rules for the `list-item` component.
 *
 * Uses `KitTokens` exclusively for plate row surfaces, single-line (32/40) and
 * two-line (48/56) compact and regular density metrics, 14/16 leading glyph
 * slots with an 8px gap, body titles with end truncation, soft captions with
 * end or start truncation, fixed trailing metadata with semantic tones, a 2px
 * accent left edge rule preserved through hover, press, focus, and disabled
 * states, and a reserved non-shifting inset focus frame.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `list-item`. */
export function buildNeutralListItemSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildListItemFocusRing(t);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };
  const compactTwoLineH = t.density.compact.rowH + t.lineHeight.sm;
  const regularTwoLineH = t.density.regular.rowH + t.lineHeight.sm;
  const passiveReset = {
    cursor: 'default' as const,
    hover: null,
    active: null,
  };
  const passiveVariants = [
    'passive',
    'passive-single',
    'passive-two-line',
    'passive-two-line-compact',
    'passive-two-line-regular',
  ] as const;

  return {
    root: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        alignItems: 'center',
        bg: t.colors.plate,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
        },
        regular: {
          minHeight: t.density.regular.rowH,
        },
      },
      variants: {
        single: {},
        'two-line': {
          minHeight: regularTwoLineH,
        },
        'two-line-compact': {
          minHeight: compactTwoLineH,
        },
        'two-line-regular': {
          minHeight: regularTwoLineH,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
        },
      },
    },
    main: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
        textColor: t.colors.foreground,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
      variants: {
        single: {},
        'two-line': {
          minHeight: regularTwoLineH,
        },
        'two-line-compact': {
          minHeight: compactTwoLineH,
        },
        'two-line-regular': {
          minHeight: regularTwoLineH,
        },
        passive: passiveReset,
        'passive-single': passiveReset,
        'passive-two-line': {
          minHeight: regularTwoLineH,
          ...passiveReset,
        },
        'passive-two-line-compact': {
          minHeight: compactTwoLineH,
          ...passiveReset,
        },
        'passive-two-line-regular': {
          minHeight: regularTwoLineH,
          ...passiveReset,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: selectedEdge,
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
          },
        },
        pressed: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
        busy: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['selected', 'pressed'],
          style: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
            edgeRules: selectedEdge,
          },
        },
        {
          all: ['selected', 'focused'],
          style: {
            edgeRules: selectedEdge,
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
        {
          all: ['selected', 'disabled'],
          style: {
            edgeRules: selectedEdge,
          },
        },
        ...passiveVariants.map((variant) => ({
          all: ['selected'] as const,
          variant,
          style: {
            edgeRules: selectedEdge,
            ...passiveReset,
          },
        })),
      ],
    },
    glyph: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.xs,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
        },
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    content: {
      base: {
        minWidth: t.space.s0,
        flexGrow: t.space.s1,
        justifyContent: 'center',
        gap: t.space.s2,
        overflowHidden: true,
      },
    },
    title: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    subtitle: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      variants: {
        illustrated: { truncate: false, textSize: t.fontSize.sm },
        end: {
          truncate: 'end',
        },
        start: {
          truncate: 'start',
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    metadata: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        gap: t.space.s4,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: {
          textColor: t.colors.warning,
          fontWeight: t.fontWeight.semibold,
        },
        danger: {
          textColor: t.colors.danger,
          fontWeight: t.fontWeight.semibold,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: t.density.regular.indicator,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      densities: {
        compact: {
          minWidth: t.density.compact.indicator,
        },
        regular: {
          minWidth: t.density.regular.indicator,
        },
      },
    },
    trailingAction: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        padding: { right: t.density.regular.rowInsetX },
      },
      densities: {
        compact: {
          padding: { right: t.density.compact.rowInsetX },
        },
        regular: {
          padding: { right: t.density.regular.rowInsetX },
        },
      },
    },
  };
}

function buildListItemFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}
