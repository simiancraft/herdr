import type { Context } from 'gpui-kit';
import type { SelectionTarget } from '../model/types.ts';
import { TreeView } from '../views/tree/index.ts';
import { renderUniverseCanvas } from '../views/universe/index.ts';
import { makePlanet, type Projection, spatialStage } from '../views/universe/spatial-stage.ts';
import type { UniverseCanvasProps } from '../views/universe/types.ts';
import type { AgentWorlds } from './agent-worlds.ts';
import { MapCamera } from './spatial-camera.ts';

export class Explorer {
  private tree = new TreeView();
  private readonly camera = new MapCamera();
  private chosen: SelectionTarget = { kind: 'none' };
  private mode: Projection = 'cards';
  private reveal: SelectionTarget | null = null;
  private readonly worlds: AgentWorlds;
  private readonly select: (target: SelectionTarget, cx: Context) => void;
  constructor(worlds: AgentWorlds, select: (target: SelectionTarget, cx: Context) => void) {
    this.worlds = worlds;
    this.select = select;
  }
  resetData() {
    this.chosen = { kind: 'none' };
    this.reveal = null;
    this.tree = new TreeView();
    this.camera.stop();
    this.camera.initialized = false;
  }
  close() {
    this.camera.stop();
  }
  isTree() {
    return this.mode === 'tree';
  }
  cards() {
    this.mode = 'cards';
    this.camera.stop();
  }
  render(props: UniverseCanvasProps) {
    const { camera, mode } = this;
    const canvasHeight = Math.max(1, props.canvasHeight - 40);
    camera.resize(props.canvasWidth, canvasHeight);
    camera.reduced = props.reducedMotion;
    const change = (next: Projection, cx: Context) => {
      if (next === mode) return;
      camera.stop();
      this.mode = next;
      if (next === 'tree') {
        this.worlds.prepare(cx);
        this.reveal =
          props.selection.kind !== 'none'
            ? props.selection
            : props.planetId
              ? { kind: 'body', bodyId: props.planetId }
              : props.systemId
                ? { kind: 'system', systemId: props.systemId }
                : props.machineId
                  ? { kind: 'machine', machineId: props.machineId }
                  : null;
        if (this.reveal) this.chosen = this.reveal;
      }
      if (props.selection.kind !== 'none') this.select({ kind: 'none' }, cx);
      cx.notify();
    };
    const p = {
      ...props,
      canvasHeight,
      camera,
      planet: makePlanet(this.worlds, props.t, mode, !props.reducedMotion),
      orbitPhase: () => 0,
      motionTime: 0,
      animate: () => {},
      freeze: () => {},
      reveal: this.reveal,
      selection: props.selection.kind === 'none' ? this.chosen : props.selection,
      select: (target: SelectionTarget, cx: Context) => {
        this.chosen = target;
        if (target.kind === 'body') this.select(target, cx);
        else if (props.selection.kind !== 'none') this.select({ kind: 'none' }, cx);
        else cx.notify();
      },
      showOther: (target: SelectionTarget, cx: Context) => {
        change('cards', cx);
        if (target.kind === 'body')
          props.handlers.onZoomPlanet(
            props.index.bodyById.get(target.bodyId)?.rootPlanetId ?? target.bodyId,
            cx,
          );
        if (target.kind === 'system') props.handlers.onZoomSystem(target.systemId, cx);
        if (target.kind === 'machine') props.handlers.onZoomMachine(target.machineId, cx);
      },
      canPeek: () => false,
      peek: () => {},
    };
    const scene =
      mode === 'cards' ? renderUniverseCanvas({ ...props, canvasHeight }) : this.tree.render(p);
    this.reveal = null;
    return spatialStage(p, camera, mode, change, scene);
  }
}
