import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { INSPECTOR_W } from '../../../../../src/mods/simian-space/model/geometry.ts';
import { createNode, installKitStandin, type RecordedNode } from '../../kit-standin.ts';

interface FakeContext {
  stop_propagation: () => void;
}

type MockElement = RecordedNode;

await installKitStandin();

interface LayoutModule {
  RAIL_W: number;
  RAIL_NARROW_W: number;
  computeCanvasBudget: (
    viewportWidth: number,
    viewportHeight: number,
    inspectorOpen: boolean,
    panelInspectorWidth: number,
    universe?: boolean,
  ) => {
    narrowWindow: boolean;
    headerRoom: string;
    railWidth: number;
    inspectorWidth: number;
    canvasWidth: number;
    canvasHeight: number;
  };
  workspaceLayout: (zones: {
    t: Record<string, string>;
    narrowWindow: boolean;
    inspectorWidth: number;
    skyZone: MockElement;
    topBarZone: MockElement;
    railZone: MockElement;
    canvasZone: MockElement;
    inspectorZone: MockElement | null;
    bottomBarZone: MockElement;
    onInspectorMouseDown?: (event: unknown, cx: FakeContext) => void;
  }) => MockElement;
}

const layoutModulePath = join(
  import.meta.dir,
  '../../../../../src/mods/simian-space/views/shell/layout.ts',
);
const { computeCanvasBudget, RAIL_NARROW_W, RAIL_W, workspaceLayout } = (await import(
  layoutModulePath
)) as LayoutModule;

function findById(root: MockElement, id: string): MockElement | null {
  if (root.idName === id) return root;
  for (const child of root.childNodes) {
    const found = findById(child, id);
    if (found !== null) return found;
  }
  return null;
}

const FAKE_TOKENS: Record<string, string> = {
  canvasBg: '#000000',
  text: '#e0e0e0',
  borderStrong: '#111111',
  skyVignette: '#00000080',
  panelDenseBg: '#0a0f1d',
};

function makeZone(id: string): MockElement {
  const el = createNode('div');
  el.idName = id;
  return el;
}

describe('ui/layout narrow inspector overlay occlusion', () => {
  test('narrow inspector wraps inspectorZone in an absolute pointer-blocking overlay and notifies onInspectorMouseDown before stopping propagation', () => {
    const inspector = makeZone('test-inspector');
    const order: string[] = [];
    const root = workspaceLayout({
      t: FAKE_TOKENS,
      narrowWindow: true,
      inspectorWidth: INSPECTOR_W,
      skyZone: makeZone('sky'),
      topBarZone: makeZone('top'),
      railZone: makeZone('rail'),
      canvasZone: makeZone('canvas'),
      inspectorZone: inspector,
      bottomBarZone: makeZone('bottom'),
      onInspectorMouseDown: () => {
        order.push('capture');
      },
    });

    // Text without a color of its own must not take Herdr's, which is dark in a light theme.
    expect(root.calls.find((c) => c.method === 'text_color')?.args).toEqual(['#e0e0e0']);

    const overlay = findById(root, 'narrow-inspector-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.isAbsolute).toBe(true);
    expect(overlay?.calls.some((c) => c.method === 'max_w_full')).toBe(true);
    expect(overlay?.childNodes.map((c) => c.idName)).toEqual(['test-inspector']);

    let stopped = 0;
    const fakeCx: FakeContext = {
      stop_propagation: () => {
        order.push('stop');
        stopped += 1;
      },
    };

    for (const btn of ['left', 'right', 'middle']) {
      const down = overlay?.mouseDown.get(btn);
      const up = overlay?.mouseUp.get(btn);
      expect(down).toBeDefined();
      expect(up).toBeDefined();
      down?.({}, fakeCx);
      up?.({}, fakeCx);
    }

    expect(order.slice(0, 2)).toEqual(['capture', 'stop']);

    expect(overlay?.click).not.toBeNull();
    overlay?.click?.({}, fakeCx);

    expect(overlay?.scrollWheel).not.toBeNull();
    overlay?.scrollWheel?.({}, fakeCx);

    expect(stopped).toBe(8);
  });

  test('wide layout mounts inspectorZone directly without the narrow overlay wrapper', () => {
    const root = workspaceLayout({
      t: FAKE_TOKENS,
      narrowWindow: false,
      inspectorWidth: INSPECTOR_W,
      skyZone: makeZone('sky'),
      topBarZone: makeZone('top'),
      railZone: makeZone('rail'),
      canvasZone: makeZone('canvas'),
      inspectorZone: makeZone('test-inspector'),
      bottomBarZone: makeZone('bottom'),
    });

    expect(findById(root, 'narrow-inspector-overlay')).toBeNull();
    expect(findById(root, 'test-inspector')).not.toBeNull();
  });

  test('closed inspector mounts neither overlay nor inspector zone', () => {
    const root = workspaceLayout({
      t: FAKE_TOKENS,
      narrowWindow: true,
      inspectorWidth: INSPECTOR_W,
      skyZone: makeZone('sky'),
      topBarZone: makeZone('top'),
      railZone: makeZone('rail'),
      canvasZone: makeZone('canvas'),
      inspectorZone: null,
      bottomBarZone: makeZone('bottom'),
    });

    expect(findById(root, 'narrow-inspector-overlay')).toBeNull();
  });
});

describe('ui/layout budget and sky cover', () => {
  test('only Universe below 900 uses a single icon column', () => {
    for (const open of [true, false]) {
      expect(computeCanvasBudget(700, 820, open, INSPECTOR_W, true)).toMatchObject({
        railWidth: 52,
        canvasWidth: 648,
      });
      expect(computeCanvasBudget(899, 820, open, INSPECTOR_W, true).railWidth).toBe(52);
      expect(computeCanvasBudget(900, 820, open, INSPECTOR_W, true).railWidth).toBe(RAIL_NARROW_W);
      expect(computeCanvasBudget(700, 820, open, INSPECTOR_W, false).railWidth).toBe(RAIL_NARROW_W);
    }
  });
  test('the rail folds to its marks on every page where the full one leaves less than 320 px', () => {
    const budget = (width: number) => computeCanvasBudget(width, 800, false, INSPECTOR_W, false);
    expect(budget(516)).toMatchObject({ railWidth: RAIL_NARROW_W, canvasWidth: 320 });
    expect(budget(515)).toMatchObject({ railWidth: 52, canvasWidth: 463 });
    // The width a page is told is the width it gets.
    expect(budget(360)).toMatchObject({ railWidth: 52, canvasWidth: 308 });
  });
  test('the header loses names first in a short window, then every spare place', () => {
    const room = (width: number) => computeCanvasBudget(width, 800, false, INSPECTOR_W).headerRoom;
    expect([338, 559, 560, 699, 700, 1199, 1200].map(room)).toEqual([
      'tight',
      'tight',
      'short',
      'short',
      'middle',
      'middle',
      'wide',
    ]);
  });

  test('computeCanvasBudget reserves inspector width only in wide mode', () => {
    const wide = computeCanvasBudget(1600, 960, true, INSPECTOR_W);
    expect(wide.narrowWindow).toBe(false);
    expect(wide.railWidth).toBe(RAIL_W);
    expect(wide.inspectorWidth).toBe(INSPECTOR_W);
    expect(wide.canvasWidth).toBe(1600 - RAIL_W - INSPECTOR_W);

    const narrow = computeCanvasBudget(870, 535, true, INSPECTOR_W);
    expect(narrow.narrowWindow).toBe(true);
    expect(narrow.railWidth).toBe(RAIL_NARROW_W);
    expect(narrow.inspectorWidth).toBe(0);
    expect(narrow.canvasWidth).toBe(870 - RAIL_NARROW_W);
    // A window of 360 px: what is drawn is no wider than the room it has.
    expect(computeCanvasBudget(337, 700, false, INSPECTOR_W, true).canvasWidth).toBeLessThan(300);
  });
});
