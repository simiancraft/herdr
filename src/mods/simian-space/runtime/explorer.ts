import { v_flex } from 'gpui-base';
import { type Context, div, type MouseButtonEvent, type NativeElement, type Task } from 'gpui-kit';
import { isWindowVisible } from '../io/herdr.ts';
import { MoonRings } from '../model/body/moon-rings.ts';
import { OrbitPhases } from '../model/body/orbit-rate.ts';
import type { InSight } from '../model/in-sight.ts';
import { miniCorner, miniSize, showsSmallMap } from '../model/nav/minimap.ts';
import {
  cameraFields,
  chosenAfterSteps,
  type NavAction,
  type NavState,
} from '../model/nav/state.ts';
import { type WayIn, wayInto } from '../model/nav/way-in.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { Body, SelectionTarget, SimianSpaceSnapshot, TopTab } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';
import type { PlaceHandlers } from '../views/atlas/door.ts';
import { AtlasView } from '../views/atlas/index.ts';
import { INSPECT_EDGE, INSPECT_W } from '../views/atlas/inspection.ts';
import { keyFor } from '../views/atlas/positions.ts';
import type { MapRail } from '../views/shell/types.ts';
import { TreeView } from '../views/tree/index.ts';
import { renderUniverseCanvas } from '../views/universe/index.ts';
import { planetMapPlace } from '../views/universe/planet/screen.ts';
import { makePlanet, type Projection, spatialStage } from '../views/universe/spatial-stage.ts';
import type { UniverseCanvasProps } from '../views/universe/types.ts';
import type { AgentWorlds } from './agent-worlds.ts';
import { Minimap } from './minimap.ts';
import { RailOnMap } from './rail-on-map.ts';
import { MapCamera, type MapPlace } from './spatial-camera.ts';
import type { WholeWindow } from './whole-window.ts';

type ExplorerTarget = Extract<
  SelectionTarget,
  { kind: 'body' | 'machine' | 'system' | 'exchange' | 'none' }
>;

export function explorerTargetAction(target: ExplorerTarget): NavAction {
  switch (target.kind) {
    case 'body':
      return { type: 'select-body', bodyId: target.bodyId };
    case 'machine':
      return { type: 'select-machine', machineId: target.machineId };
    case 'system':
      return { type: 'select-system', systemId: target.systemId };
    case 'exchange':
      return { type: 'select-exchange', exchangeId: target.exchangeId };
    case 'none':
      return { type: 'close-inspector' };
  }
}

/** The height a whole planet card takes. */
const CARD_ROOM_H = 640;
const TOOLBAR_H = 40;
/** What the small map takes beside its plot: its border, the edge of the window, and a gap. */
const MINI_ROOM_W = 36;
/** Messages go along with the steps of the orbits; without any, they set out anew this often. */
const MESSAGE_STEP_MS = 250;

export class Explorer {
  private readonly machineSlots = new Map<string, number>();
  readonly minimap: Minimap;
  private tree = new TreeView();
  private atlas = new AtlasView();
  private readonly cameras = { tree: new MapCamera(), atlas: new MapCamera() };
  private readonly rings = new MoonRings();
  private readonly orbits = new OrbitPhases();
  private chosen: SelectionTarget = { kind: 'none' };
  private mode: Projection = 'atlas';
  private requested: SimianSpaceSnapshot | null = null;
  private prepared: SimianSpaceSnapshot | null = null;
  private reveal: SelectionTarget | null = null;
  private marked: SelectionTarget | undefined;
  private interval = 0;
  private lastScene = '';
  private scene = '';
  private tick: Task | null = null;
  private now = 0;
  private time = 0;
  private previous = 0;
  private frozen: string | null = null;
  private fitTree = false;
  private motion = false;
  private animated = false;
  private readonly worlds: AgentWorlds;
  private readonly select: (target: ExplorerTarget, cx: Context) => void;
  private readonly switchTab: (tab: 'tree' | 'universe', cx: Context) => void;
  private readonly press: (event: MouseButtonEvent, cx: Context) => void;
  private readonly mapRail: RailOnMap;
  constructor(
    worlds: AgentWorlds,
    select: (target: ExplorerTarget, cx: Context) => void,
    switchTab: (tab: 'tree' | 'universe', cx: Context) => void,
    /** What the screen does at every press, for those that go no further. */
    press: (event: MouseButtonEvent, cx: Context) => void,
    wholeWindow: WholeWindow,
  ) {
    this.minimap = new Minimap(wholeWindow);
    this.press = press;
    this.mapRail = new RailOnMap(press);
    this.switchTab = switchTab;
    this.worlds = worlds;
    this.select = select;
    // The map goes to no place any more once the hand has moved it.
    this.cameras.atlas.onHand = () => {
      this.reveal = null;
    };
  }
  /** The mark of what is chosen on the map, in the small map's words; empty elsewhere. */
  get chosenKey(): string {
    return this.mode === 'atlas' ? keyFor(this.chosen) : '';
  }
  wayIn(index: SnapshotIndex): WayIn | null {
    return this.mode === 'atlas' ? wayInto(this.chosen, index) : null;
  }
  get onMap(): boolean {
    return this.mode === 'atlas';
  }
  /** For the rail of this frame, where it lies on the map. */
  railOn(tab: TopTab): MapRail | undefined {
    if (tab === 'universe' && this.mode === 'atlas') return this.mapRail;
    // The pointer was on a rail that is gone now, and that says no more.
    this.mapRail.over = false;
    return undefined;
  }
  get movingMap() {
    return this.mode === 'atlas' && this.tick !== null && !this.frozen;
  }
  resetData() {
    this.atlas.galaxies.close();
    this.machineSlots.clear();
    this.atlas = new AtlasView();
    this.tree = new TreeView();
    this.orbits.prune(new Map());
    this.rings.prune(new Map());
    this.requested = null;
    this.prepared = null;
    this.chosen = { kind: 'none' };
    this.reveal = null;
    this.marked = undefined;
    this.frozen = null;
    for (const camera of Object.values(this.cameras)) {
      camera.stop();
      camera.initialized = false;
    }
  }
  dismiss(cx: Context) {
    if (this.mode === 'cards' || this.chosen.kind === 'none') return false;
    this.chosen = { kind: 'none' };
    cx.stop_propagation();
    cx.notify();
    return true;
  }
  begin(reduced: boolean) {
    this.lastScene = this.scene;
    this.scene = '';
    this.motion = false;
    this.orbits.begin();
    this.minimap.begin();
    this.now = Date.now();
    this.animated = !reduced;
    if (!this.frozen && this.animated && this.now - this.previous < 1500)
      this.time += this.now - this.previous;
    this.previous = this.now;
  }
  pictures(
    t: UiTokens,
    zone: string,
    selection: SelectionTarget,
    inSight?: InSight,
  ): NonNullable<UniverseCanvasProps['pictures']> & { readonly glideMs: number } {
    return {
      planet: makePlanet(
        this.worlds.within(inSight),
        t,
        zone,
        this.animated,
        selection.kind === 'body' ? selection.bodyId : undefined,
      ),
      rings: this.rings,
      still: makePlanet(this.worlds, t, `${zone}-line`, false),
      phase: (body: Body, radius: number) =>
        this.orbits.phase(body, this.time, this.animated, radius),
      glideMs: this.tick && this.animated && this.scene === this.lastScene ? this.interval : 0,
      within: (seen) => this.pictures(t, zone, selection, seen),
    };
  }
  flush(cx: Context) {
    if (this.requested && this.requested !== this.prepared) {
      this.atlas.prepare(this.requested);
      this.prepared = this.requested;
      cx.notify();
    }
    if (this.mode === 'atlas') this.atlas.galaxies.flush(cx);
    if (this.mode === 'atlas' && this.reveal === null) this.cameras.atlas.goOn(cx);
    this.minimap.flush(cx);
    const running = this.animated && (this.motion || this.orbits.moving) && !this.frozen;
    const interval = this.motion
      ? Math.min(MESSAGE_STEP_MS, this.orbits.stepMs)
      : this.orbits.stepMs;
    if (this.tick && running && this.interval !== interval) {
      this.tick.cancel();
      this.tick = null;
    }
    this.interval = interval;
    if (!running) {
      if (this.tick) {
        this.tick.cancel();
        this.tick = null;
        // A final moving frame may have reused input just as a status changed.
        if (this.mode === 'atlas') cx.notify();
      }
    } else if (!this.tick)
      this.tick = cx.timer.every(interval, (tick) => {
        if (isWindowVisible() && !this.frozen) tick.notify();
      });
  }
  close() {
    this.atlas.galaxies.close();
    this.minimap.close();
    this.tick?.cancel();
    this.cameras.atlas.stop();
    this.cameras.tree.stop();
  }
  enter(tab: 'tree' | 'universe', selection?: SelectionTarget) {
    const mode = tab === 'tree' ? 'tree' : 'atlas';
    if (this.mode === mode) return;
    this.cameras[this.mode === 'tree' ? 'tree' : 'atlas'].stop();
    this.mode = mode;
    this.frozen = null;
    this.marked = undefined;
    const target = selection && selection.kind !== 'none' ? selection : this.chosen;
    this.reveal =
      target.kind === 'body' || target.kind === 'system' || target.kind === 'machine'
        ? target
        : null;
    this.chosen = this.reveal ?? { kind: 'none' };
  }
  /**
   * The whole map with no card open, as the navigation shows it. It starts at the place one leaves,
   * which stays marked; without motion, or without such a place, it is whole at once.
   */
  showWhole(left: NavState, cx: Context) {
    const { tab } = left.camera;
    // A button of the tree has opened the map at its place already, with the card.
    if (tab === 'tree' && this.mode === 'atlas') return;
    const from = this.placeOf(left);
    const camera = this.cameras.atlas;
    const isOpen = tab === 'universe' && this.mode === 'atlas';
    this.chosen = { kind: 'none' };
    if (isOpen && this.animated) {
      // A place the next drawing still moves to comes first.
      if (this.reveal === null) camera.reset(cx);
      else camera.wholeNext();
      return;
    }
    this.reveal = this.animated ? from : null;
    camera.refit();
    if (this.reveal !== null) camera.wholeNext();
    if (isOpen) return;
    this.cameras.tree.stop();
    this.mode = 'atlas';
    this.frozen = null;
    this.marked = from ?? undefined;
  }
  private placeOf({ camera, selection }: NavState): SelectionTarget | null {
    const { tab, planetId, systemId, machineId } = cameraFields(camera);
    if (planetId !== null) return { kind: 'body', bodyId: planetId };
    if (systemId !== null) return { kind: 'system', systemId };
    if (machineId !== null) return { kind: 'machine', machineId };
    const chosen = selection.kind === 'none' ? this.chosen : selection;
    return tab === 'tree' && keyFor(chosen) ? chosen : null;
  }
  private readonly mapOrigins = new WeakMap<
    object,
    {
      readonly chosen: SelectionTarget;
      readonly marked?: SelectionTarget | undefined;
      readonly place?: MapPlace;
      /** The tree was on its way to the whole, which is what Back shows. */
      readonly isTreeWhole?: boolean;
    }
  >();
  // Navigation records the scale. Remember whether that scale was drawn as a map, and its place.
  restoreMap(prev: NavState, next: NavState, action: NavAction, index: SnapshotIndex) {
    this.rings.visit(next.camera);
    const entry = next.history.at(-1);
    if (prev.camera.tab === 'tree' && next.camera.tab !== 'tree') {
      const { tree } = this.cameras;
      if (entry && entry !== prev.history.at(-1) && action.type !== 'back')
        this.mapOrigins.set(entry, { chosen: this.chosen, isTreeWhole: tree.place.isWhole });
      this.tree.leave();
      tree.stop();
    }
    const last = prev.history.at(-1);
    if (
      next.camera.tab === 'tree' &&
      last?.camera.tab === 'tree' &&
      next.history.length < prev.history.length
    ) {
      this.cameras.atlas.stop();
      this.mode = 'tree';
      this.reveal = null;
      this.marked = undefined;
      const origin = this.mapOrigins.get(last);
      this.chosen = chosenAfterSteps(prev, origin?.chosen ?? { kind: 'none' });
      if (origin?.isTreeWhole) this.cameras.tree.refit();
      return true;
    }
    if (
      this.mode === 'atlas' &&
      prev.camera.tab === 'universe' &&
      entry &&
      entry !== prev.history.at(-1) &&
      action.type !== 'back'
    )
      this.mapOrigins.set(entry, {
        chosen: this.chosen,
        marked: this.marked,
        place: this.cameras.atlas.place,
      });
    if (action.type !== 'back' || !last || next.history.length >= prev.history.length) return false;
    const origin = this.mapOrigins.get(last);
    if (!origin) return false;
    this.mode = 'atlas';
    this.reveal = null;
    this.marked = origin.marked;
    const chosen = chosenAfterSteps(prev, origin.chosen);
    this.chosen = isListed(chosen, index) ? chosen : { kind: 'none' };
    if (origin.place) this.cameras.atlas.returnTo(origin.place);
    return true;
  }
  returnToUniverse(snapshot: SimianSpaceSnapshot) {
    if (this.mode !== 'atlas' || !this.prepared) return;
    const repacked = this.atlas.prepare(snapshot, true);
    this.requested = snapshot;
    this.prepared = snapshot;
    if (repacked) {
      const { atlas } = this.cameras;
      const { isGoingWhole } = atlas;
      atlas.refit();
      if (isGoingWhole) atlas.wholeNext();
      this.reveal ??= this.chosen.kind === 'none' ? null : this.chosen;
    }
  }
  cards() {
    // The second press of a double click still holds the map, and its release comes too late.
    this.cameras.atlas.stop();
    this.marked = undefined;
    this.mode = 'cards';
    this.frozen = null;
  }
  render(
    props: UniverseCanvasProps & {
      placeHandlers: PlaceHandlers;
      miniFocus?: string | null;
      /** A band that stands above the switch and takes its height from the scene. */
      band?: { readonly node: NativeElement; readonly height: number } | undefined;
    },
  ) {
    const mode = this.mode;
    for (const machine of props.snapshot.machines) {
      if (!this.machineSlots.has(machine.id))
        this.machineSlots.set(machine.id, this.machineSlots.size);
    }
    const selection = props.selection.kind === 'none' ? this.chosen : props.selection;
    this.orbits.prune(props.index.bodyById);
    this.rings.prune(props.index.bodyById);
    const camera = this.cameras[mode === 'tree' ? 'tree' : 'atlas'];
    const available = props.canvasWidth - (props.overlayWidth ?? 0);
    const onPlanet = mode === 'cards' && props.scale === 'planet';
    const mapped = showsSmallMap(props.index, available, onPlanet ? props.planetId : undefined);
    const reserve =
      mode === 'cards' && mapped && this.atlas.geography.sites.size
        ? miniSize(available, mode).height + 64
        : 0;
    const body = props.canvasHeight - (props.band?.height ?? 0);
    // Under a band the minimap folds into a button where it would cut off the cards.
    // On a planet's own screen it stands under the facts, or folds where they need the room.
    const place = onPlanet && reserve > 0 ? planetMapPlace(props.canvasWidth, body) : null;
    const folded = onPlanet
      ? reserve > 0 && place === null
      : props.band !== undefined && reserve > 0 && body - reserve < CARD_ROOM_H;
    const footer = folded || onPlanet ? 0 : reserve;
    const toolbar = mode === 'cards' && (props.scale === 'system' || onPlanet) ? 0 : TOOLBAR_H;
    const canvasHeight = Math.max(1, body - toolbar - footer);
    camera.resize(
      props.canvasWidth,
      canvasHeight,
      selection.kind !== 'none',
      props.railWidth,
      props.overlayWidth,
    );
    camera.reduced = props.reducedMotion;
    if (props.reducedMotion && mode === 'atlas' && camera.isGoingWhole) {
      camera.refit();
      this.reveal = null;
    }
    if (mode === 'tree') camera.fitInset = mapped ? miniCorner(available, mode) : null;
    this.requested = props.snapshot;
    const change = (next: Projection, cx: Context, target?: SelectionTarget) => {
      if (next === mode) return;
      if (next === 'tree' || mode === 'tree') {
        const tab = next === 'tree' ? 'tree' : 'universe';
        this.enter(tab, target ?? selection);
        this.switchTab(tab, cx);
        return;
      }
      camera.stop();
      this.marked = undefined;
      this.mode = next;
      this.frozen = null;
      const dest = target ?? selection;
      this.reveal =
        next === 'cards' || dest.kind === 'none' || dest.kind === 'exchange' ? null : dest;
      this.chosen = this.reveal ?? { kind: 'none' };
      if (props.selection.kind !== 'none') this.select({ kind: 'none' }, cx);
      cx.notify();
    };
    this.scene = [
      mode,
      props.scale,
      props.planetId,
      props.systemId,
      props.canvasWidth,
      props.canvasHeight,
    ].join('/');
    const pictures =
      onPlanet && props.planetId !== null
        ? this.pictures(props.t, 'planet', { kind: 'body', bodyId: props.planetId })
        : this.pictures(props.t, mode, selection);
    let frozenVisible = false;
    const select = (target: SelectionTarget, cx: Context) => {
      // A release on a map that has just been left.
      if (this.mode !== mode) return;
      this.chosen = target;
      this.marked = undefined;
      if (target.kind === 'exchange' || (mode === 'tree' && target.kind === 'body'))
        this.select(target, cx);
      else if (props.selection.kind !== 'none') this.select({ kind: 'none' }, cx);
      else cx.notify();
    };
    // No function in here names `p`: the engine would free `p` only in a clean-up.
    const p = {
      ...props,
      canvasHeight,
      camera,
      planet: pictures.planet,
      orbitPhase: pictures.phase,
      glideMs: pictures.glideMs,
      motionTime: this.time,
      animate: () => {
        this.motion = true;
      },
      hoveredMessage: this.frozen,
      railBottom: this.mapRail.bottom - TOOLBAR_H,
      overRail: this.mapRail.over,
      visibleMessage: (id: string) => {
        if (id === this.frozen) frozenVisible = true;
      },
      freeze: (id: string, over: boolean) => {
        if (over) this.frozen = id;
        else if (this.frozen === id) this.frozen = null;
      },
      reveal: this.reveal,
      selection,
      marked: this.marked,
      clickSky: (cx: Context) => {
        if (this.marked === undefined) return;
        this.marked = undefined;
        cx.notify();
      },
      machineSlots: this.machineSlots,
      select,
      pressPlace: (target: SelectionTarget, clickCount: number, cx: Context) =>
        props.placeHandlers.onPressPlace(target, clickCount, () => select(target, cx), cx),
      enterPlace: props.placeHandlers.onEnterPlace,
      showOther: (target: SelectionTarget, cx: Context) => {
        if (this.mode === mode) change(mode === 'tree' ? 'atlas' : 'tree', cx, target);
      },
      terminalAction:
        props.terminalAction ?? (() => ({ available: false, reason: 'Live terminal unavailable' })),
      openTerminal: props.openTerminal ?? (() => {}),
      focusAction:
        props.focusAction ?? (() => ({ available: false, reason: 'Live terminal unavailable' })),
      focusAgent: props.focusAgent ?? (() => {}),
    };
    if (mode === 'tree' && this.fitTree) {
      // Consume Tree's first-visit framing so the explicit fit wins.
      this.tree.geography.initialFocus(p.index, p.canvasWidth, canvasHeight);
      this.fitTree = false;
    }
    const fit = (tab: 'tree' | 'universe', cx: Context) => {
      this.fitTree = tab === 'tree' && mode !== 'tree';
      this.switchTab(tab, cx);
      // The map shows itself as a whole, as by the navigation.
      if (tab === 'universe') return;
      this.enter(tab);
      this.chosen = { kind: 'none' };
      this.reveal = null;
      if (props.selection.kind !== 'none' && mode === 'tree') this.select({ kind: 'none' }, cx);
      const { tree } = this.cameras;
      if (mode === 'tree') tree.reset(cx);
      else {
        tree.stop();
        tree.initialized = false;
      }
      cx.notify();
    };
    const drawMinimap = () => {
      // The small map floats only over open sky: without room beside the panel it steps aside.
      const covered =
        mode === 'atlas' &&
        this.atlas.inspecting &&
        available < INSPECT_EDGE + INSPECT_W + MINI_ROOM_W + miniSize(available, mode).width;
      return this.minimap.render(
        p,
        mode,
        this.atlas.geography,
        this.tree.geography,
        props.miniFocus ?? null,
        fit,
        folded || covered,
        place ?? undefined,
      );
    };
    const scene =
      mode === 'cards'
        ? renderUniverseCanvas({
            ...props,
            planetScreen:
              props.planetScreen && place !== null
                ? { ...props.planetScreen, map: drawMinimap() }
                : props.planetScreen,
            canvasHeight,
            pictures,
            machineSlots: this.machineSlots,
            places: folded
              ? { open: this.minimap.opened, show: (cx: Context) => this.minimap.show(cx) }
              : undefined,
          })
        : mode === 'tree'
          ? this.tree.render(p, props.handlers)
          : this.atlas.render(p);
    if (mode !== 'atlas' || this.prepared === props.snapshot) this.reveal = null;
    if (!frozenVisible) this.frozen = null;
    const toolbarStage = spatialStage(
      p,
      camera,
      mode,
      change,
      scene,
      mode === 'tree' ? this.tree.controls(p) : undefined,
    );
    const stage = props.band
      ? v_flex().size_full().child(props.band.node).child(toolbarStage.flex_1().min_h(0).w_full())
      : toolbarStage;
    // Drawn after the scene, whose layout it reads, unless it stands inside that scene.
    const mini = place === null && mapped ? drawMinimap() : null;
    return mini
      ? div()
          .relative()
          .size_full()
          .child(
            footer ? div().absolute().left(0).right(0).top(0).bottom(footer).child(stage) : stage,
          )
          .child(
            // A press on the small map is none on the map that lies under it.
            mini.on_mouse_down('left', (event, cx) => {
              this.press(event, cx);
              cx.stop_propagation();
            }),
          )
      : stage;
  }
}

function isListed(target: SelectionTarget, index: SnapshotIndex): boolean {
  switch (target.kind) {
    case 'machine':
      return index.machineById.has(target.machineId);
    case 'system':
      return index.systemById.has(target.systemId);
    case 'body':
      return index.bodyById.has(target.bodyId);
    default:
      return true;
  }
}
