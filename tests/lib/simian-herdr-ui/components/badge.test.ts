import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { badgePrimitive, renderBadge } = await import(
  '../../../../src/lib/simian-herdr-ui/components/badge/badge.ts'
);
const { BADGE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/badge/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/badge', () => {
  test('renders a flat caption plate with 2px vertical and 6px horizontal padding, 4px gap, and no tab stop', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-flat',
        count: 12,
      }),
    );

    try {
      const root = view.root();
      expect(badgePrimitive.definitionName).toBe('badge');
      expect(roleOfNode(root)).toBeUndefined();
      expect(gpuiRoleOfNode(root)).toBeUndefined();
      expect(attrOfNode(root, 'aria-live')).toBeUndefined();
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });

      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.plate);
      expect(readLastCallArg(root, 'py')).toBe(2);
      expect(readLastCallArg(root, 'px')).toBe(6);
      expect(readLastCallArg(root, 'gap')).toBe(4);
      expect(readLastCallArg(root, 'rounded')).toBe(0);
      expect(readLastCallArg(root, 'text_color')).toBe(tokens.colors.foreground);
      expect(readLastCallArg(root, 'text_size')).toBe(tokens.fontSize.xs);
      expect(readLastCallArg(root, 'line_height')).toBe(`${tokens.lineHeight.sm}px`);
      expect(readLastCallArg(root, 'font_weight')).toBe(tokens.fontWeight.medium);

      expect(findNodesBySlot(root, 'badge-symbol').length).toBe(0);
      expect(findNodesBySlot(root, 'badge-spinner').length).toBe(0);
      const counts = findNodesBySlot(root, 'badge-count');
      expect(counts.length).toBe(1);
      expect(counts[0] !== undefined ? collectNodeText(counts[0]) : []).toEqual(['12']);
    } finally {
      view.dispose();
    }
  });

  test('exposes role="status" and aria-live="polite" only when live is true', () => {
    const liveView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-live',
        count: 3,
        live: true,
        ariaLabel: '3 active warnings',
      }),
    );

    try {
      const root = liveView.root();
      expect(roleOfNode(root)).toBe('status');
      expect(gpuiRoleOfNode(root)).toBe('status');
      expect(attrOfNode(root, 'aria-live')).toBe('polite');
      expect(attrOfNode(root, 'data-live')).toBe('');
      expect(attrOfNode(root, 'aria-label')).toBe('3 active warnings');
      expect(readLastCallArg(root, 'accessibility_label')).toBe('3 active warnings');
    } finally {
      liveView.dispose();
    }

    const staticView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-static',
        count: 3,
        live: false,
      }),
    );

    try {
      const root = staticView.root();
      expect(roleOfNode(root)).toBeUndefined();
      expect(gpuiRoleOfNode(root)).toBeUndefined();
      expect(attrOfNode(root, 'aria-live')).toBeUndefined();
    } finally {
      staticView.dispose();
    }
  });

  test('compares 0, 1, 100, text, and unknown (null or unavailable) while reserving count width by default', () => {
    const tokens = resolveKitTokens();
    const cases: Array<{
      readonly id: string;
      readonly count: number | string | null;
      readonly expected: string;
      readonly unknown: boolean;
    }> = [
      { id: 'c-zero', count: 0, expected: '0', unknown: false },
      { id: 'c-one', count: 1, expected: '1', unknown: false },
      { id: 'c-hundred', count: 100, expected: '100', unknown: false },
      { id: 'c-text', count: '99+', expected: '99+', unknown: false },
      { id: 'c-null', count: null, expected: 'Unknown', unknown: true },
    ];

    for (const item of cases) {
      const view = mountKit((ctx) =>
        renderBadge(ctx, {
          id: item.id,
          count: item.count,
        }),
      );
      try {
        const root = view.root();
        const countNode = findNodesBySlot(root, 'badge-count')[0];
        expect(countNode).toBeDefined();
        if (countNode !== undefined) {
          expect(collectNodeText(countNode)).toEqual([item.expected]);
          expect(readLastCallArg(countNode, 'min_w')).toBe(tokens.space.s24);
          expect(attrOfNode(countNode, 'data-reserve-width')).toBe('');
          expect(readLastCallArg(countNode, 'text_color')).toBe(
            item.unknown ? tokens.colors.unknown : tokens.colors.foreground,
          );
          expect(attrOfNode(countNode, 'data-unknown')).toBe(item.unknown ? '' : undefined);
        }
      } finally {
        view.dispose();
      }
    }

    const unavailableView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'c-unavail',
        count: 5,
        unavailable: true,
        reserveCountWidth: false,
      }),
    );
    try {
      const countNode = findNodesBySlot(unavailableView.root(), 'badge-count')[0];
      expect(countNode).toBeDefined();
      if (countNode !== undefined) {
        expect(collectNodeText(countNode)).toEqual(['Unknown']);
        expect(readLastCallArg(countNode, 'min_w')).toBeUndefined();
        expect(readLastCallArg(countNode, 'text_color')).toBe(tokens.colors.unknown);
      }
    } finally {
      unavailableView.dispose();
    }
  });

  test('limits semantic tone colors to the 12px leading symbol while keeping plate and caption ink neutral', () => {
    const tokens = resolveKitTokens();
    const tones = [
      { tone: 'neutral' as const, glyph: '•', expected: tokens.colors.soft },
      { tone: 'accent' as const, glyph: '◆', expected: tokens.colors.accent },
      { tone: 'info' as const, glyph: '○', expected: tokens.colors.info },
      { tone: 'success' as const, glyph: '✓', expected: tokens.colors.success },
      { tone: 'warning' as const, glyph: '▲', expected: tokens.colors.warning },
      { tone: 'danger' as const, glyph: '✕', expected: tokens.colors.danger },
    ];

    for (const item of tones) {
      const view = mountKit((ctx) =>
        renderBadge(ctx, {
          id: `badge-tone-${item.tone}`,
          symbolText: item.glyph,
          tone: item.tone,
          count: 8,
        }),
      );
      try {
        const root = view.root();
        expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.plate);
        expect(readLastCallArg(root, 'text_color')).toBe(tokens.colors.foreground);

        const symNode = findNodesBySlot(root, 'badge-symbol')[0];
        expect(symNode).toBeDefined();
        if (symNode !== undefined) {
          expect(roleOfNode(symNode)).toBe('presentation');
          expect(attrOfNode(symNode, 'aria-hidden')).toBe('true');
          expect(readLastCallArg(symNode, 'w')).toBe(12);
          expect(readLastCallArg(symNode, 'h')).toBe(12);
          expect(readLastCallArg(symNode, 'text_color')).toBe(item.expected);
          expect(collectNodeText(symNode)).toEqual([item.glyph]);
        }

        const countNode = findNodesBySlot(root, 'badge-count')[0];
        expect(countNode).toBeDefined();
        if (countNode !== undefined) {
          expect(readLastCallArg(countNode, 'text_color')).toBe(tokens.colors.foreground);
        }
      } finally {
        view.dispose();
      }
    }

    const svgView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-svg-symbol',
        symbolIcon: 'icons/alert.svg',
        tone: 'danger',
        count: 1,
      }),
    );
    try {
      const symNode = findNodesBySlot(svgView.root(), 'badge-symbol')[0];
      expect(symNode).toBeDefined();
      if (symNode !== undefined) {
        const svgChild = findAllNodes(symNode).find((node) => node.kind === 'svg');
        expect(svgChild).toBeDefined();
        if (svgChild !== undefined) {
          expect(readLastCallArg(svgChild, 'size')).toBe(tokens.control.iconXs);
        }
      }
    } finally {
      svgView.dispose();
    }
  });

  test('renders pending spinner with reduced-motion fallback and keeps disabled values visible without fading', () => {
    const tokens = resolveKitTokens();
    const pendingView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-pending',
        count: 4,
        pending: true,
      }),
    );
    try {
      const root = pendingView.root();
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      const spinners = findNodesBySlot(root, 'badge-spinner');
      expect(spinners.length).toBe(1);
      const spinner = spinners[0];
      expect(spinner).toBeDefined();
      if (spinner !== undefined) {
        expect(roleOfNode(spinner)).toBe('presentation');
        expect(attrOfNode(spinner, 'aria-hidden')).toBe('true');
        const hasFrames = findAllNodes(spinner).some((node) =>
          node.calls.some((call) => call.method === 'frames'),
        );
        expect(hasFrames).toBe(true);
      }
    } finally {
      pendingView.dispose();
    }

    const reducedMotionView = mountKit(
      (ctx) =>
        renderBadge(ctx, {
          id: 'badge-pending-rm',
          count: 4,
          pending: true,
        }),
      { reducedMotion: true },
    );
    try {
      const spinner = findNodesBySlot(reducedMotionView.root(), 'badge-spinner')[0];
      expect(spinner).toBeDefined();
      if (spinner !== undefined) {
        expect(collectNodeText(spinner)).toEqual(['…']);
        const hasFrames = findAllNodes(spinner).some((node) =>
          node.calls.some((call) => call.method === 'frames'),
        );
        expect(hasFrames).toBe(false);
      }
    } finally {
      reducedMotionView.dispose();
    }

    const disabledView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-disabled',
        symbolText: '•',
        count: 7,
        disabled: true,
      }),
    );
    try {
      const root = disabledView.root();
      expect(attrOfNode(root, 'data-disabled')).toBe('');
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();
      const countNode = findNodesBySlot(root, 'badge-count')[0];
      expect(countNode).toBeDefined();
      if (countNode !== undefined) {
        expect(collectNodeText(countNode)).toEqual(['7']);
        expect(readLastCallArg(countNode, 'text_color')).toBe(tokens.colors.foreground);
      }
    } finally {
      disabledView.dispose();
    }
  });

  test('supports compact vs regular density, imperative count updates, and duplicate-free catalogue scenes', () => {
    const tokens = resolveKitTokens();
    const compactView = mountKit((ctx) =>
      renderBadge(ctx, {
        id: 'badge-compact',
        count: 9,
        density: 'compact',
      }),
    );
    expect(readLastCallArg(compactView.root(), 'min_h')).toBe(tokens.space.s20);
    expect(readLastCallArg(compactView.root(), 'py')).toBe(2);
    expect(readLastCallArg(compactView.root(), 'px')).toBe(6);
    compactView.dispose();

    const regularView = mountKit(
      (ctx) =>
        renderBadge(ctx, {
          id: 'badge-regular',
          count: 9,
        }),
      { density: 'regular' },
    );
    expect(readLastCallArg(regularView.root(), 'min_h')).toBe(tokens.space.s24);
    expect(readLastCallArg(regularView.root(), 'py')).toBe(2);
    expect(readLastCallArg(regularView.root(), 'px')).toBe(6);
    regularView.dispose();

    const inst = badgePrimitive.create({ id: 'badge-live-api', count: 0, live: true });
    expect(inst.api.getCount()).toBe(0);
    expect(inst.api.getDisplayCount()).toBe('0');
    expect(inst.api.isUnknown()).toBe(false);
    expect(inst.api.isLive()).toBe(true);

    inst.api.setCount(1);
    expect(inst.api.getDisplayCount()).toBe('1');
    inst.api.setCount(100);
    expect(inst.api.getDisplayCount()).toBe('100');
    inst.api.setCount(null);
    expect(inst.api.getDisplayCount()).toBe('Unknown');
    expect(inst.api.isUnknown()).toBe(true);
    inst.destroy();

    expect(BADGE_CATALOGUE_ENTRY.category).toBe('basics');
    expect(BADGE_CATALOGUE_ENTRY.parts).toEqual(['root', 'symbol', 'count', 'spinner']);
    for (const scene of BADGE_CATALOGUE_ENTRY.scenes) {
      const sceneView = mountKit((ctx) => scene.render(ctx));
      try {
        expect(sceneView.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(sceneView.root())).toEqual([]);
      } finally {
        sceneView.dispose();
      }
    }
  });
});
