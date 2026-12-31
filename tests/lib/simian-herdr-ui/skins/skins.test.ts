import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { defineSkin, mergeSkinPartStyle, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { auditKitTokens, resolveKitTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { findAllNodes, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('skins/tokens, contract, and neutral skin', () => {
  test('resolveKitTokens derives valid dark and light token palettes and passes auditKitTokens', () => {
    const darkTokens = resolveKitTokens({
      canvas: '#090d16',
      foreground: '#e2e8f0',
      accent: '#38bdf8',
    });
    expect(darkTokens.appearance).toBe('dark');
    expect(auditKitTokens(darkTokens)).toEqual({
      ok: true,
      colorCount: Object.keys(darkTokens.colors).length,
      invalidKeys: [],
    });

    const lightTokens = resolveKitTokens({
      canvas: '#f8fafc',
      foreground: '#0f172a',
      accent: '#028`',
    });
    expect(lightTokens.appearance).toBe('light');
    expect(auditKitTokens(lightTokens).ok).toBe(true);
  });

  test('resolvePartStyle composes base -> variant -> tone -> compound -> size -> states deterministically', () => {
    const tokens = resolveKitTokens();
    const resolved = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'button',
      part: 'root',
      variant: 'solid',
      tone: 'accent',
      size: 'lg',
      states: ['focused', 'disabled'],
    });

    expect(resolved.height).toBe(tokens.control.lgH);
    expect(resolved.bg).toBe(tokens.colors.accent);
    expect(resolved.opacity).toBe(tokens.opacity.disabled);
    expect(resolved.hover).toBeUndefined();
    expect(resolved.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    const cleared = mergeSkinPartStyle(resolved, { focusRing: null });
    expect(cleared.focusRing).toBeUndefined();
  });

  test('custom designer skin expresses gradient fill, gradient stroke, notch, glow, and transition without touching button logic', () => {
    const tokens = resolveKitTokens();
    const sciFiSkin = defineSkin({
      name: 'stellar-prototype',
      components: {
        button: (t) => ({
          root: {
            base: {
              height: t.control.mdH,
              padding: { x: t.space.s14 },
              textColor: t.colors.foreground,
              gradient: {
                angle: 135,
                from: t.colors.surface,
                to: t.colors.raised,
                colorSpace: 'oklab',
              },
              gradientStroke: {
                width: t.stroke.hairline,
                gradient: {
                  angle: 90,
                  from: t.colors.accent,
                  to: t.colors.info,
                },
                dashArray: [t.space.s4, t.space.s2],
              },
              notch: {
                size: t.control.notchSm,
                corners: ['top-left', 'bottom-right'],
                strokeColor: t.colors.accent,
                strokeWidth: t.stroke.hairline,
              },
              glow: {
                color: t.colors.accentGlow,
                width: t.stroke.strong,
                opacity: t.opacity.glow,
              },
              transitions: [
                {
                  property: 'opacity',
                  duration: t.motion.normalMs,
                  easing: 'ease-in-out',
                },
              ],
            },
          },
        }),
      },
    });

    const view = mountKit(
      (ctx) =>
        renderButton(ctx, {
          id: 'skinned-btn',
          label: 'Engage',
        }),
      { tokens, skin: sciFiSkin },
    );

    try {
      const root = view.root();
      expect(findNodeById(root, 'skinned-btn-gradient')).not.toBeNull();
      expect(findNodeById(root, 'skinned-btn-gradient-stroke')).not.toBeNull();
      expect(findNodeById(root, 'skinned-btn-notch')).not.toBeNull();
      expect(findNodeById(root, 'skinned-btn-glow')).not.toBeNull();
      expect(readLastCallArg(root, 'transition')).toBe('opacity');

      const paintNodes = findAllNodes(root).filter((n) => n.kind === 'paint_path');
      expect(paintNodes.length).toBeGreaterThanOrEqual(3);
    } finally {
      view.dispose();
    }
  });

  test('supports compound state sets, independent density, per-side edge rules, reserved focus inset, glyph orientation, pixel line-height, and reduced-motion pending fallback', () => {
    const tokens = resolveKitTokens();
    const customSkin = defineSkin({
      name: 'compound-review-skin',
      components: {
        accordion: (t) => ({
          trigger: {
            base: {
              minHeight: t.density.regular.rowH,
              lineHeight: t.lineHeight.title,
              borderWidth: { bottom: t.stroke.hairline },
              borderColor: t.colors.rule,
              hover: { bg: t.colors.hover },
            },
            densities: {
              compact: { minHeight: t.density.compact.rowH },
              regular: { minHeight: t.density.regular.rowH },
            },
            states: {
              open: { bg: t.colors.plate },
              selected: {
                bg: t.colors.selected,
                edgeRules: {
                  left: { width: t.stroke.strong, color: t.colors.accent },
                },
              },
              focused: {
                focusRing: {
                  frameColor: t.colors.focusRing,
                  frameWidth: t.stroke.focusFrame,
                  separatorColor: t.colors.focusSeparator,
                  separatorWidth: t.stroke.focusSeparator,
                  inset: t.space.s0,
                  radius: t.radius.none,
                },
              },
            },
            whenStates: [
              {
                all: ['open', 'selected', 'focused'],
                style: {
                  focusRing: {
                    frameColor: t.colors.focusRing,
                    frameWidth: t.stroke.focusFrame,
                    separatorColor: t.colors.focusSeparator,
                    separatorWidth: t.stroke.focusSeparator,
                    inset: t.stroke.strong,
                    radius: t.radius.none,
                  },
                },
              },
            ],
          },
          indicator: {
            states: {
              closed: { glyph: { orientation: 'right', color: t.colors.soft } },
              open: { glyph: { orientation: 'down', color: t.colors.foreground } },
            },
          },
        }),
        button: (t) => ({
          root: {
            base: {
              lineHeight: t.lineHeight.sm,
              truncate: 'start',
              transitions: [{ property: 'opacity', duration: t.motion.tintMs }],
            },
          },
          spinner: {
            base: {
              pendingIndicator: {
                staticMark: '[busy]',
                color: t.colors.accent,
              },
            },
          },
        }),
      },
    });

    const compoundResolved = resolvePartStyle(customSkin, tokens, {
      component: 'accordion',
      part: 'trigger',
      density: 'compact',
      states: new Set(['open', 'selected', 'focused']),
    });
    expect(compoundResolved.minHeight).toBe(tokens.density.compact.rowH);
    expect(compoundResolved.bg).toBe(tokens.colors.selected);
    expect(compoundResolved.borderWidth).toEqual({ bottom: tokens.stroke.hairline });
    expect(compoundResolved.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(compoundResolved.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(compoundResolved.focusRing?.radius).toBe(tokens.radius.none);

    const disabledSuppressesHover = resolvePartStyle(customSkin, tokens, {
      component: 'accordion',
      part: 'trigger',
      states: new Set(['selected', 'disabled']),
    });
    expect(disabledSuppressesHover.hover).toBeUndefined();
    expect(disabledSuppressesHover.edgeRules?.left?.color).toBe(tokens.colors.accent);

    const closedGlyph = resolvePartStyle(customSkin, tokens, {
      component: 'accordion',
      part: 'indicator',
      states: ['closed'],
    });
    const openGlyph = resolvePartStyle(customSkin, tokens, {
      component: 'accordion',
      part: 'indicator',
      states: ['open'],
    });
    expect(closedGlyph.glyph?.orientation).toBe('right');
    expect(openGlyph.glyph?.orientation).toBe('down');
    expect(openGlyph.glyph?.color).toBe(tokens.colors.foreground);

    let resolvePending: (() => void) | undefined;
    const view = mountKit(
      (ctx) =>
        renderButton(ctx, {
          id: 'rm-btn',
          label: 'Sync',
          leadingText: '●',
          onPress: () =>
            new Promise<void>((res) => {
              resolvePending = res;
            }),
        }),
      { tokens, skin: customSkin, reducedMotion: true },
    );
    try {
      const rootBefore = view.root();
      // Pixel line-height must format with "px" so GPUI does not treat it as a multiplier.
      expect(readLastCallArg(rootBefore, 'line_height')).toBe(`${tokens.lineHeight.sm}px`);
      // Start-ellipsis path truncation calls text_ellipsis_start on the GPUI element.
      expect(rootBefore.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(true);
      // Reduced motion suppresses transitions.
      expect(readLastCallArg(rootBefore, 'transition')).toBeUndefined();

      view.click('rm-btn');
      const leadingAfter = findNodeById(view.root(), 'rm-btn-leading');
      expect(leadingAfter).not.toBeNull();
      // Pending spinner replaces leading glyph in-place using static reduced-motion mark.
      expect(JSON.stringify(leadingAfter)).toContain('[busy]');
      resolvePending?.();
    } finally {
      view.dispose();
    }
  });
});
