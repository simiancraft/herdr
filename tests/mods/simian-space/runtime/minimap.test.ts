import { afterEach, expect, test } from 'bun:test';
import { clearClickGesture } from '../../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../src/mods/simian-space/model/types.ts';
import type { WholeWindow } from '../../../../src/mods/simian-space/runtime/whole-window.ts';
import { findNodes } from '../../../drawn-tree.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';
import { wholeWindow } from './whole-window-standin.ts';

await installKitStandin();
interface FakeView {
  render(): RecordedNode;
}
interface Zones {
  readonly parked: RecordedNode | FakeView;
  readonly beside: RecordedNode | null;
}
interface Hint {
  readonly text: string;
  readonly shown: boolean;
}
interface SmallMap {
  readonly isOpen: boolean;
  render(input: unknown): Zones;
  hint(line: Hint | null, focus: string | null): Hint | null;
  activate(key: string, cx: unknown): void;
  fold(cx: unknown): boolean;
  leave(cx: unknown): boolean;
  letGo(): void;
  reset(): void;
  flush(cx: unknown): void;
  close(): void;
}
const { Minimap } = await importMod<{ Minimap: new (window: WholeWindow) => SmallMap }>(
  'runtime/minimap.ts',
);
const { AtlasPositions } = await importMod<{
  AtlasPositions: new () => { prepare(snapshot: unknown): void };
}>('views/atlas/positions.ts');
const { MapCamera } = await importMod<{
  MapCamera: new () => {
    readonly x: number;
    readonly y: number;
    readonly zoom: number;
    reduced: boolean;
    set(x: number, y: number, zoom: number): void;
  };
}>('runtime/spatial-camera.ts');
const { OPACITY, uiTokens } = await importMod<{
  OPACITY: Record<string, number>;
  uiTokens: () => unknown;
}>('ui/tokens.ts');

afterEach(clearClickGesture);

const PLACE = 'mini-star/sys-nav';
/** What a place says behind its name when it is marked. */
const MARKED = / · (Needs you|Failed|Stands out)$/;
const SIZE = { width: 206, height: 104 };
const STRIP = { width: 42, height: 42 };
const ARCHITECT = { kind: 'body', bodyId: 'planet-arch' };

interface Frame {
  readonly selection?: object;
  readonly focus?: string | null;
  readonly marked?: object;
  readonly lens?: object | null;
  readonly mode?: 'atlas' | 'tree' | 'cards';
  readonly isFolded?: boolean;
  /** A screen without places. */
  readonly isElsewhere?: boolean;
}

function harness() {
  const atlas = new AtlasPositions();
  let snapshot = buildDemoSnapshot(Date.UTC(2026, 0, 15, 12));
  atlas.prepare(snapshot);
  const views: FakeView[] = [];
  const redrawn: unknown[] = [];
  const chosen: unknown[] = [];
  const gone: unknown[] = [];
  let stopped = 0;
  const cx = {
    ...makeFakeContext(),
    notify: (target?: unknown) => redrawn.push(target ?? 'the screen'),
    stop_propagation: () => {
      stopped += 1;
    },
    new(ViewClass: NestedViewClass, props: unknown) {
      const view = nestedView(ViewClass, props);
      const entity = { render: () => view.render() as RecordedNode, release: () => true };
      views.push(entity);
      return entity;
    },
  };
  const minimap = new Minimap(wholeWindow(cx));
  const camera = new MapCamera();
  camera.set(720, 450, 1);
  const frame = ({
    selection = { kind: 'none' },
    focus = null,
    marked,
    lens = null,
    mode = 'atlas',
    isFolded = false,
    isElsewhere = false,
  }: Frame = {}) => {
    const t = uiTokens();
    const index = indexSnapshot(snapshot);
    const scene = {
      t,
      camera,
      mode,
      canvasWidth: 1440,
      canvasHeight: 900,
      index,
      scale: 'all',
      lens,
      selection,
      marked,
      select: (target: unknown, at: { notify(): void }) => {
        chosen.push(target);
        at.notify();
      },
    };
    const drawn = minimap.render({
      t,
      index,
      scene: isElsewhere ? null : scene,
      atlas,
      tree: {},
      slots: new Map(),
      focus,
      isFolded,
      size: isFolded ? STRIP : SIZE,
      listRoom: 400,
      fit: () => {},
      goTo: (target: unknown) => gone.push(target),
    });
    minimap.flush(cx);
    return drawn;
  };
  const rename = (name: string) => {
    const systems = snapshot.systems.map((one) => (one.id === 'sys-nav' ? { ...one, name } : one));
    snapshot = { ...snapshot, systems };
    atlas.prepare(snapshot);
  };
  const change = (id: string, part: Partial<Body>) => {
    const bodies = snapshot.bodies.map((one) => (one.id === id ? { ...one, ...part } : one));
    snapshot = { ...snapshot, bodies };
    atlas.prepare(snapshot);
  };
  const rest = (input?: Frame) => {
    for (let n = 0; n < 3; n += 1) frame(input);
    return frame(input);
  };
  return {
    minimap,
    camera,
    cx,
    views,
    redrawn,
    chosen,
    gone,
    frame,
    rename,
    change,
    rest,
    stops: () => stopped,
  };
}

const isView = (drawn: object): drawn is FakeView => 'render' in drawn && !('childNodes' in drawn);
/** What one sees, whether it rests in a view of its own or not. */
const shown = (drawn: RecordedNode | FakeView): RecordedNode =>
  isView(drawn) ? drawn.render() : drawn;
const picture = (drawn: RecordedNode): RecordedNode => {
  const plot = findById(drawn, 'mini-picture');
  if (plot === null) throw new Error('Expected the picture');
  return plot;
};
/** The places are the last part of the picture, over the regions and the part in view. */
const placesRest = (drawn: RecordedNode): boolean =>
  isView(picture(drawn).childNodes.at(-1) as RecordedNode | FakeView);
function partInView(drawn: RecordedNode) {
  const box = picture(drawn).childNodes.at(-2) as RecordedNode;
  const at = (method: string) => Number(lastCallArg(box, method));
  return { x: at('left'), y: at('top'), width: at('w'), height: at('h') };
}
/** A part with this id, also inside of what rests in a view of its own. */
function partOf(zones: Zones, id: string): RecordedNode {
  const found = search(zones.parked, id);
  if (found === null) throw new Error(`Expected ${id}`);
  return found;
}
function search(drawn: RecordedNode | FakeView, id: string): RecordedNode | null {
  const node = shown(drawn);
  if (node.idName === id) return node;
  for (const child of node.childNodes) {
    const found = search(child, id);
    if (found !== null) return found;
  }
  return null;
}
const event = (x: number, y: number) => ({
  button: 'left',
  pressed_button: 'left',
  click_count: 1,
  position: { x: x + 60, y: y + 700 },
  local_position: { x, y },
});
type Listener = (event: object, cx: unknown) => void;
const heard = (node: RecordedNode, method: string): Listener => {
  const listener =
    method === 'on_mouse_down'
      ? node.mouseDown.get('left')
      : method === 'on_mouse_up'
        ? node.mouseUp.get('left')
        : method === 'on_scroll_wheel'
          ? node.scrollWheel
          : node.calls.findLast((call) => call.method === method)?.args.at(-1);
  if (!listener) throw new Error(`Expected ${method}`);
  return listener as Listener;
};

test('nothing of it is drawn again while nothing changes', () => {
  const { minimap, views, redrawn, rest } = harness();
  for (const screen of [{}, { mode: 'cards' }, { isElsewhere: true }] as const) {
    const { parked } = rest(screen);
    expect(isView(parked)).toBe(true);
    const before = redrawn.length;
    expect(rest(screen).parked).toBe(parked);
    expect(redrawn).toHaveLength(before);
  }
  expect(views).toHaveLength(2);
  minimap.close();
});

test('the places rest in a view of their own while the map under them moves', () => {
  const { minimap, camera, frame } = harness();
  const widths = [0, 1, 2, 3].map((step) => {
    camera.set(720, 450, 2 + step);
    const drawn = shown(frame().parked);
    expect(placesRest(drawn)).toBe(step >= 2);
    return partInView(drawn).width;
  });
  expect(new Set(widths).size).toBe(4);
  minimap.close();
});

test('who needs you, failed, or answers the question of the map is marked at once, until it is over', () => {
  const { minimap, change, frame, rest } = harness();
  const marked = (zones: Zones) => {
    const places = shown(picture(shown(zones.parked)).childNodes.at(-1) as RecordedNode | FakeView);
    return findNodes(places, ({ idName }) => !!idName?.startsWith('mini-world/'))
      .map((node) => String(lastCallArg(node, 'accessibility_label')))
      .filter((label) => MARKED.test(label))
      .map((label) => [label.split(' · ')[0], label.split(' · ').at(-1)].join(' · '));
  };
  const lens = { question: 'context', answers: new Map([['planet-arch', '82%']]) };
  expect(marked(frame())).toEqual(['Schema Check · Needs you']);
  expect(marked(rest({ lens }))).toEqual(['Architect · Stands out', 'Schema Check · Needs you']);
  change('planet-arch', { status: 'error' });
  expect(marked(frame())).toEqual(['Architect · Failed', 'Schema Check · Needs you']);
  change('moon-schema', { status: 'done' });
  expect(marked(frame())).toEqual(['Architect · Failed']);
  minimap.close();
});

test('asked who needs you, all others step back, unless nobody does', () => {
  const { minimap, change, frame } = harness();
  const quiet = (question: string | null) => {
    const lens = question === null ? null : { question, answers: new Map() };
    const places = shown(
      picture(shown(frame({ lens }).parked)).childNodes.at(-1) as RecordedNode | FakeView,
    );
    return findNodes(places, (node) => lastCallArg(node, 'opacity') === OPACITY.emphasisQuiet).map(
      (layer) => layer.childNodes.length,
    );
  };
  for (const question of [null, 'consumption', 'context']) expect(quiet(question)).toEqual([]);
  const [all = 0] = quiet('attention');
  expect(all).toBeGreaterThan(10);
  // Who failed stands out as well.
  change('planet-arch', { status: 'error' });
  expect(quiet('attention')).toEqual([all - 1]);
  change('planet-arch', { status: 'working' });
  change('moon-schema', { status: 'working' });
  expect(quiet('attention')).toEqual([]);
  minimap.close();
});

test('a computer that is away is paler, and the strip shows which one holds somebody who calls', () => {
  const { minimap, change, frame } = harness();
  const colors = (zones: Zones) => {
    const places = shown(picture(shown(zones.parked)).childNodes.at(-1) as RecordedNode | FakeView);
    return findNodes(places, (node) => node.idName === null && lastCallArg(node, 'size') === 9).map(
      (node) => String(lastCallArg(node, 'bg')),
    );
  };
  expect(colors(frame()).map((color) => color.length)).toEqual([7, 7, 9]);
  const calls = () => {
    const t = uiTokens() as { attentionBeacon: string; cardFlag: string };
    const strip = shown(frame({ isFolded: true }).parked);
    return [t.attentionBeacon, t.cardFlag].map(
      (color) => findNodes(strip, (node) => node.paintColor === color).length,
    );
  };
  expect(calls()).toEqual([1, 0]);
  change('planet-forge', { status: 'error' });
  expect(calls()).toEqual([1, 1]);
  minimap.close();
});

test('a new name, mark, or focused place shows at once', () => {
  const { minimap, frame, rename, rest } = harness();
  const isResting = (zones: Zones) => isView(zones.parked);
  expect(isResting(rest())).toBe(true);
  rename('Lantern');
  expect(lastCallArg(partOf(frame(), PLACE), 'accessibility_label')).toMatch(/^Lantern/);
  expect(isResting(rest())).toBe(true);
  const selection = { kind: 'system', systemId: 'sys-nav' };
  const changes: Frame[] = [
    { selection },
    { selection, focus: PLACE },
    { marked: ARCHITECT },
    { isElsewhere: true },
    {},
  ];
  for (const change of changes) {
    expect(isResting(frame(change))).toBe(false);
    expect(isResting(rest(change))).toBe(true);
  }
  minimap.close();
});

test('a press on a place inside that view redraws the whole screen', () => {
  const { minimap, redrawn, chosen, rest } = harness();
  const place = partOf(rest(), PLACE);
  redrawn.length = 0;
  const own = { ...makeFakeContext(), notify: () => redrawn.push('only the places') };
  place.onClick?.({ click_count: 1 }, own);
  expect(chosen).toEqual([{ kind: 'system', systemId: 'sys-nav' }]);
  expect(redrawn).toEqual(['the screen']);
  minimap.close();
});

test('dragging the part in view moves the map, and all of it stays in the picture', () => {
  const { minimap, camera, cx, chosen, frame } = harness();
  camera.set(720, 450, 4);
  const drawn = shown(frame().parked);
  const box = partInView(drawn);
  const [down, move, up] = ['on_mouse_down', 'on_window_mouse_move', 'on_window_mouse_up'].map(
    (method) => heard(picture(drawn), method),
  ) as [Listener, Listener, Listener];
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  down(event(middle.x, middle.y), cx);
  // Less than this is the trembling of a press.
  const start = { x: camera.x, y: camera.y };
  move(event(middle.x + 2, middle.y + 2), cx);
  expect({ x: camera.x, y: camera.y }).toEqual(start);
  move(event(middle.x + 12, middle.y - 9), cx);
  const moved = partInView(shown(frame().parked));
  expect(moved.x - box.x).toBeCloseTo(12);
  expect(moved.y - box.y).toBeCloseTo(-9);
  expect(camera.zoom).toBe(4);
  move(event(middle.x + 900, middle.y - 900), cx);
  const edge = partInView(shown(frame().parked));
  expect(edge.x + edge.width).toBeCloseTo(SIZE.width);
  expect(edge.y).toBeCloseTo(0);
  // The part follows the hand back at once, it does not first use up the way beyond the edge.
  move(event(middle.x + 12, middle.y - 9), cx);
  expect(partInView(shown(frame().parked)).x).toBeCloseTo(moved.x);
  up({}, cx);
  const rested = { x: camera.x, y: camera.y };
  move(event(middle.x, middle.y), cx);
  expect({ x: camera.x, y: camera.y }).toEqual(rested);
  expect(chosen).toEqual([]);
  minimap.close();
});

test('a press that begins on a place chooses it unless it becomes a drag', () => {
  const { minimap, camera, cx, chosen, frame } = harness();
  camera.set(720, 450, 4);
  const zones = frame();
  const plot = picture(shown(zones.parked));
  const place = partOf(zones, PLACE);
  const spot = {
    x: Number(lastCallArg(place, 'left')) + Number(lastCallArg(place, 'size')) / 2,
    y: Number(lastCallArg(place, 'top')) + Number(lastCallArg(place, 'size')) / 2,
  };
  const press = (to: { x: number; y: number }) => {
    heard(place, 'on_mouse_down')(event(spot.x, spot.y), cx);
    heard(plot, 'on_mouse_down')(event(spot.x, spot.y), cx);
    heard(plot, 'on_window_mouse_move')(event(to.x, to.y), cx);
    heard(place, 'on_mouse_up')(event(to.x, to.y), cx);
    heard(plot, 'on_window_mouse_up')({}, cx);
    place.onClick?.({ click_count: 1 }, cx);
  };
  press({ x: spot.x + 20, y: spot.y + 5 });
  expect(chosen).toEqual([]);
  press({ x: spot.x + 1, y: spot.y });
  expect(chosen).toEqual([{ kind: 'system', systemId: 'sys-nav' }]);
  minimap.close();
});

/** The button is down on the part in view, and the map has followed the pointer a little. */
function dragged(input: Frame = {}) {
  const at = harness();
  at.camera.set(720, 450, 4);
  const held = input.isFolded ? { ...input, focus: null } : input;
  at.frame(held);
  if (input.isFolded) at.minimap.activate('open', at.cx);
  const plot = (next: Frame) => {
    const zones = at.frame(next);
    return picture(next.isFolded ? (zones.beside as RecordedNode) : shown(zones.parked));
  };
  heard(plot(held), 'on_mouse_down')(event(103, 52), at.cx);
  const before = at.camera.x;
  heard(plot(held), 'on_window_mouse_move')(event(115, 52), at.cx);
  expect(at.camera.x).not.toBe(before);
  /** Whether the map follows a pointer that still says that the button is down. */
  const follows = (next: Frame = {}) => {
    const from = at.camera.x;
    heard(plot(next), 'on_window_mouse_move')(event(140, 52), at.cx);
    return at.camera.x !== from;
  };
  return { ...at, plot, follows };
}

test('a drag is over as soon as the screen or the picture under it is another', () => {
  // The control: on the same screen it goes on.
  const same = dragged();
  same.frame();
  expect(same.follows()).toBe(true);
  same.minimap.close();
  for (const meanwhile of [{ isElsewhere: true }, { mode: 'cards' }, { isFolded: true }] as const) {
    const { frame, follows, minimap } = dragged();
    frame(meanwhile);
    frame();
    expect(follows(), JSON.stringify(meanwhile)).toBe(false);
    minimap.close();
  }
  // The window grows narrow while one drags, and the large form is opened later.
  const narrow = dragged();
  narrow.frame({ isFolded: true });
  narrow.minimap.activate('open', narrow.cx);
  expect(narrow.follows({ isFolded: true })).toBe(false);
  narrow.minimap.close();
  // The large form closes while one drags in it.
  const form = dragged({ isFolded: true });
  form.minimap.fold(form.cx);
  form.frame({ isFolded: true });
  form.minimap.activate('open', form.cx);
  expect(form.follows({ isFolded: true })).toBe(false);
  form.minimap.close();
});

test('a drag is over when the button came up outside the window, or the window was hidden', () => {
  const { camera, chosen, cx, follows, frame, minimap, plot } = dragged();
  const rested = camera.x;
  const { pressed_button: _up, ...without } = event(150, 52);
  heard(plot({}), 'on_window_mouse_move')(without, cx);
  expect(camera.x).toBe(rested);
  expect(follows()).toBe(false);
  // The next press on a place counts at once.
  const place = partOf(frame(), PLACE);
  const spot = event(Number(lastCallArg(place, 'left')) + 9, Number(lastCallArg(place, 'top')) + 9);
  heard(place, 'on_mouse_down')(spot, cx);
  heard(place, 'on_mouse_up')(spot, cx);
  expect(chosen).toEqual([{ kind: 'system', systemId: 'sys-nav' }]);
  minimap.close();

  const hidden = dragged();
  hidden.minimap.letGo();
  expect(hidden.follows()).toBe(false);
  hidden.minimap.close();
});

test('after a place was pressed on another screen, the first press beside all places counts', () => {
  const { camera, cx, frame, gone, minimap } = harness();
  camera.reduced = true;
  camera.set(720, 450, 4);
  const place = partOf(frame({ isElsewhere: true }), PLACE);
  const spot = event(Number(lastCallArg(place, 'left')) + 2, Number(lastCallArg(place, 'top')) + 2);
  heard(place, 'on_mouse_down')(spot, cx);
  heard(place, 'on_mouse_up')(spot, cx);
  expect(gone).toHaveLength(1);
  const plot = picture(shown(frame().parked));
  const before = camera.x;
  // Even at the very same point, where the map may have no place.
  heard(plot, 'on_mouse_down')(spot, cx);
  heard(plot, 'on_window_mouse_up')({}, cx);
  expect(camera.x).not.toBe(before);

  // Nor does a place keep the next press when nobody heard of its release.
  const last = camera.x;
  heard(partOf(frame(), PLACE), 'on_mouse_down')(spot, cx);
  const beside = event(150, 20);
  heard(plot, 'on_mouse_down')(beside, cx);
  heard(plot, 'on_window_mouse_up')({}, cx);
  expect(camera.x).not.toBe(last);
  minimap.close();
});

test('the wheel over the picture zooms the map and no screen that has none', () => {
  const { minimap, camera, cx, frame, stops } = harness();
  const turn = (input: Frame) => {
    const before = { zoom: camera.zoom, stops: stops() };
    heard(picture(shown(frame(input).parked)), 'on_scroll_wheel')({ delta: { x: 0, y: 40 } }, cx);
    // Nothing under it hears of the wheel, as the cards above it or the map would move.
    expect(stops()).toBe(before.stops + 1);
    return camera.zoom !== before.zoom;
  };
  expect(turn({})).toBe(true);
  expect(turn({ mode: 'cards' })).toBe(false);
  expect(turn({ isElsewhere: true })).toBe(false);
  minimap.close();
});

test('a screen without places names the last place, and a press there goes to the map', () => {
  const { minimap, gone, frame } = harness();
  const words = (zones: Zones) => collectText(partOf(zones, 'mini-places')).join(' ');
  // Nothing was visited yet.
  expect(words(frame({ isElsewhere: true }))).toBe('Universe');
  expect(words(frame({ selection: ARCHITECT }))).toBe('Architect');
  const elsewhere = frame({ isElsewhere: true });
  expect(words(elsewhere)).toBe('Last: Architect');
  expect(collectTooltips(partOf(elsewhere, 'mini-places'))).toEqual(['Last place viewed']);
  expect(lastCallArg(partOf(elsewhere, 'mini-map'), 'accessibility_label')).toBe(
    'Map, last place Architect',
  );
  const line = { text: 'Architect', shown: true };
  expect(minimap.hint(line, 'mini-world/planet-arch')?.text).toBe('Architect · Last place viewed');
  expect(minimap.hint(line, PLACE)).toBe(line);
  partOf(elsewhere, PLACE).onClick?.({ click_count: 1 }, makeFakeContext());
  expect(gone).toEqual([{ kind: 'system', systemId: 'sys-nav' }]);
  // The places of other data are not those of this.
  minimap.reset();
  expect(words(frame({ isElsewhere: true }))).toBe('Universe');
  minimap.close();
});

test('the folded rail holds one named target, and what it opens closes by itself', () => {
  const { minimap, cx, frame, stops } = harness();
  const folded = { isFolded: true, selection: ARCHITECT, focus: 'mini-open' };
  const mark = shown(frame(folded).parked);
  expect(frame(folded).beside).toBeNull();
  expect(lastCallArg(mark, 'accessibility_label')).toBe('Map, Architect · 1 needs you');
  expect(minimap.hint({ text: 'Map', shown: true }, 'mini-open')?.text).toBe(
    'Map, Architect · 1 needs you',
  );
  const open = () => {
    minimap.activate('open', cx);
    expect(minimap.isOpen).toBe(true);
    return frame(folded).beside;
  };
  expect(open()).not.toBeNull();
  // A press on the mark itself takes it away again.
  minimap.activate('open', cx);
  expect(frame(folded).beside).toBeNull();

  open();
  const before = stops();
  expect(minimap.fold(cx)).toBe(true);
  expect(stops()).toBe(before + 1);
  expect(frame(folded).beside).toBeNull();
  // The next Escape is for the screen.
  expect(minimap.fold(cx)).toBe(false);

  open();
  expect(minimap.leave(cx)).toBe(true);
  expect(stops()).toBe(before + 2);
  expect(frame(folded).beside).toBeNull();
  // With nothing open, a press belongs to what it hits.
  expect(minimap.leave(cx)).toBe(false);
  expect(stops()).toBe(before + 2);

  open();
  minimap.activate('star/sys-nav', cx);
  expect(frame(folded).beside).toBeNull();
  minimap.close();
});
