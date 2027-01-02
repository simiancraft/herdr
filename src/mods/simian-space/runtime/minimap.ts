import { v_flex } from 'gpui-base';
import {
  type Context,
  div,
  type Entity,
  type MouseButtonEvent,
  type NativeElement,
  type Path,
} from 'gpui-kit';
import { cancelClickGesture } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { PathTrace } from '../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import { MINI_OPEN_ID, MINI_OPEN_KEY } from '../model/focus/path.ts';
import type { FocusHintLine } from '../model/focus/types.ts';
import { destination, footprint, projection } from '../model/nav/minimap.ts';
import { isHostUnavailable } from '../model/select/availability.ts';
import { type MapMark, mapMark } from '../model/select/map-marks.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SelectionTarget } from '../model/types.ts';
import { CONTROL, SPACE, type UiTokens } from '../ui/tokens.ts';
import { border } from '../views/atlas/hulls.ts';
import { type AtlasPositions, homeOf, keyFor, type Site } from '../views/atlas/positions.ts';
import { alpha, machineColor } from '../views/atlas/spiral.ts';
import {
  type Dot,
  drawMiniMark,
  drawMinimap,
  drawPlaceList,
  drawPlaces,
  drawStripMarks,
  type Grip,
  LAST_PLACE,
  type MiniProps,
  type PlacesProps,
  spokenStrip,
} from '../views/minimap/index.ts';
import { type MarkPath, markPaths } from '../views/minimap/marks.ts';
import { pathFor, TREE_MIN_ZOOM } from '../views/tree/branches.ts';
import type { TreeView } from '../views/tree/index.ts';
import type { Projection } from '../views/universe/spatial-stage.ts';
import type { UniverseCanvasProps } from '../views/universe/types.ts';
import { KeptView } from './kept-view.ts';
import type { MapCamera } from './spatial-camera.ts';
import type { WholeWindow } from './whole-window.ts';

/** What a screen with places shows, for the part in view and the way to a place. */
export type Scene = UniverseCanvasProps &
  Pick<Parameters<TreeView['render']>[0], 'select' | 'marked'> & {
    readonly camera: MapCamera;
    readonly mode: Projection;
  };
type Tab = 'tree' | 'universe';

export interface MinimapInput {
  readonly t: UiTokens;
  readonly index: SnapshotIndex;
  /** Null on a screen without places. */
  readonly scene: Scene | null;
  readonly atlas: Readonly<AtlasPositions>;
  readonly tree: TreeView['geography'];
  readonly slots: ReadonlyMap<string, number>;
  /** What the keyboard is on. */
  readonly focus: string | null;
  readonly isFolded: boolean;
  /** The picture in the rail; the large form beside a folded rail has one of its own. */
  readonly size: PictureSize;
  /** The height that the open list may take. */
  readonly listRoom: number;
  readonly fit: (tab: Tab, cx: Context) => void;
  /** To a place of the map from a screen without places. */
  readonly goTo: (target: SelectionTarget, cx: Context) => void;
}

interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/** The small map as the rail holds it, and what opens beside the rail. */
export interface MinimapZones {
  readonly parked: NativeElement | Entity;
  readonly beside: NativeElement | null;
}

/** The large form beside a folded rail. */
const LARGE: PictureSize = { width: 206, height: 104 };
const DRAG_FROM = 4;
/** In the small picture of the folded rail. */
const MARK_PIN_SIDE = 10;
const FOCUS_PREFIX = 'mini-';
/** What was in view last, in parts of the picture. */
interface Past {
  readonly key: string;
  readonly box: { x: number; y: number; width: number; height: number };
}

/** One press on the picture, from the moment the button is down until it is up. */
interface Held {
  readonly at: { readonly x: number; readonly y: number };
  /** It began on a place, which then hears of the click itself. */
  readonly isOnPlace: boolean;
  /** Only on the map, where a press or a drag moves the part in view. */
  readonly drag: {
    readonly local: { readonly x: number; readonly y: number };
    /** The middle of the part in view at the press, in the picture. */
    readonly from: { readonly x: number; readonly y: number };
  } | null;
  isMoved: boolean;
}

export class Minimap {
  /** Opened by a press: beside a folded rail the large form, and everywhere the list of places. */
  private isFormOpen = false;
  private isListOpen = false;
  private isFormDrawn = false;
  private hasJustLeft = false;
  private action: ((key: string, cx: Context) => void) | null = null;
  private readonly charts = new Map<string, Chart>();
  private places: PlacesProps | null = null;
  private panel: MiniProps | null = null;
  private past: Past | null = null;
  private scene: Scene | null = null;
  private map: ReturnType<typeof projection> | null = null;
  private held: Held | null = null;
  /** The screen and the picture that take the pointer; with others, what was held is over. */
  private ground = '';
  /** The places stay as they are while the map under them moves. */
  private readonly placesView = new KeptView(() =>
    this.places === null ? div() : drawPlaces(this.places),
  );
  /** At rest, the whole of it costs the screen no drawing. */
  private readonly panelView = new KeptView(() =>
    this.panel === null ? div() : drawMinimap({ ...this.panel, places: this.drawDots() }),
  );
  private mark: MiniProps | null = null;
  private isMarkFocused = false;
  private readonly markView = new KeptView(() =>
    this.mark === null
      ? div()
      : drawMiniMark({
          ...this.mark,
          places: drawStripMarks(this.mark, MARK_PIN_SIDE),
          focused: this.isMarkFocused,
          open: this.isFormDrawn,
          press: this.toggleForm,
        }),
  );
  private readonly wholeWindow: WholeWindow;
  constructor(wholeWindow: WholeWindow) {
    this.wholeWindow = wholeWindow;
  }

  /** A press elsewhere takes away all that is open, and does nothing else. */
  leave(cx: Context): boolean {
    if (!(this.isListOpen || this.isFormDrawn)) return false;
    this.isListOpen = false;
    this.isFormOpen = false;
    this.hasJustLeft = true;
    cx.stop_propagation();
    return true;
  }
  /** The press that took something away uses up a double press, whose second half does nothing. */
  get onNextPress(): ((event: MouseButtonEvent, cx: Context) => void) | undefined {
    return this.hasJustLeft ? this.nextPress : undefined;
  }
  /** Takes away what was opened last; false where nothing is open. */
  fold(cx: Context): boolean {
    if (this.isListOpen) this.isListOpen = false;
    else if (this.isFormDrawn) {
      this.isFormOpen = false;
    } else return false;
    cx.stop_propagation();
    cx.notify();
    return true;
  }
  /** The button is up, or nobody can tell any more: a press or a drag is over. */
  letGo(): void {
    this.held = null;
  }
  activate(key: string, cx: Context) {
    if (key === MINI_OPEN_KEY) this.toggleForm(cx);
    else this.action?.(key, cx);
  }
  /** Beside a folded rail the large form is there, with all that the keyboard finds in it. */
  get isOpen(): boolean {
    return this.isFormOpen || this.isListOpen;
  }
  /** What only the picture knows of what the keyboard is on: where one is, or was last. */
  hint(line: FocusHintLine | null, focus: string | null): FocusHintLine | null {
    const { panel } = this;
    if (line === null || panel === null) return line;
    if (focus === MINI_OPEN_ID) return { ...line, text: spokenStrip(panel) };
    const isLast = panel.isPast && focus === `${FOCUS_PREFIX}${panel.pin?.site.key}`;
    return isLast ? { ...line, text: `${line.text} · ${LAST_PLACE}` } : line;
  }
  /** Between renders: gives what rests a view of its own. */
  flush(cx: Context): void {
    this.placesView.flush(cx);
    this.panelView.flush(cx);
    this.markView.flush(cx);
  }
  /** Other data: what was seen last belongs to the old. */
  reset(): void {
    this.past = null;
    this.charts.clear();
    this.isListOpen = false;
    this.isFormOpen = false;
    this.letGo();
  }
  close(): void {
    this.placesView.release();
    this.panelView.release();
    this.markView.release();
  }

  render(input: MinimapInput): MinimapZones {
    const { isFolded, focus, size, scene } = input;
    if (!isFolded) this.isFormOpen = false;
    const isForm = isFolded && this.isOpen;
    this.isFormDrawn = isForm;
    this.scene = scene;
    const picture = isFolded ? LARGE : size;
    const ground = [scene?.mode, isFolded, isForm, picture.width, picture.height].join();
    if (ground !== this.ground) this.letGo();
    this.ground = ground;
    const seen = this.look(input, picture);
    this.panel = seen;
    this.map = this.chartOf(input.atlas, picture.width, picture.height).map;
    const room = isFolded
      ? input.listRoom - LARGE.height - CONTROL.smallMapBarH - SPACE.s8
      : input.listRoom;
    const list = this.isListOpen ? drawPlaceList(seen, room) : null;
    if (!isFolded) return { parked: this.keep(seen), beside: list };
    const mark = this.look(input, size);
    this.mark = mark;
    this.isMarkFocused = focus === MINI_OPEN_ID;
    return {
      parked: this.markView.place([
        ...this.dotsKey(mark),
        mark.mode,
        mark.regions,
        mark.height,
        mark.box?.x,
        mark.box?.y,
        mark.box?.width,
        mark.box?.height,
        isForm,
        this.isMarkFocused,
      ]),
      beside: isForm
        ? v_flex()
            .items_start()
            .gap(SPACE.s4)
            .children(list ? [list] : [])
            .child(this.keep(seen))
        : null,
    };
  }

  private keep(p: MiniProps): NativeElement | Entity {
    const { box } = p;
    return this.panelView.place(
      [
        p.t,
        this.dotsKey(p),
        p.regions,
        p.height,
        p.mode,
        p.focus,
        p.open,
        box?.x,
        box?.y,
        box?.width,
        box?.height,
      ].flat(),
    );
  }

  private dotsKey(p: PlacesProps): readonly unknown[] {
    let names = '';
    for (const { site } of p.dots) names += `${site.name}\n`;
    return [
      p.t,
      p.dots,
      names,
      p.pin,
      p.focused,
      // Of these two a new one is made only when it says something else.
      p.marks,
      p.away,
      p.stepsBack,
      p.isPast,
    ];
  }

  private drawDots(): NativeElement | Entity {
    const { panel } = this;
    if (panel === null) return div();
    this.places = panel;
    return this.placesView.place(this.dotsKey(panel));
  }

  /** What the picture of this size shows of the screen. */
  private look(input: MinimapInput, { width, height }: PictureSize): MiniProps {
    const { t, index, scene: p, atlas, tree, focus, fit, slots } = input;
    const made = this.chartOf(atlas, width, height);
    const { map, dots, list, regions } = made;
    const marked = this.marksOf(made, index, p?.lens);
    let pin: Dot | undefined;
    let box: MiniProps['box'] = null;
    if (p === null) {
      pin = this.past === null ? undefined : dots.get(this.past.key);
      const last = this.past?.box;
      if (last)
        box = {
          x: last.x * width,
          y: last.y * height,
          width: last.width * width,
          height: last.height * height,
        };
    } else {
      const { camera, mode, canvasHeight: h } = p;
      const w = p.canvasWidth - (p.overlayWidth ?? 0);
      const selected = keyFor(p.selection) || (p.marked ? keyFor(p.marked) : '');
      const place =
        mode !== 'cards'
          ? ''
          : p.planetId
            ? `world/${p.planetId}`
            : p.systemId
              ? `star/${p.systemId}`
              : p.machineId
                ? `galaxy/${p.machineId}`
                : '';
      // On a planet's own screen the map marks that planet, whatever was selected before.
      pin =
        (p.scale === 'planet' ? dots.get(place) : undefined) ||
        dots.get(selected) ||
        dots.get(place);
      let anchor: { x: number; y: number } = pin ?? { x: width / 2, y: height / 2 };
      if (mode === 'tree') {
        let distance = Infinity;
        for (const root of tree.layout(index, p.canvasWidth).roots) {
          for (const node of [root, ...root.children]) {
            const d = Math.hypot(
              camera.x + (node.x + node.w / 2) * camera.zoom - w / 2,
              camera.y + node.center * camera.zoom - h / 2,
            );
            const dot = dots.get(keyFor(node.target));
            if (dot && d < distance) {
              anchor = dot;
              distance = d;
            }
          }
        }
      }
      const level =
        mode === 'cards'
          ? { all: 1, galaxy: 0.55, system: 0.29, planet: 0.14 }[p.scale]
          : undefined;
      box = footprint(map, camera, w, h, mode === 'atlas' ? undefined : anchor, level);
      this.past = {
        key: pin?.site.key ?? '',
        box: {
          x: box.x / width,
          y: box.y / height,
          width: box.width / width,
          height: box.height / height,
        },
      };
    }
    this.action = (key, cx) => {
      if (this.isOpen) this.hasJustLeft = true;
      this.isListOpen = false;
      this.isFormOpen = false;
      if (key === 'universe' || key === 'tree') {
        fit(key, cx);
        return;
      }
      const site = dots.get(key)?.site;
      if (!site) return;
      if (p === null) input.goTo(site.target, cx);
      else jump(p, site, { atlas, tree, index }, cx);
    };
    const isPanel = focus?.startsWith(FOCUS_PREFIX) === true;
    return {
      t,
      width,
      height,
      dots: list,
      pin,
      focused: isPanel ? dots.get(focus.slice(FOCUS_PREFIX.length)) : undefined,
      ...marked,
      stepsBack: p?.lens?.question === 'attention' && marked.marks.size > 0,
      isPast: p === null,
      ink: (host: string) => machineColor(host, slots.get(host)),
      alpha,
      jump: this.jump,
      press: this.pressPlace,
      mode: p?.mode ?? null,
      box,
      places: div(),
      regions,
      focus: isPanel ? focus : null,
      fit: this.fitWhole,
      open: this.isListOpen,
      toggle: this.toggleList,
      grip: p?.mode === 'atlas' ? this.grip : null,
      wheel: this.wheel,
      pinch: this.pinch,
    };
  }

  private marksOf(made: Chart, index: SnapshotIndex, lens: Scene['lens']) {
    const marks = new Map<string, MapMark>();
    const away = new Set<string>();
    for (const { site, host } of made.list) {
      // The index is newer than the places, which follow a moment later.
      const { target } = site;
      const body = target.kind === 'body' ? index.bodyById.get(target.bodyId) : undefined;
      const mark = body ? mapMark(body, index, lens) : null;
      if (mark) marks.set(site.key, mark);
      if (target.kind === 'machine' && isHostUnavailable(target, index)) away.add(host);
    }
    const said = [...[...marks].flat(), ...away].join();
    if (made.marked?.said !== said)
      made.marked = { said, marks, away, markPaths: markPaths(made.list, marks) };
    return made.marked;
  }

  private chartOf(atlas: Readonly<AtlasPositions>, width: number, height: number) {
    const key = `${width}x${height}`;
    const kept = this.charts.get(key);
    if (kept?.sites === atlas.sites) return kept;
    const made = chart(atlas, width, height);
    this.charts.set(key, made);
    return made;
  }

  // What answers the pointer stays the same from drawing to drawing, as the picture may rest in a
  // view of its own, and looks at the newest scene.
  private readonly jump = (key: string, cx: Context): void => {
    if (this.held?.isMoved) return;
    this.letGo();
    this.activate(key, this.wholeWindow.insteadOf(cx));
  };
  private readonly fitWhole = (tab: Tab, cx: Context): void =>
    this.activate(tab, this.wholeWindow.insteadOf(cx));
  private readonly toggleList = (cx: Context): void => {
    this.isListOpen = !this.isListOpen;
    this.wholeWindow.insteadOf(cx).notify();
  };
  private readonly toggleForm = (cx: Context): void => {
    const isOpen = this.isFormDrawn;
    this.isListOpen = false;
    this.isFormOpen = !isOpen;
    this.wholeWindow.insteadOf(cx).notify();
  };
  private readonly nextPress = ({ click_count }: MouseButtonEvent, cx: Context): void => {
    // The listener stays until the next drawing, which may be long after the press it waited for.
    if (!this.hasJustLeft) return;
    if (click_count > 1) cx.stop_propagation();
    else this.hasJustLeft = false;
  };
  /** Hears of a press before the picture does. */
  private readonly pressPlace = ({ position }: MouseButtonEvent): void => {
    this.held = { at: position, isOnPlace: true, drag: null, isMoved: false };
  };
  private readonly wheel = (delta: number, cx: Context): void => {
    if (this.scene === null || this.scene.mode === 'cards') return;
    this.scene.camera.wheel(delta);
    this.wholeWindow.insteadOf(cx).notify();
  };
  private readonly pinch = (delta: number, cx: Context): void => {
    if (this.scene === null || this.scene.mode === 'cards') return;
    this.scene.camera.step(1 + delta);
    this.wholeWindow.insteadOf(cx).notify();
  };
  private readonly grip: Grip = {
    down: ({ position, local_position: local }) => {
      const { held } = this;
      this.held = null;
      const box = this.panel?.box;
      if (!(box && local)) return;
      const isInside =
        local.x >= box.x &&
        local.x <= box.x + box.width &&
        local.y >= box.y &&
        local.y <= box.y + box.height;
      this.held = {
        at: position,
        isOnPlace: held?.isOnPlace === true && isSame(held.at, position),
        // A press beside the part in view brings its middle under the pointer.
        drag: {
          local,
          from: isInside ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : local,
        },
        isMoved: false,
      };
    },
    move: ({ position, pressed_button }, cx) => {
      // It may have come up where nobody heard of it, as outside the window.
      if (pressed_button !== 'left') this.letGo();
      const { held } = this;
      if (!held?.drag) return;
      const dx = position.x - held.at.x;
      const dy = position.y - held.at.y;
      if (!held.isMoved) {
        if (Math.hypot(dx, dy) < DRAG_FROM) return;
        held.isMoved = true;
        cancelClickGesture();
      }
      const { from } = held.drag;
      const goal = this.goalAt({ x: from.x + dx, y: from.y + dy });
      if (goal === null) return;
      this.scene?.camera.carry(goal.x, goal.y);
      this.wholeWindow.insteadOf(cx).notify();
    },
    up: (cx) => {
      const { held } = this;
      this.letGo();
      if (held?.isMoved) cancelClickGesture();
      else if (held?.drag && !held.isOnPlace) {
        const goal = this.goalAt(held.drag.local);
        if (goal !== null)
          this.scene?.camera.set(goal.x, goal.y, goal.zoom, this.wholeWindow.insteadOf(cx));
      }
    },
  };

  /** Where the map goes so that the part in view has its middle there, and all of it in the picture. */
  private goalAt(middle: { x: number; y: number }) {
    const { scene, map } = this;
    const box = this.panel?.box;
    if (scene === null || map === null || !box) return null;
    const { camera } = scene;
    const within = (at: number, span: number, room: number) =>
      Math.max(span / 2, Math.min(room - span / 2, at));
    const point = map.world({
      x: within(middle.x, box.width, map.width),
      y: within(middle.y, box.height, map.height),
    });
    const w = scene.canvasWidth - (scene.overlayWidth ?? 0);
    const { x, y, zoom } = camera;
    return {
      // A part in view as wide as the whole picture has no place to go to.
      x: box.width >= map.width ? x : w / 2 - point.x * zoom,
      y: box.height >= map.height ? y : scene.canvasHeight / 2 - point.y * zoom,
      zoom,
    };
  }
}

function isSame(a: Held['at'], b: Held['at']): boolean {
  return a.x === b.x && a.y === b.y;
}

/** To a place of the screen that shows it. */
function jump(
  p: Scene,
  site: Site,
  { atlas, tree, index }: Pick<MinimapInput, 'atlas' | 'tree' | 'index'>,
  cx: Context,
): void {
  const { mode, camera, canvasHeight: h } = p;
  const w = p.canvasWidth - (p.overlayWidth ?? 0);
  const target = site.target;
  if (mode === 'cards') {
    if (target.kind === 'machine') p.handlers.onZoomMachine(target.machineId, cx);
    else if (target.kind === 'system') p.handlers.onZoomSystem(target.systemId, cx);
    else if (p.scale === 'system' && 'systemId' in site.source)
      p.handlers.onZoomSystem(site.source.systemId, cx, target.bodyId);
    else if (p.scale === 'planet') p.handlers.onSelectPlanet(target.bodyId, cx);
    else p.handlers.onZoomPlanet(target.bodyId, cx);
    return;
  }
  let center = { x: site.x, y: site.y };
  if (mode === 'tree') {
    tree.reveal(target, index);
    const forest = tree.layout(index, p.canvasWidth);
    const node = pathFor(forest, target, index).at(-1);
    if (!node) return;
    center = { x: node.x + node.w / 2, y: node.y };
  } else {
    center = homeOf(site, atlas.sites);
  }
  const dest = destination(camera, w, h, center, mode === 'tree' ? TREE_MIN_ZOOM : 0);
  camera.set(dest.x, dest.y, dest.zoom, cx);
  p.select(target, cx);
}

interface Marked {
  readonly said: string;
  readonly marks: ReadonlyMap<string, MapMark>;
  readonly away: ReadonlySet<string>;
  readonly markPaths: readonly MarkPath[];
}

interface Chart {
  readonly map: ReturnType<typeof projection>;
  readonly dots: ReadonlyMap<string, ChartDot>;
  readonly list: readonly ChartDot[];
  readonly regions: readonly { readonly host: string; readonly path: Path }[];
  readonly sites: AtlasPositions['sites'];
  marked: Marked | null;
}
interface ChartDot {
  readonly x: number;
  readonly y: number;
  readonly site: Site;
  readonly parent: Site | undefined;
  readonly host: string;
}

function chart(atlas: Readonly<AtlasPositions>, width: number, height: number): Chart {
  const map = projection(atlas.bounds, width, height);
  const dots = new Map<string, ChartDot>();
  const regions: { host: string; path: Path }[] = [];
  for (const site of atlas.sites.values()) {
    const parent = site.parentKey === null ? undefined : dots.get(site.parentKey);
    const host = site.target.kind === 'machine' ? site.target.machineId : (parent?.host ?? '');
    const pos =
      site.target.kind === 'body' && parent
        ? { x: parent.x + site.x * map.scale, y: parent.y + site.y * map.scale }
        : map.point(site);
    dots.set(site.key, { ...pos, site, parent: parent?.site, host });
    if (site.target.kind !== 'machine') continue;
    const shape = PathTrace.fill();
    for (const [i, pt] of border(site).entries()) {
      const { x, y } = map.point(pt);
      if (i === 0) shape.move_to(x, y);
      else shape.line_to(x, y);
    }
    regions.push({ host, path: shape.close().build() });
  }
  return { map, dots, list: [...dots.values()], regions, sites: atlas.sites, marked: null };
}
