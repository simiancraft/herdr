import { v_flex } from 'gpui-base';
import type { Context, MouseButtonEvent, NativeElement, Task } from 'gpui-kit';
import { isWindowVisible } from '../io/herdr.ts';
import { MoonRings } from '../model/body/moon-rings.ts';
import { OrbitPhases } from '../model/body/orbit-rate.ts';
import type { InSight } from '../model/in-sight.ts';
import {
  cameraFields,
  chosenAfterSteps,
  type NavAction,
  type NavState,
} from '../model/nav/state.ts';
import { type WayIn, wayInto } from '../model/nav/way-in.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type {
  Body,
  Machine,
  SelectionTarget,
  SimianSpaceSnapshot,
  TopTab,
} from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';
import type { PlaceHandlers } from '../views/atlas/door.ts';
import { AtlasView } from '../views/atlas/index.ts';
import { keyFor } from '../views/atlas/positions.ts';
import type { MapRail } from '../views/shell/types.ts';
import { TreeView } from '../views/tree/index.ts';
import { renderUniverseCanvas } from '../views/universe/index.ts';
import { makePlanet, type Projection, spatialStage } from '../views/universe/spatial-stage.ts';
import type { UniverseCanvasProps } from '../views/universe/types.ts';
import type { AgentWorlds } from './agent-worlds.ts';
import { Minimap, type MinimapInput, type MinimapZones, type Scene } from './minimap.ts';
import { RailOnMap } from './rail-on-map.ts';
import { MapCamera, type MapPlace } from './spatial-camera.ts';
import type { WholeWindow } from './whole-window.ts';

type ExplorerTarget = Extract<
  SelectionTarget,
  { kind: 'body' | 'machine' | 'system' | 'exchange' | 'none' }
>;

type SmallMapInput = Pick<
  MinimapInput,
  't' | 'index' | 'focus' | 'isFolded' | 'size' | 'listRoom'
> & { readonly snapshot: SimianSpaceSnapshot; readonly selection: SelectionTarget };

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

const TOOLBAR_H = 40;
/** Messages go along with the steps of the orbits; without any, they set out anew this often. */
const MESSAGE_STEP_MS = 250;

export class Explorer {
  private readonly machineSlots = new Map<string, number>();
  readonly minimap: Minimap;
  private tree = new TreeView();
  private atlas = new AtlasView();
  private readonly cameras = { tree: new MapCamera(undefined, true), atlas: new MapCamera() };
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
  /** What this frame shows of the places; null on a screen without any. */
  private seen: (Scene & Parameters<AtlasView['render']>[0]) | null = null;
  private tick: Task | null = null;
  private now = 0;
  private time = 0;
  private previous = 0;
  private frozen: string | null = null;
  /** Whether the column of a message was open at the last frame. */
  private isMessageOpen = false;
  private fitTree = false;
  private motion = false;
  private animated = false;
  private readonly worlds: AgentWorlds;
  private readonly select: (target: ExplorerTarget, cx: Context) => void;
  private readonly switchTab: (tab: 'tree' | 'universe', cx: Context) => void;
  /** What the screen does at every press, for those that go no further. */
  readonly press: (event: MouseButtonEvent, cx: Context) => void;
  private readonly mapRail: RailOnMap;
  constructor(
    worlds: AgentWorlds,
    select: (target: ExplorerTarget, cx: Context) => void,
    switchTab: (tab: 'tree' | 'universe', cx: Context) => void,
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
    this.mapRail.leave();
    return undefined;
  }
  private readonly endPress = (): boolean => {
    const wasFrozen = this.frozen !== null;
    this.frozen = null;
    return wasFrozen;
  };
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
    this.minimap.reset();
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
  /** Before any part of a frame is drawn, on every screen. */
  begin(reduced: boolean, machines: readonly Machine[]) {
    for (const { id } of machines)
      if (!this.machineSlots.has(id)) this.machineSlots.set(id, this.machineSlots.size);
    // Nobody says that the pointer has left what is no longer drawn.
    if (this.seen === null) this.frozen = null;
    this.lastScene = this.scene;
    this.scene = '';
    this.motion = false;
    this.orbits.begin();
    this.seen = null;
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
      const sites = this.atlas.geography.sites;
      this.atlas.prepare(this.requested);
      this.prepared = this.requested;
      // Screens without places show of it only where the places are.
      if (this.seen !== null || sites !== this.atlas.geography.sites) cx.notify();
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
    camera.corner = null;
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
      /** A band that stands above the switch and takes its height from the scene. */
      band?: { readonly node: NativeElement; readonly height: number } | undefined;
    },
  ) {
    const mode = this.mode;
    const selection = props.selection.kind === 'none' ? this.chosen : props.selection;
    this.orbits.prune(props.index.bodyById);
    this.rings.prune(props.index.bodyById);
    const camera = this.cameras[mode === 'tree' ? 'tree' : 'atlas'];
    const onPlanet = mode === 'cards' && props.scale === 'planet';
    const body = props.canvasHeight - (props.band?.height ?? 0);
    const toolbar = mode === 'cards' && (props.scale === 'system' || onPlanet) ? 0 : TOOLBAR_H;
    const canvasHeight = Math.max(1, body - toolbar);
    camera.resize(
      props.canvasWidth,
      canvasHeight,
      selection.kind !== 'none',
      props.railWidth,
      props.overlayWidth,
    );
    camera.reduced = props.reducedMotion;
    const corner =
      mode === 'atlas' ? this.atlas.cornerFor({ ...props, canvasHeight }, selection) : null;
    camera.corner = corner && {
      width: props.canvasWidth - corner.left,
      height: canvasHeight - corner.top,
    };
    if (props.reducedMotion && mode === 'atlas' && camera.isGoingWhole) {
      camera.refit();
      this.reveal = null;
    }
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
    const isMessageOpen = props.selection.kind === 'exchange';
    if (isMessageOpen !== this.isMessageOpen) this.frozen = null;
    this.isMessageOpen = isMessageOpen;
    const select = (target: SelectionTarget, cx: Context) => {
      // A release on a map that has just been left.
      if (this.mode !== mode) return;
      const isOther = keyFor(target) !== keyFor(selection);
      // A message is chosen for as long as its column is open.
      this.chosen = target.kind === 'exchange' ? { kind: 'none' } : target;
      this.marked = undefined;
      if (mode === 'atlas') {
        if (isOther) this.stepAside(target, cx);
        else camera.resume(cx);
      }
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
      smallMapTop: canvasHeight - (props.smallMapReach ?? 0),
      overRail: this.mapRail.over,
      visibleMessage: (id: string) => {
        if (id === this.frozen) frozenVisible = true;
      },
      freeze: (id: string, over: boolean) => {
        if (over) this.frozen = id;
        else if (this.frozen === id) this.frozen = null;
      },
      endPress: this.endPress,
      reveal: this.reveal,
      selection,
      marked: this.marked,
      clickSky: (cx: Context) => {
        if (props.selection.kind === 'exchange') this.select({ kind: 'none' }, cx);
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
    this.seen = { ...p, mode };
    const scene =
      mode === 'cards'
        ? renderUniverseCanvas({
            ...props,
            canvasHeight,
            pictures,
            machineSlots: this.machineSlots,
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
    return stage;
  }

  /** The small map for the rail of this frame, whose screen is drawn by now. */
  smallMap(input: SmallMapInput): MinimapZones {
    this.requested = input.snapshot;
    const zones = this.minimap.render({
      ...input,
      scene: this.seen,
      atlas: this.atlas.geography,
      tree: this.tree.geography,
      slots: this.machineSlots,
      fit: (tab, cx) => this.fitWhole(tab, input.selection, cx),
      goTo: (target, cx) => this.goTo(target, input.selection, cx),
    });
    if (zones.beside === null) this.mapRail.leave('beside');
    return zones;
  }

  private fitWhole(tab: 'tree' | 'universe', selection: SelectionTarget, cx: Context): void {
    const isTree = this.mode === 'tree';
    this.fitTree = tab === 'tree' && !isTree;
    this.switchTab(tab, cx);
    // The map shows itself as a whole, as by the navigation.
    if (tab === 'universe') return;
    this.enter(tab);
    this.chosen = { kind: 'none' };
    this.reveal = null;
    if (selection.kind !== 'none' && isTree) this.select({ kind: 'none' }, cx);
    const { tree } = this.cameras;
    if (isTree) tree.reset(cx);
    else {
      tree.stop();
      tree.initialized = false;
    }
    cx.notify();
  }

  /** The map makes room for the panel of what is chosen now, once; where it then goes is free. */
  private stepAside(target: SelectionTarget, cx: Context): void {
    const { seen } = this;
    const { atlas } = this.cameras;
    if (seen === null) return;
    const { x, y, zoom } = atlas.goal;
    const step = this.atlas.stepFor(seen, target, { x, y, zoom }, atlas.isOnWay);
    if (step) atlas.set(x + step.x, y + step.y, zoom, cx);
    else atlas.rest();
  }

  /** To a place of the map from a screen that has none. */
  private goTo(target: SelectionTarget, selection: SelectionTarget, cx: Context): void {
    if (selection.kind !== 'none') this.select({ kind: 'none' }, cx);
    this.switchTab('universe', cx);
    this.chosen = target;
    this.marked = undefined;
    this.reveal = target;
    cx.notify();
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
