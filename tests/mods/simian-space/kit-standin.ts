/**
 * Generic recording stand-in for `gpui-kit`, `gpui-base`, and `herdr` under `bun test`.
 *
 * Any builder call chains and is recorded on the node; ids, text children, tooltips,
 * conditional branches (`when` / `when_some`), virtual-list row callbacks, and event
 * handlers are captured into a plain JS tree.
 *
 * What this stand-in CANNOT see:
 * - layout geometry, flex/wrap/overflow, truncation, clipping, or z-order
 * - font metrics, rasterization, pixel colors, or visual contrast
 * - real GPUI focus/scroll/animation scheduling or Herdr host IPC semantics
 *
 * Production views stay typed against the real `types/*.d.ts` declarations (`tsc -p src`).
 */

import { mock } from 'bun:test';
import { join } from 'node:path';
import { clearClickGesture } from '../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts';

type Handler = (...args: unknown[]) => unknown;

interface PaintedPath {
  dashed: number[];
  contours?: number;
  lines?: readonly (readonly (readonly [number, number])[])[];
}

export interface RecordedNode {
  kind: string;
  srcPath: string | null;
  paintPathArg: PaintedPath | null;
  paintColor: unknown;
  idName: string | null;
  keyContext: string | null;
  itemKeys: string[];
  isAbsolute: boolean;
  texts: string[];
  tooltipText: string | null;
  childNodes: RecordedNode[];
  calls: Array<{ method: string; args: unknown[] }>;
  onClick: Handler | null;
  click: Handler | null;
  onItemClick: Handler | null;
  onSizeChange: Handler | null;
  onKeyDown: Handler | null;
  onKeyUp: Handler | null;
  onActions: Map<string, Handler>;
  mouseDown: Map<string, Handler>;
  mouseUp: Map<string, Handler>;
  scrollWheel: Handler | null;
}

const parentedPassByNode = new WeakMap<object, number>();
let currentHostRenderPassId = 0;

function isParentedInCurrentHostPass(obj: object): boolean {
  return hostRenderDepth > 0 && parentedPassByNode.get(obj) === currentHostRenderPassId;
}

function appendChild(node: RecordedNode, value: unknown): void {
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value);
    if (text.length > 0) node.texts.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) appendChild(node, item);
    return;
  }
  if (typeof value === 'object') {
    const childObj = value as RecordedNode;
    if (hostRenderDepth > 0 && typeof childObj.kind === 'string') {
      if (isParentedInCurrentHostPass(childObj)) {
        throw new Error(
          `element '${childObj.kind}' was already added to a parent; elements are single-use values`,
        );
      }
      parentedPassByNode.set(childObj, currentHostRenderPassId);
    }
    node.childNodes.push(childObj);
  }
}

export interface VirtualListViewport {
  height: number;
  overscan?: number;
}

export interface RenderMeasurement<T> {
  result: T;
  elements: number;
  hostCalls: number;
}

const renderCounters = {
  elements: 0,
  hostCalls: 0,
};

let virtualListViewport: VirtualListViewport | null = null;

/** As in Herdr, every method of a path builder holds the builder that holds it. */
const builderOfPath = new WeakMap<object, object>();

/** Whether something still holds itself through its own functions, and so waits for a clean-up. */
export function holdsItself(builder: object): boolean {
  return Object.values(builder).some((value) => typeof value === 'function');
}

function makeStandinWindow(): {
  paint_path: (...args: unknown[]) => RecordedNode;
  focus_next: () => void;
  focus_prev: () => void;
} {
  return {
    paint_path: (...args: unknown[]) => {
      renderCounters.hostCalls += 1;
      const builder = builderOfPath.get(Object(args[0]));
      if (builder && holdsItself(builder))
        throw new Error('the builder of this path still holds itself; draw it with PathTrace');
      const node = createNode('paint_path');
      node.paintPathArg = (args[0] as PaintedPath | undefined) ?? null;
      node.paintColor = args[1] ?? null;
      return node;
    },
    focus_next: () => {
      windowMock.focusNextCalls += 1;
    },
    focus_prev: () => {
      windowMock.focusPrevCalls += 1;
    },
  };
}

export function measureRender<T>(
  fn: () => T,
  options?: { virtualViewport?: VirtualListViewport | null },
): RenderMeasurement<T> {
  const g = globalThis as Record<string, unknown>;
  const hadWindow = 'window' in g;
  const prevWindow = g.window;
  const prevHerdrMock = { ...herdrMock };
  const prevScrollMock = {
    offsetY: scrollMock.offsetY,
    contentHeight: scrollMock.contentHeight,
    viewportHeight: scrollMock.viewportHeight,
    inspectorScrollToCalls: [...scrollMock.inspectorScrollToCalls],
    laneScrollToCalls: [...scrollMock.laneScrollToCalls],
  };
  const prevFocusMock = { ...focusMock };
  const prevCreatedInputs = [...inputMock.created];
  const prevViewport = virtualListViewport;
  if (options && 'virtualViewport' in options) {
    virtualListViewport = options.virtualViewport ?? null;
  }
  resetHerdrMock();
  g.window = makeStandinWindow();
  renderCounters.elements = 0;
  renderCounters.hostCalls = 0;
  try {
    const result = fn();
    return {
      result,
      elements: renderCounters.elements,
      hostCalls: renderCounters.hostCalls,
    };
  } finally {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
    Object.assign(herdrMock, prevHerdrMock);
    scrollMock.offsetY = prevScrollMock.offsetY;
    scrollMock.contentHeight = prevScrollMock.contentHeight;
    scrollMock.viewportHeight = prevScrollMock.viewportHeight;
    scrollMock.inspectorScrollToCalls.splice(
      0,
      scrollMock.inspectorScrollToCalls.length,
      ...prevScrollMock.inspectorScrollToCalls,
    );
    scrollMock.laneScrollToCalls.splice(
      0,
      scrollMock.laneScrollToCalls.length,
      ...prevScrollMock.laneScrollToCalls,
    );
    Object.assign(focusMock, prevFocusMock);
    inputMock.created.splice(0, inputMock.created.length, ...prevCreatedInputs);
    virtualListViewport = prevViewport;
  }
}

export function createNode(
  kind: string,
  srcPath: string | null = null,
): RecordedNode & Record<string, unknown> {
  renderCounters.elements += 1;
  const node: RecordedNode = {
    kind,
    srcPath,
    paintPathArg: null,
    paintColor: null,
    idName: null,
    keyContext: null,
    itemKeys: [],
    isAbsolute: false,
    texts: [],
    tooltipText: null,
    childNodes: [],
    calls: [],
    onClick: null,
    click: null,
    onItemClick: null,
    onSizeChange: null,
    onKeyDown: null,
    onKeyUp: null,
    onActions: new Map(),
    mouseDown: new Map(),
    mouseUp: new Map(),
    scrollWheel: null,
  };
  const put = <K extends keyof RecordedNode>(
    key: K,
    coerce: (v: unknown) => RecordedNode[K],
  ): Handler => {
    return (v) => {
      node[key] = coerce(v);
      return proxy;
    };
  };
  const chain = (fn: Handler): Handler => {
    return (...args) => {
      fn(...args);
      return proxy;
    };
  };
  const handlers: Record<string, Handler> = {
    id: put('idName', String),
    key_context: put('keyContext', String),
    absolute: put('isAbsolute', () => true),
    tooltip: put('tooltipText', (v) => (typeof v === 'string' ? v : String(v))),
    child: chain((v) => appendChild(node, v)),
    children: chain((v) => appendChild(node, v)),
    content: chain((v) => {
      node.calls.push({ method: 'content', args: [v] });
      appendChild(node, v);
    }),
    when: (cond, fn) => (cond ? (fn as Handler)(proxy) : proxy),
    when_some: (v, fn) => (v !== null && v !== undefined ? (fn as Handler)(proxy, v) : proxy),
    on_click: chain((fn) => {
      node.onClick = fn as Handler;
      node.click = fn as Handler;
    }),
    on_item_click: put('onItemClick', (fn) => fn as Handler),
    on_size_change: put('onSizeChange', (fn) => fn as Handler),
    on_key_down: put('onKeyDown', (fn) => fn as Handler),
    on_key_up: put('onKeyUp', (fn) => fn as Handler),
    on_action: chain((action, fn) => node.onActions.set(String(action), fn as Handler)),
    on_mouse_down: chain((btn, fn) => node.mouseDown.set(String(btn), fn as Handler)),
    on_mouse_up: chain((btn, fn) => node.mouseUp.set(String(btn), fn as Handler)),
    on_scroll_wheel: put('scrollWheel', (fn) => fn as Handler),
  };
  const proxy: Record<string, unknown> = new Proxy(node as unknown as Record<string, unknown>, {
    get(target, prop) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop);
      if (prop === 'then') return undefined;
      if (prop in handlers) {
        const fn = handlers[prop];
        return (...args: unknown[]) => {
          if (isParentedInCurrentHostPass(proxy)) {
            throw new Error(
              `element '${node.kind}' was already added to a parent; elements are single-use values`,
            );
          }
          renderCounters.hostCalls += 1;
          return fn?.(...args);
        };
      }
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        if (isParentedInCurrentHostPass(proxy)) {
          throw new Error(
            `element '${node.kind}' was already added to a parent; elements are single-use values`,
          );
        }
        renderCounters.hostCalls += 1;
        node.calls.push({ method: prop, args });
        return proxy;
      };
    },
  });
  return proxy as RecordedNode & Record<string, unknown>;
}

const defaultHerdrMock = () => ({
  agents: (): readonly unknown[] => [],
  appHome: (): string => '/home/me/.config/herdr-app',
  checking: (): boolean => false,
  closeOverlay: (_id: string): unknown => null,
  exec: async (..._args: unknown[]) => ({ code: 1, stdout: '', stderr: 'unexpected default exec' }),
  hc: async (_args: readonly string[]) => ({
    code: 1,
    stdout: '',
    stderr: 'unexpected default hc',
  }),
  machines: (): readonly unknown[] => [],
  openOverlay: (_spec: unknown): string => 'overlay-id',
  settings: (): unknown => ({}),
  shared: (_key: string): unknown => undefined,
  setShared: (_key: string, _value: unknown): null => null,
  panes: (): readonly unknown[] => [],
  pickFiles: (_options?: { prompt?: string; multiple?: boolean }): Promise<string[] | null> =>
    Promise.resolve(null),
  pickFolder: (_options?: { prompt?: string }): Promise<string | null> => Promise.resolve(null),
  props: (): Record<string, unknown> => ({}),
  readTextFile: async (_path: string): Promise<string | null> => null,
  run: (_cmd: string, _args?: unknown): unknown => null,
  spaces: (): readonly unknown[] => [],
  terminals: (): readonly unknown[] => [],
  theme: (): Record<string, string> => ({}),
  window: (): { visible: boolean } | null => ({ visible: true }),
  writeTextFile: async (_p: string, _t: string, _e: string | null): Promise<null> => null,
});

export type HerdrMockState = ReturnType<typeof defaultHerdrMock>;
export const herdrMock: HerdrMockState = defaultHerdrMock();
export const scrollMock = {
  offsetY: 0,
  contentHeight: 0,
  viewportHeight: 0,
  inspectorScrollToCalls: [] as number[],
  laneScrollToCalls: [] as Array<{ index: number; strategy: unknown }>,
};
export const focusMock = {
  focused: true,
  activeHandle: null as object | null,
  focusCalls: 0,
  blurCalls: 0,
  releaseCalls: 0,
};
export const windowMock = {
  focusNextCalls: 0,
  focusPrevCalls: 0,
  boundKeys: [] as Array<{ keystroke: string; action: string; context?: string }>,
};
interface FakeInlineToken {
  id: string;
  text: string;
  label?: string;
}

interface FakeInlineTokenSpan {
  range: { start: number; end: number };
  token: FakeInlineToken;
}

export interface FakeInputState {
  placeholder: string;
  blurCalls: number;
  focusCalls: number;
  value: () => string;
  set_value: (next: string | { text: string; tokens: FakeInlineTokenSpan[] }) => void;
  content: () => { text: string; tokens: FakeInlineTokenSpan[] };
  tokens: () => FakeInlineTokenSpan[];
  replace_with_token: (token: FakeInlineToken) => void;
  replace_range_with_token: (range: { start: number; end: number }, token: FakeInlineToken) => void;
  selected_range: () => { start: number; end: number };
  set_selected_range: (range: { start: number; end: number }) => void;
  replace: (text: string) => void;
  on: (event: string, fn: Handler) => boolean;
  emit: (event: string, payload?: unknown, cx?: unknown) => void;
  set_step: (step: number | null) => void;
  set_min: (min: number | null) => void;
  set_max: (max: number | null) => void;
  set_masked: (masked: boolean) => void;
  set_loading: (loading: boolean) => void;
  focus: () => void;
  blur: () => void;
  release: () => boolean;
  isReleased: () => boolean;
  isMasked: () => boolean;
  isLoading: () => boolean;
  stepConfig: () => { step: number | null; min: number | null; max: number | null };
}

interface FakeTextareaState {
  placeholder: string;
  blurCalls: number;
  focusCalls: number;
  value: () => string;
  set_value: (next: string | { text: string; tokens: FakeInlineTokenSpan[] }) => void;
  content: () => { text: string; tokens: FakeInlineTokenSpan[] };
  tokens: () => FakeInlineTokenSpan[];
  replace_with_token: (token: FakeInlineToken) => void;
  replace_range_with_token: (range: { start: number; end: number }, token: FakeInlineToken) => void;
  selected_range: () => { start: number; end: number };
  set_selected_range: (range: { start: number; end: number }) => void;
  replace: (text: string) => void;
  on: (event: string, fn: Handler) => boolean;
  emit: (event: string, payload?: unknown, cx?: unknown) => void;
  set_rows: (rows: number) => void;
  set_auto_grow: (minRows: number, maxRows: number) => void;
  set_soft_wrap: (wrap: boolean) => void;
  focus: () => void;
  blur: () => void;
  release: () => boolean;
  isReleased: () => boolean;
  layoutConfig: () => {
    rows: number;
    autoGrow: readonly [number, number] | null;
    softWrap: boolean;
  };
}

export const inputMock = {
  created: [] as FakeInputState[],
};
export const textareaMock = {
  created: [] as FakeTextareaState[],
};

let hostRenderDepth = 0;

/** Runs `fn` inside a simulated host render pass where host-forbidden mutations throw. */
export function runInHostRender<T>(fn: () => T): T {
  if (hostRenderDepth === 0) {
    currentHostRenderPassId += 1;
  }
  hostRenderDepth += 1;
  try {
    return fn();
  } finally {
    hostRenderDepth -= 1;
  }
}

function assertNotInHostRender(
  method: string,
  message = `${method} cannot run during render or layout; mutate state from an event handler or task`,
): void {
  if (hostRenderDepth > 0) throw new Error(message);
}

export const resetHerdrMock = (): void => {
  hostRenderDepth = 0;
  clearClickGesture();
  Object.assign(herdrMock, defaultHerdrMock());
  for (const key of Object.keys(globalThis)) {
    if (key.startsWith('simianSpaceUnsavedHistory')) Reflect.deleteProperty(globalThis, key);
  }
  scrollMock.offsetY = 0;
  scrollMock.contentHeight = 0;
  scrollMock.viewportHeight = 0;
  scrollMock.inspectorScrollToCalls.length = 0;
  scrollMock.laneScrollToCalls.length = 0;
  focusMock.focused = true;
  focusMock.activeHandle = null;
  focusMock.focusCalls = 0;
  focusMock.blurCalls = 0;
  focusMock.releaseCalls = 0;
  windowMock.focusNextCalls = 0;
  windowMock.focusPrevCalls = 0;
  windowMock.boundKeys.length = 0;
  inputMock.created.length = 0;
  textareaMock.created.length = 0;
};

export function makeFakeInputState(options?: {
  placeholder?: string;
  value?: string;
}): FakeInputState {
  assertNotInHostRender(
    'InputState.new',
    'InputState.new(...) cannot run during render; create state in init() or in an event handler and keep it on the view',
  );
  let current = options?.value ?? '';
  let selRange = { start: current.length, end: current.length };
  let tokenSpans: FakeInlineTokenSpan[] = [];
  let step: number | null = 1;
  let min: number | null = null;
  let max: number | null = null;
  let masked = false;
  let loading = false;
  let released = false;
  const listeners = new Map<string, Handler[]>();
  const clampOffset = (n: number) => Math.max(0, Math.min(current.length, n));
  const state: FakeInputState = {
    placeholder: options?.placeholder ?? '',
    blurCalls: 0,
    focusCalls: 0,
    value: () => current,
    set_value: (next) => {
      if (typeof next === 'string') {
        current = next;
        tokenSpans = [];
      } else {
        current = next.text;
        tokenSpans = [...next.tokens];
      }
      selRange = { start: clampOffset(selRange.start), end: clampOffset(selRange.end) };
    },
    content: () => ({ text: current, tokens: [...tokenSpans] }),
    tokens: () => [...tokenSpans],
    replace_with_token: (token) => {
      assertNotInHostRender('replace_with_token');
      state.replace_range_with_token(selRange, token);
    },
    replace_range_with_token: (range, token) => {
      assertNotInHostRender('replace_range_with_token');
      const s = clampOffset(Math.min(range.start, range.end));
      const e = clampOffset(Math.max(range.start, range.end));
      current = `${current.slice(0, s)}${token.text}${current.slice(e)}`;
      const span = { range: { start: s, end: s + token.text.length }, token };
      tokenSpans = [...tokenSpans.filter((t) => t.range.end <= s || t.range.start >= e), span];
      selRange = { start: span.range.end, end: span.range.end };
    },
    selected_range: () => ({ ...selRange }),
    set_selected_range: (range) => {
      assertNotInHostRender('set_selected_range');
      const s = clampOffset(Math.min(range.start, range.end));
      const e = clampOffset(Math.max(range.start, range.end));
      selRange = { start: s, end: e };
    },
    replace: (text) => {
      assertNotInHostRender('replace');
      const s = clampOffset(Math.min(selRange.start, selRange.end));
      const e = clampOffset(Math.max(selRange.start, selRange.end));
      current = `${current.slice(0, s)}${text}${current.slice(e)}`;
      const pos = s + text.length;
      selRange = { start: pos, end: pos };
    },
    on: (event: string, fn: Handler) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
      return true;
    },
    emit: (event: string, payload: unknown = {}, cx: unknown = makeFakeContext()) => {
      for (const fn of listeners.get(event) ?? []) {
        fn(payload, cx);
      }
    },
    set_step: (next) => {
      step = next;
    },
    set_min: (next) => {
      min = next;
    },
    set_max: (next) => {
      max = next;
    },
    set_masked: (next) => {
      masked = next;
    },
    set_loading: (next) => {
      loading = next;
    },
    focus: () => {
      assertNotInHostRender('InputState.focus()');
      focusMock.activeHandle = state;
      focusMock.focused = true;
      state.focusCalls += 1;
    },
    blur: () => {
      if (focusMock.activeHandle === state) {
        focusMock.activeHandle = null;
      }
      state.blurCalls += 1;
    },
    release: () => {
      if (focusMock.activeHandle === state) {
        focusMock.activeHandle = null;
      }
      if (released) return false;
      released = true;
      return true;
    },
    isReleased: () => released,
    isMasked: () => masked,
    isLoading: () => loading,
    stepConfig: () => ({ step, min, max }),
  };
  inputMock.created.push(state);
  return state;
}

export function makeFakeTextareaState(options?: {
  placeholder?: string;
  value?: string;
  rows?: number;
}): FakeTextareaState {
  assertNotInHostRender(
    'TextareaState.new',
    'TextareaState.new(...) cannot run during render; create state in init() or in an event handler and keep it on the view',
  );
  const base = makeFakeInputState(options);
  inputMock.created.pop();
  let rows = options?.rows ?? 3;
  let autoGrow: readonly [number, number] | null = null;
  let softWrap = true;
  const state: FakeTextareaState = {
    placeholder: base.placeholder,
    blurCalls: 0,
    focusCalls: 0,
    value: base.value,
    set_value: base.set_value,
    content: base.content,
    tokens: base.tokens,
    replace_with_token: base.replace_with_token,
    replace_range_with_token: base.replace_range_with_token,
    selected_range: base.selected_range,
    set_selected_range: base.set_selected_range,
    replace: base.replace,
    on: base.on,
    emit: base.emit,
    set_rows: (next) => {
      rows = next;
    },
    set_auto_grow: (minRows, maxRows) => {
      autoGrow = [minRows, maxRows];
    },
    set_soft_wrap: (wrap) => {
      softWrap = wrap;
    },
    focus: () => {
      assertNotInHostRender('TextareaState.focus()');
      focusMock.activeHandle = state;
      focusMock.focused = true;
      state.focusCalls += 1;
    },
    blur: () => {
      if (focusMock.activeHandle === state) {
        focusMock.activeHandle = null;
      }
      state.blurCalls += 1;
    },
    release: () => {
      if (focusMock.activeHandle === state) {
        focusMock.activeHandle = null;
      }
      return base.release();
    },
    isReleased: base.isReleased,
    layoutConfig: () => ({ rows, autoGrow, softWrap }),
  };
  textareaMock.created.push(state);
  return state;
}

/** Every test file calls this first, and so begins with a visible window and an empty host. */
export async function installKitStandin(): Promise<void> {
  // All files run in one process: the one before may have left its window hidden.
  resetHerdrMock();
  const metaMod = await import('../../../src/lib/simian-herdr-ui/adapter/meta.ts');
  metaMod.enablePartMetaTracking(true);
  const mk = (kind: string) => (firstArg?: unknown) =>
    createNode(kind, typeof firstArg === 'string' ? firstArg : null);
  const noopHandle = () => ({
    offset: () => ({ x: 0, y: 0 }),
    content_size: () => ({ width: 0, height: 0 }),
    viewport_size: () => ({ width: 0, height: 0 }),
    scroll_to_item: (index: number, strategy?: unknown) => {
      scrollMock.laneScrollToCalls.push({ index, strategy });
    },
    scroll_to_bottom: () => {},
    release: () => true,
  });
  const makeScrollHandle = () => {
    if (hostRenderDepth > 0) throw new Error('ScrollHandle.new() cannot run during render');
    const handle = {
      scrollToCalls: [] as number[],
      released: false,
      offset: () => ({ x: 0, y: scrollMock.offsetY }),
      content_size: () => ({ width: 372, height: scrollMock.contentHeight }),
      viewport_size: () => ({ width: 372, height: scrollMock.viewportHeight }),
      scroll_to_item: (index: number) => {
        handle.scrollToCalls.push(index);
        scrollMock.inspectorScrollToCalls.push(index);
      },
      release: () => {
        handle.released = true;
        return true;
      },
    };
    return handle;
  };
  // Always bind globalThis.window to THIS module instance's stand-in counters.
  // Under Bun 1.5+, each test file evaluates its own kit-standin module while globalThis
  // persists across files; skipping when window was already defined left paint_path bound
  // to an earlier test file's renderCounters.
  (globalThis as Record<string, unknown>).window = makeStandinWindow();
  await mock.module('gpui-kit', () => {
    class MockPathBuilder {
      private dashed: number[] = [];
      private contours: [number, number][][] = [];
      static stroke = () => {
        renderCounters.hostCalls += 1;
        return new MockPathBuilder();
      };
      static fill = () => {
        renderCounters.hostCalls += 1;
        return new MockPathBuilder();
      };
      dash_array = (values: readonly number[]) => {
        renderCounters.hostCalls += 1;
        this.dashed = [...values];
        return this;
      };
      move_to = (x: number, y: number) => {
        renderCounters.hostCalls += 1;
        this.contours.push([[x, y]]);
        return this;
      };
      line_to = (x: number, y: number) => {
        renderCounters.hostCalls += 1;
        this.contours.at(-1)?.push([x, y]);
        return this;
      };
      arc_to = () => {
        renderCounters.hostCalls += 1;
        return this;
      };
      close = () => {
        renderCounters.hostCalls += 1;
        return this;
      };
      stroke = () => {
        renderCounters.hostCalls += 1;
        return this;
      };
      build = () => {
        renderCounters.hostCalls += 1;
        // Hidden from the element-tree hashes, which predate it.
        const path = Object.defineProperties(
          { dashed: this.dashed },
          { contours: { value: this.contours.length }, lines: { value: this.contours } },
        );
        builderOfPath.set(path, this);
        return path;
      };
    }
    const makeMockBackground = (kind: string, meta: Record<string, unknown>) => {
      const bgObj = {
        kind,
        ...meta,
        opacity: (factor: number) => {
          renderCounters.hostCalls += 1;
          return makeMockBackground(kind, { ...meta, opacity: factor });
        },
        color_space: (space: string) => {
          renderCounters.hostCalls += 1;
          return makeMockBackground(kind, { ...meta, colorSpace: space });
        },
      };
      return bgObj;
    };
    const MockBackground = {
      solid: (color: string) => {
        renderCounters.hostCalls += 1;
        return makeMockBackground('solid', { color });
      },
      stop: (color: string, percentage: number) => {
        renderCounters.hostCalls += 1;
        return { color, percentage };
      },
      linear_gradient: (angle: number, from: unknown, to: unknown) => {
        renderCounters.hostCalls += 1;
        return makeMockBackground('linear_gradient', { angle, from, to });
      },
      pattern_slash: (color: string, width: number, interval: number) => {
        renderCounters.hostCalls += 1;
        return makeMockBackground('pattern_slash', { color, width, interval });
      },
      checkerboard: (color: string, size: number) => {
        renderCounters.hostCalls += 1;
        return makeMockBackground('checkerboard', { color, size });
      },
    };
    return {
      div: mk('div'),
      svg: mk('svg'),
      image: mk('image'),
      PathBuilder: MockPathBuilder,
      Background: MockBackground,
      View: class {
        constructor() {
          const origRender = this.render;
          this.render = (...args: unknown[]): unknown =>
            runInHostRender(() => (origRender as (...a: unknown[]) => unknown).apply(this, args));
        }
        init(_p: unknown, _cx: unknown) {}
        close(_cx: unknown) {}
        render(): unknown {
          return createNode('empty');
        }
      },
    };
  });
  await mock.module('gpui-fps', () => ({
    fps_monitor: mk('fps_monitor'),
  }));
  await mock.module('gpui-base', () => ({
    h_flex: mk('h_flex'),
    v_flex: mk('v_flex'),
    TextView: {
      html: (id: string, html: string) => {
        const node = createNode('TextView');
        node.idName = id;
        appendChild(node, html);
        return node;
      },
      markdown: (id: string, markdown: string) => {
        const node = createNode('TextView');
        node.idName = id;
        appendChild(node, markdown);
        return node;
      },
    },
    Input: { new: mk('Input') },
    NumberInput: { new: mk('NumberInput') },
    Textarea: { new: mk('Textarea') },
    Popup: {
      new: (id: unknown, trigger?: unknown) => {
        const node = createNode('Popup');
        node.idName = String(id);
        if (trigger !== undefined) {
          appendChild(node, trigger);
        }
        return node;
      },
    },
    Scrollbar: { vertical: mk('Scrollbar'), horizontal: mk('Scrollbar') },
    v_virtual_list: (
      id: string,
      count: number,
      itemSizes: number | readonly number[],
      getKey: (i: number) => string,
      renderRange: (range: { start: number; end: number }, cx?: unknown) => unknown[],
    ) => {
      renderCounters.hostCalls += 1;
      const node = createNode('v_virtual_list');
      node.idName = id;
      const safeCount = Math.max(0, count);
      let end: number;
      if (virtualListViewport !== null) {
        const overscan = virtualListViewport.overscan ?? 2;
        let acc = 0;
        let visible = 0;
        while (visible < safeCount && acc < virtualListViewport.height) {
          const sz = typeof itemSizes === 'number' ? itemSizes : (itemSizes[visible] ?? 52);
          acc += Math.max(1, sz);
          visible += 1;
        }
        end = Math.min(safeCount, visible + overscan);
      } else {
        end = Math.min(safeCount, 50);
      }
      if (end > 0) {
        for (let i = 0; i < end; i += 1) node.itemKeys.push(getKey(i));
        appendChild(node, renderRange({ start: 0, end }, makeFakeContext()));
      }
      return node;
    },
    InputState: { new: makeFakeInputState },
    TextareaState: { new: makeFakeTextareaState },
    ScrollHandle: { new: makeScrollHandle },
    VirtualListScrollHandle: { new: noopHandle },
  }));
  await mock.module('herdr', () =>
    Object.fromEntries(
      (Object.keys(herdrMock) as Array<keyof HerdrMockState>).map((k) => [
        k,
        (...args: unknown[]) => (herdrMock[k] as Handler)(...args),
      ]),
    ),
  );
}

export const importMod = <T>(rel: string): Promise<T> =>
  import(join(import.meta.dir, '../../../src/mods/simian-space', rel)) as Promise<T>;

export const collectText = (root: RecordedNode): string[] => [
  ...root.texts,
  ...root.childNodes.flatMap(collectText),
];

/** Like `collectText`, with each icon as its name: `[moon] Relay`. Icons stand before own text. */
export const signsOf = (root: RecordedNode): string => {
  if (root.kind === 'svg') return `[${root.srcPath?.split('/').pop()?.replace('.svg', '')}]`;
  const icons = root.childNodes.filter((node) => node.kind === 'svg');
  const others = root.childNodes.filter((node) => node.kind !== 'svg');
  return [...icons.map(signsOf), ...root.texts, ...others.map(signsOf)].filter(Boolean).join(' ');
};

export const collectTooltips = (root: RecordedNode): string[] => [
  ...(root.tooltipText !== null ? [root.tooltipText] : []),
  ...root.childNodes.flatMap(collectTooltips),
];

export function findById(root: RecordedNode, id: string): RecordedNode | null {
  if (root.idName === id) return root;
  for (const child of root.childNodes) {
    const found = findById(child, id);
    if (found !== null) return found;
  }
  return null;
}

export function lastCallArg(node: RecordedNode, method: string): unknown {
  for (let i = node.calls.length - 1; i >= 0; i -= 1) {
    if (node.calls[i]?.method === method) return node.calls[i]?.args[0];
  }
  return undefined;
}

export function makeFakeContext() {
  const cx = {
    notify: () => {},
    stop_propagation: () => {},
    bind_keys: (bindings: Array<{ keystroke: string; action: string; context?: string }>) => {
      windowMock.boundKeys.push(...bindings);
      return bindings.length;
    },
    focus_handle: () => {
      const handle = {
        focus: () => {
          assertNotInHostRender('FocusHandle.focus()');
          focusMock.activeHandle = handle;
          focusMock.focused = true;
          focusMock.focusCalls += 1;
        },
        blur: () => {
          if (focusMock.activeHandle === handle) {
            focusMock.activeHandle = null;
          }
          focusMock.focused = false;
          focusMock.blurCalls += 1;
        },
        release: () => {
          if (focusMock.activeHandle === handle) {
            focusMock.activeHandle = null;
          }
          focusMock.releaseCalls += 1;
          return true;
        },
        is_focused: () =>
          focusMock.focused &&
          (focusMock.activeHandle === null || focusMock.activeHandle === handle),
      };
      return handle;
    },
    spawn: (run: (asyncCx: unknown) => Promise<void>) => {
      run(cx).catch(() => {});
      return { cancel: () => {} };
    },
    sleep: (_ms?: number) => Promise.resolve(),
    timer: { every: () => ({ cancel: () => {} }), after: () => ({ cancel: () => {} }) },
    open_url: () => {},
  };
  return cx;
}
