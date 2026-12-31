import { describe, expect, test } from 'bun:test';
import type { ViewportTransform } from '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts';
import type {
  ViewportApi,
  ViewportController,
  ViewportItem,
  ViewportOptions,
  ViewportPrimitiveInstance,
  ViewportRenderOptions,
  ViewportSelectionChangeReason,
  ViewportTransformChangeReason,
} from '../../../../src/lib/simian-herdr-ui/components/viewport/viewport.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { screenToWorld, worldToScreen } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts'
);
const { VIEWPORT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/viewport/scene.ts'
);
const { createViewportController, renderViewport, viewportPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/viewport/viewport.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const SAMPLE_ITEMS: readonly ViewportItem[] = [
  { id: 'alpha', label: 'Alpha Beacon', x: 60, y: 40, badge: 'A1' },
  { id: 'beta', label: 'Beta Beacon', x: 220, y: 120, badge: 'B2' },
  { id: 'gamma', label: 'Gamma Beacon', x: 340, y: 60 },
];

const THIRTY_BEACONS: readonly ViewportItem[] = Array.from({ length: 30 }, (_unused, index) => ({
  id: `beacon-${index + 1}`,
  label: `Beacon ${String(index + 1).padStart(2, '0')}`,
  x: (index % 6) * 110 + 24,
  y: Math.floor(index / 6) * 76 + 20,
  badge: index % 2 === 0 ? `S${index + 1}` : undefined,
}));

describe('components/viewport', () => {
  test('pans smoothly via stage pointer drag with windowDrag and stops after release', () => {
    const reasons: ViewportTransformChangeReason[] = [];
    const controller: ViewportController = createViewportController();
    const renderOpts: ViewportRenderOptions = {
      id: 'vp-drag',
      items: SAMPLE_ITEMS,
      controller,
      onTransformChange: (_next, details) => {
        reasons.push(details.reason);
      },
    };
    const view = mountKit((ctx) => renderViewport(ctx, renderOpts));
    const stage = () => findNodeById(view.root(), 'vp-drag-stage') as unknown as RecordedNode;
    const cx = makeFakeContext();

    try {
      expect(stage().calls.some((c) => c.method === 'on_window_mouse_move')).toBe(true);
      expect(stage().calls.some((c) => c.method === 'on_window_mouse_up')).toBe(true);

      stage().mouseDown.get('left')?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: 100, y: 80 },
          local_position: { x: 100, y: 80 },
          modifiers: {},
        },
        cx,
      );
      view.rerender();

      const moveFn = stage().calls.find((c) => c.method === 'on_window_mouse_move')?.args[0];
      if (typeof moveFn !== 'function') throw new Error('Expected window drag move handler');
      moveFn(
        {
          position: { x: 145, y: 110 },
          local_position: { x: 145, y: 110 },
          pressed_button: 'left',
          modifiers: {},
        },
        cx,
      );
      view.rerender();

      const afterDrag = controller.call((api: ViewportApi) => api.getTransform());
      expect(afterDrag).toEqual({ panX: 45, panY: 30, zoom: 1 });
      expect(reasons).toEqual(['drag']);

      const alphaNode = findNodeById(view.root(), 'vp-drag-item-alpha');
      expect(alphaNode).not.toBeNull();
      if (alphaNode !== null) {
        expect(readLastCallArg(alphaNode, 'left')).toBe(105);
        expect(readLastCallArg(alphaNode, 'top')).toBe(70);
      }

      const upFn = stage().calls.find((c) => c.method === 'on_window_mouse_up')?.args[1];
      if (typeof upFn !== 'function') throw new Error('Expected window drag release handler');
      upFn(
        {
          button: 'left',
          click_count: 1,
          position: { x: 145, y: 110 },
          local_position: { x: 145, y: 110 },
          modifiers: {},
        },
        cx,
      );
      view.rerender();

      const moveAfterRelease = stage().calls.find((c) => c.method === 'on_window_mouse_move')
        ?.args[0];
      if (typeof moveAfterRelease === 'function') {
        moveAfterRelease(
          {
            position: { x: 240, y: 200 },
            local_position: { x: 240, y: 200 },
            pressed_button: 'left',
            modifiers: {},
          },
          cx,
        );
      }
      view.rerender();
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 45, panY: 30, zoom: 1 });
    } finally {
      view.dispose();
    }
  });

  test('zooms toward pointer on wheel while keeping the world point under cursor pinned', () => {
    const controller = createViewportController();
    const initial: ViewportTransform = { panX: 32, panY: -18, zoom: 1 };
    const view = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-wheel',
        items: SAMPLE_ITEMS,
        defaultTransform: initial,
        controller,
      }),
    );

    try {
      const localAnchor = { x: 185, y: 92 };
      const windowPos = { x: 540, y: 560 };
      const worldBefore = screenToWorld(localAnchor, initial);
      const stageNode = findNodeById(view.root(), 'vp-wheel-stage') as unknown as RecordedNode;
      expect(stageNode.scrollWheel).not.toBeNull();

      stageNode.scrollWheel?.(
        {
          delta: { x: 0, y: 120 },
          position: windowPos,
          local_position: localAnchor,
          modifiers: {},
        },
        makeFakeContext(),
      );
      view.rerender();

      const afterZoomIn = controller.call((api) => api.getTransform());
      expect(afterZoomIn).toBeDefined();
      if (afterZoomIn === undefined) return;
      expect(afterZoomIn.zoom).toBeCloseTo(1.25, 6);

      const projectedAfterIn = worldToScreen(worldBefore, afterZoomIn);
      expect(projectedAfterIn.x).toBeCloseTo(localAnchor.x, 6);
      expect(projectedAfterIn.y).toBeCloseTo(localAnchor.y, 6);

      const stageAfterIn = findNodeById(view.root(), 'vp-wheel-stage') as unknown as RecordedNode;
      stageAfterIn.scrollWheel?.(
        {
          delta: { x: 0, y: -120 },
          position: windowPos,
          local_position: localAnchor,
          modifiers: {},
        },
        makeFakeContext(),
      );
      view.rerender();

      const afterZoomOut = controller.call((api) => api.getTransform());
      expect(afterZoomOut).toBeDefined();
      if (afterZoomOut === undefined) return;
      expect(afterZoomOut.zoom).toBeCloseTo(1, 6);
      const projectedAfterOut = worldToScreen(worldBefore, afterZoomOut);
      expect(projectedAfterOut.x).toBeCloseTo(localAnchor.x, 6);
      expect(projectedAfterOut.y).toBeCloseTo(localAnchor.y, 6);
    } finally {
      view.dispose();
    }
  });

  test('handles keyboard pan (with Shift), zoom, reset (0 and Home key), and fit (f and Enter)', () => {
    const controller = createViewportController();
    const view = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-keys',
        ariaLabel: 'Keyboard stage',
        width: 400,
        height: 200,
        items: SAMPLE_ITEMS,
        controller,
      }),
    );

    try {
      const stage = findNodeById(view.root(), 'vp-keys-stage');
      expect(stage).not.toBeNull();
      if (stage !== null) {
        expect(attrOfNode(stage, 'aria-roledescription')).toBe('2D pan and zoom viewport');
      }

      view.focus('vp-keys-stage');

      view.pressKey('ArrowLeft');
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 24, panY: 0, zoom: 1 });

      view.pressKey('ArrowRight', { shift: true });
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: -24, panY: 0, zoom: 1 });

      view.pressKey('ArrowUp');
      expect(controller.call((api) => api.getTransform())).toEqual({
        panX: -24,
        panY: 24,
        zoom: 1,
      });

      view.pressKey('ArrowDown', { shift: true });
      expect(controller.call((api) => api.getTransform())).toEqual({
        panX: -24,
        panY: -24,
        zoom: 1,
      });

      view.pressKey('+');
      expect(controller.call((api) => api.getTransform().zoom)).toBeCloseTo(1.25, 6);

      view.pressKey('=');
      expect(controller.call((api) => api.getTransform().zoom)).toBeCloseTo(1.5625, 6);

      view.pressKey('-');
      expect(controller.call((api) => api.getTransform().zoom)).toBeCloseTo(1.25, 6);

      view.pressKey('0');
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 0, panY: 0, zoom: 1 });

      view.pressKey('f');
      const fitted = controller.call((api) => api.getTransform());
      expect(fitted).toBeDefined();
      expect(fitted?.panX).not.toBe(0);

      view.pressKey('Home');
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 0, panY: 0, zoom: 1 });

      view.pressKey('Enter');
      expect(controller.call((api) => api.getTransform())).toEqual(fitted);
    } finally {
      view.dispose();
    }
  });

  test('toolbar buttons update transform and HUD readout, and items support selection and contentZone', () => {
    const selectedEvents: Array<{ id: string | null; reason: ViewportSelectionChangeReason }> = [];
    const controller = createViewportController();
    const customItems: readonly ViewportItem[] = [
      {
        id: 'custom',
        label: 'Custom Card',
        x: 50,
        y: 40,
        contentZone: div().id('custom-zone-body').child('Custom telemetry card'),
      },
      ...SAMPLE_ITEMS,
    ];
    const view = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-tb',
        items: customItems,
        contentBounds: { x: 0, y: 0, width: 400, height: 200 },
        controller,
        onSelectedItemChange: (id, details) => {
          selectedEvents.push({ id, reason: details.reason });
        },
      }),
    );

    try {
      const hudText = () => {
        const hud = findNodeById(view.root(), 'vp-tb-hud');
        return hud !== null ? collectNodeText(hud).join(' ') : '';
      };

      expect(hudText()).toBe('pan (0, 0) · 100%');
      expect(findNodeById(view.root(), 'custom-zone-body')).not.toBeNull();

      view.click('vp-tb-zoom-in');
      expect(hudText()).toContain('125%');

      view.click('vp-tb-zoom-out');
      expect(hudText()).toBe('pan (0, 0) · 100%');

      view.click('vp-tb-fit');
      expect(controller.call((api) => api.getTransform().zoom)).toBeCloseTo(0.96, 2);

      view.click('vp-tb-reset');
      expect(hudText()).toBe('pan (0, 0) · 100%');

      view.click('vp-tb-item-beta');
      expect(controller.call((api) => api.getSelectedItemId())).toBe('beta');
      expect(selectedEvents).toEqual([{ id: 'beta', reason: 'item-press' }]);
      const betaEl = findNodeById(view.root(), 'vp-tb-item-beta');
      expect(betaEl !== null ? attrOfNode(betaEl, 'aria-pressed') : null).toBe('true');
    } finally {
      view.dispose();
    }
  });

  test('supports cancelable onTransformChange, disabled guards, and primitive creation', () => {
    const primOpts: ViewportOptions = {
      id: 'vp-prim',
      items: SAMPLE_ITEMS,
    };
    const instance: ViewportPrimitiveInstance = viewportPrimitive.create(primOpts);
    expect(instance.api.getTransform()).toEqual({ panX: 0, panY: 0, zoom: 1 });
    expect(viewportPrimitive.definitionName).toBe('viewport');

    let cancelCalls = 0;
    const cancelController = createViewportController();
    const cancelView = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-cancel',
        items: SAMPLE_ITEMS,
        controller: cancelController,
        onTransformChange: (_next, details) => {
          cancelCalls += 1;
          details.cancel();
        },
      }),
    );

    try {
      cancelView.focus('vp-cancel-stage');
      cancelView.pressKey('ArrowRight');
      cancelView.click('vp-cancel-zoom-in');
      expect(cancelCalls).toBe(2);
      expect(cancelController.call((api) => api.getTransform())).toEqual({
        panX: 0,
        panY: 0,
        zoom: 1,
      });
    } finally {
      cancelView.dispose();
    }

    const disabledController = createViewportController();
    const disabledView = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-disabled',
        items: SAMPLE_ITEMS,
        disabled: true,
        controller: disabledController,
      }),
    );
    try {
      disabledView.focus('vp-disabled-stage');
      disabledView.pressKey('ArrowRight');
      disabledView.click('vp-disabled-item-alpha');
      expect(disabledController.call((api) => api.getTransform())).toEqual({
        panX: 0,
        panY: 0,
        zoom: 1,
      });
      expect(disabledController.call((api) => api.getSelectedItemId())).toBeNull();
    } finally {
      disabledView.dispose();
    }
  });

  test('renders all catalogue scenes in regular and compact densities with zero duplicate IDs', () => {
    expect(VIEWPORT_CATALOGUE_ENTRY.id).toBe('viewport');
    expect(VIEWPORT_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(VIEWPORT_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of VIEWPORT_CATALOGUE_ENTRY.scenes) {
      for (const density of ['regular', 'compact'] as const) {
        const view = mountKit((ctx) => scene.render({ ...ctx, density }));
        try {
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });

  test('realistic 30-beacon dataset stays within tight element and skin part budgets', () => {
    const view = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-30-beacons',
        ariaLabel: '30-beacon spatial map',
        width: 640,
        height: 360,
        items: THIRTY_BEACONS,
        defaultSelectedItemId: 'beacon-5',
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);
      const viewportParts = skinParts.filter((node) => getPartMeta(node)?.component === 'viewport');

      // 30 beacons (15 with badge -> 3 nodes each, 15 without badge -> 1 node each = 60)
      // plus 15 chrome nodes (root, toolbar, action row, 4 buttons x 2, hud, stage, 2 axes).
      expect(allNodes.length).toBe(75);
      // 34 viewport parts (root, toolbar, hud, stage, 30 items) + 8 button parts (4 x root + label).
      expect(skinParts.length).toBe(42);
      expect(viewportParts.length).toBe(34);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled transform, controlled selection, and standalone HUD without toolbar', () => {
    let controlledTransform: ViewportTransform = { panX: 10, panY: 20, zoom: 1 };
    let controlledSelected: string | null = 'alpha';
    const view = mountKit((ctx) =>
      renderViewport(ctx, {
        id: 'vp-ctrl',
        items: SAMPLE_ITEMS,
        transform: controlledTransform,
        selectedItemId: controlledSelected,
        showToolbar: false,
        showHud: true,
        showOriginCrosshair: false,
        onTransformChange: (next) => {
          controlledTransform = next;
        },
        onSelectedItemChange: (nextId) => {
          controlledSelected = nextId;
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'vp-ctrl-toolbar')).toBeNull();
      expect(findNodeById(view.root(), 'vp-ctrl-hud')).not.toBeNull();
      expect(findNodeById(view.root(), 'vp-ctrl-axis-x')).toBeNull();

      view.focus('vp-ctrl-stage');
      view.pressKey('ArrowLeft');
      expect(controlledTransform).toEqual({ panX: 34, panY: 20, zoom: 1 });
      view.rerender();
      const hud = findNodeById(view.root(), 'vp-ctrl-hud');
      expect(hud !== null ? collectNodeText(hud).join(' ') : '').toBe('pan (34, 20) · 100%');

      view.click('vp-ctrl-item-gamma');
      expect(controlledSelected).toBe('gamma');
      view.rerender();
      const gamma = findNodeById(view.root(), 'vp-ctrl-item-gamma');
      expect(gamma !== null ? attrOfNode(gamma, 'aria-pressed') : null).toBe('true');
    } finally {
      view.dispose();
    }
  });
});
