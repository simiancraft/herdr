import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { INSPECTOR_W } from '../../../../../src/mods/simian-space/model/geometry.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  createNode,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../kit-standin.ts';

interface FakeContext {
  stop_propagation: () => void;
}

type MockElement = RecordedNode;

await installKitStandin();

type Budget = ReturnType<LayoutModule['computeCanvasBudget']>;

interface LayoutModule {
  MAP_RAIL_W: number;
  RAIL_W: number;
  RAIL_NARROW_W: number;
  computeCanvasBudget: (
    viewportWidth: number,
    viewportHeight: number,
    inspectorOpen: boolean,
    panelInspectorWidth: number,
  ) => {
    narrowWindow: boolean;
    headerRoom: string;
    railWidth: number;
    inspectorWidth: number;
    canvasWidth: number;
    canvasHeight: number;
  };
  smallMapRoom: (budget: Budget) => {
    isFolded: boolean;
    size: { width: number; height: number };
    reach: number;
  };
  workspaceLayout: (zones: {
    t: Record<string, string>;
    narrowWindow: boolean;
    inspectorWidth: number;
    skyZone: MockElement;
    topBarZone: MockElement;
    railZone: MockElement;
    widthUnderRail?: number;
    canvasZone: MockElement;
    focusHintZone?: MockElement;
    focusHintLeft?: number;
    inspectorZone: MockElement | null;
    bottomBarZone: MockElement;
    onInspectorMouseDown?: (event: unknown, cx: FakeContext) => void;
  }) => MockElement;
}

const layoutModulePath = join(
  import.meta.dir,
  '../../../../../src/mods/simian-space/views/shell/layout.ts',
);
const { computeCanvasBudget, MAP_RAIL_W, RAIL_NARROW_W, RAIL_W, smallMapRoom, workspaceLayout } =
  (await import(layoutModulePath)) as LayoutModule;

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

  test('a narrow column goes down to the lower edge, and the line of hints lies over its end beside the rail', () => {
    const draw = (inspectorZone: RecordedNode | null) => {
      const root = workspaceLayout({
        t: FAKE_TOKENS,
        narrowWindow: true,
        inspectorWidth: INSPECTOR_W,
        skyZone: makeZone('sky'),
        topBarZone: makeZone('top'),
        railZone: makeZone('rail'),
        widthUnderRail: 56,
        canvasZone: makeZone('canvas'),
        inspectorZone,
        focusHintZone: makeZone('hint'),
        focusHintLeft: 56,
        bottomBarZone: makeZone('bottom'),
      });
      const order = findNodes(root, (node) => node.idName !== null).map(({ idName }) => idName);
      const place = findNodes(root, (node) => node.childNodes.some((c) => c.idName === 'hint'));
      expect(place).toHaveLength(1);
      const column = findNodes(root, ({ childNodes }) =>
        childNodes.some(({ childNodes: inner }) => inner.some((c) => c.idName === 'canvas')),
      )[0];
      return {
        overlay: findById(root, 'narrow-inspector-overlay'),
        order,
        place: place[0],
        below: column?.childNodes[1],
      };
    };
    const open = draw(makeZone('test-inspector'));
    if (!(open.overlay && open.place)) throw new Error('Missing column or line');
    // Nothing of the small map in the rail looks out below the column.
    expect(lastCallArg(open.overlay, 'bottom')).toBe(0);
    expect(lastCallArg(open.overlay, 'pb')).toBe(30);
    expect(open.order.indexOf('hint')).toBeGreaterThan(open.order.indexOf('test-inspector'));
    expect(open.place.isAbsolute).toBe(true);
    expect(lastCallArg(open.place, 'left')).toBe(56);
    // The map keeps its height while the column opens and closes.
    expect(lastCallArg(open.below as RecordedNode, 'h')).toBe(30);
    const closed = draw(null);
    expect(closed.below?.idName).toBe('hint');
    expect(closed.place?.isAbsolute).toBe(false);
  });

  test('the page stands in a column with and without the line of hints, or its lists get no height', () => {
    for (const hasLine of [false, true]) {
      for (const inspectorZone of [null, makeZone('test-inspector')]) {
        const root = workspaceLayout({
          t: FAKE_TOKENS,
          narrowWindow: true,
          inspectorWidth: INSPECTOR_W,
          skyZone: makeZone('sky'),
          topBarZone: makeZone('top'),
          railZone: makeZone('rail'),
          canvasZone: makeZone('canvas'),
          inspectorZone,
          ...(hasLine ? { focusHintZone: makeZone('hint') } : {}),
          bottomBarZone: makeZone('bottom'),
        });
        const boxes = findNodes(root, (node) => node.childNodes.some((c) => c.idName === 'canvas'));
        expect(boxes.map(({ kind }) => kind)).toEqual(['v_flex']);
        expect(boxes[0]?.calls.map(({ method }) => method)).toContain('flex_1');
      }
    }
  });
});

describe('ui/layout budget and sky cover', () => {
  test('below 900 px the rail folds to its marks, and the page gets the width', () => {
    for (const open of [true, false]) {
      const budget = (width: number) => computeCanvasBudget(width, 820, open, INSPECTOR_W);
      expect(budget(700)).toMatchObject({ railWidth: MAP_RAIL_W, canvasWidth: 648 });
      expect(budget(899)).toMatchObject({ railWidth: MAP_RAIL_W, canvasWidth: 847 });
      expect(budget(900)).toMatchObject({ railWidth: RAIL_NARROW_W, canvasWidth: 704 });
      // The width a page is told is the width it gets.
      expect(budget(360)).toMatchObject({ railWidth: MAP_RAIL_W, canvasWidth: 308 });
    }
  });
  test('the small map keeps its place and size on every page, and is part of every rail', () => {
    const room = (width: number, height: number) =>
      smallMapRoom(computeCanvasBudget(width, height, false, INSPECTOR_W));
    expect(room(1440, 900)).toEqual({
      isFolded: false,
      size: { width: 206, height: 104 },
      reach: 148,
    });
    expect(room(1024, 640).size).toEqual({ width: 206, height: 74 });
    expect(room(940, 535).size).toEqual({ width: 174, height: 62 });
    // The picture follows the height of the window, and never gets too low to read.
    const heights = [360, 535, 640, 900, 1400].map((height) => room(1440, height).size.height);
    expect(heights).toEqual([56, 62, 74, 104, 104]);
    expect(room(360, 800)).toEqual({ isFolded: true, size: { width: 42, height: 42 }, reach: 48 });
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

    const narrow = computeCanvasBudget(940, 535, true, INSPECTOR_W);
    expect(narrow.narrowWindow).toBe(true);
    expect(narrow.railWidth).toBe(RAIL_NARROW_W);
    expect(narrow.inspectorWidth).toBe(0);
    expect(narrow.canvasWidth).toBe(940 - RAIL_NARROW_W);
    // A window of 360 px: what is drawn is no wider than the room it has.
    expect(computeCanvasBudget(337, 700, false, INSPECTOR_W).canvasWidth).toBeLessThan(300);
  });
});
