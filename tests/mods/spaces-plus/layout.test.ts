import { describe, expect, mock, test } from 'bun:test';
import { join } from 'node:path';

interface FakeContext {
  stop_propagation: () => void;
}

type RecordedHandler = (event: unknown, cx: FakeContext) => void;

interface MockElement {
  kind: string;
  idName: string | null;
  isAbsolute: boolean;
  mouseDown: Map<string, RecordedHandler>;
  mouseUp: Map<string, RecordedHandler>;
  click: RecordedHandler | null;
  scrollWheel: RecordedHandler | null;
  children: MockElement[];
}

function makeMockElement(kind: string): MockElement & Record<string, unknown> {
  const node: MockElement = {
    kind,
    idName: null,
    isAbsolute: false,
    mouseDown: new Map(),
    mouseUp: new Map(),
    click: null,
    scrollWheel: null,
    children: [],
  };

  const proxy: Record<string, unknown> = new Proxy(node as unknown as Record<string, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (prop === 'id') {
        return (name: string) => {
          node.idName = name;
          return proxy;
        };
      }
      if (prop === 'absolute') {
        return () => {
          node.isAbsolute = true;
          return proxy;
        };
      }
      if (prop === 'on_mouse_down') {
        return (button: string, handler: RecordedHandler) => {
          node.mouseDown.set(button, handler);
          return proxy;
        };
      }
      if (prop === 'on_mouse_up') {
        return (button: string, handler: RecordedHandler) => {
          node.mouseUp.set(button, handler);
          return proxy;
        };
      }
      if (prop === 'on_click') {
        return (handler: RecordedHandler) => {
          node.click = handler;
          return proxy;
        };
      }
      if (prop === 'on_scroll_wheel') {
        return (handler: RecordedHandler) => {
          node.scrollWheel = handler;
          return proxy;
        };
      }
      if (prop === 'child') {
        return (child: unknown) => {
          if (child && typeof child === 'object') {
            node.children.push(child as MockElement);
          }
          return proxy;
        };
      }
      if (prop === 'when') {
        return (cond: unknown, branch: (el: unknown) => unknown) => (cond ? branch(proxy) : proxy);
      }
      return () => proxy;
    },
  });

  return proxy as MockElement & Record<string, unknown>;
}

mock.module('gpui-kit', () => ({
  div: () => makeMockElement('div'),
}));

mock.module('gpui-base', () => ({
  h_flex: () => makeMockElement('h_flex'),
  v_flex: () => makeMockElement('v_flex'),
}));

interface LayoutModule {
  RAIL_W: number;
  RAIL_NARROW_W: number;
  INSPECTOR_W: number;
  computeCanvasBudget: (
    viewportWidth: number,
    viewportHeight: number,
    inspectorOpen: boolean,
  ) => {
    narrowWindow: boolean;
    railWidth: number;
    inspectorWidth: number;
    canvasWidth: number;
    canvasHeight: number;
  };
  computeSkyCover: (
    viewportWidth: number,
    viewportHeight: number,
  ) => { left: number; top: number; width: number; height: number };
  workspaceLayout: (zones: {
    t: Record<string, string>;
    narrowWindow: boolean;
    skyZone: MockElement;
    topBarZone: MockElement;
    railZone: MockElement;
    canvasZone: MockElement;
    inspectorZone: MockElement | null;
    bottomBarZone: MockElement;
    onInspectorMouseDown?: (event: unknown, cx: FakeContext) => void;
  }) => MockElement;
}

const layoutModulePath = join(import.meta.dir, '../../../src/mods/spaces-plus/ui/layout.ts');
const {
  computeCanvasBudget,
  computeSkyCover,
  INSPECTOR_W,
  RAIL_NARROW_W,
  RAIL_W,
  workspaceLayout,
} = (await import(layoutModulePath)) as LayoutModule;

function findById(root: MockElement, id: string): MockElement | null {
  if (root.idName === id) return root;
  for (const child of root.children) {
    const found = findById(child, id);
    if (found !== null) return found;
  }
  return null;
}

const FAKE_TOKENS: Record<string, string> = {
  canvasBg: '#000000',
  borderStrong: '#111111',
  skyVignette: '#00000080',
  panelDenseBg: '#0a0f1d',
};

function makeZone(id: string): MockElement {
  const el = makeMockElement('div');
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

    const overlay = findById(root, 'narrow-inspector-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.isAbsolute).toBe(true);
    expect(overlay?.children.map((c) => c.idName)).toEqual(['test-inspector']);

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
  test('computeCanvasBudget reserves inspector width only in wide mode', () => {
    const wide = computeCanvasBudget(1600, 960, true);
    expect(wide.narrowWindow).toBe(false);
    expect(wide.railWidth).toBe(RAIL_W);
    expect(wide.inspectorWidth).toBe(INSPECTOR_W);
    expect(wide.canvasWidth).toBe(1600 - RAIL_W - INSPECTOR_W);

    const narrow = computeCanvasBudget(870, 535, true);
    expect(narrow.narrowWindow).toBe(true);
    expect(narrow.railWidth).toBe(RAIL_NARROW_W);
    expect(narrow.inspectorWidth).toBe(0);
    expect(narrow.canvasWidth).toBe(870 - RAIL_NARROW_W);
  });

  test('computeSkyCover covers viewport without letterboxing', () => {
    const cover = computeSkyCover(870, 535);
    expect(cover.width).toBeGreaterThanOrEqual(870);
    expect(cover.height).toBeGreaterThanOrEqual(535);
    expect(cover.left).toBeLessThanOrEqual(0);
    expect(cover.top).toBeLessThanOrEqual(0);
  });
});
