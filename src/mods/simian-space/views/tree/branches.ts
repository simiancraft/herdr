import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, Machine, SelectionTarget, System } from '../../model/types.ts';

export const TREE_MIN_ZOOM = 0.48;
const MACHINE = { w: 200, h: 64 };
const SYSTEM = { w: 214, h: 64 };
const PLANET = { w: 258, h: 88 };
const GAP = 36;
const MACHINE_GAP = 44;
const SYSTEM_GAP = 26;
const PITCH = PLANET.h + 10;
const SYSTEM_X = MACHINE.w + GAP;
const PLANET_X = SYSTEM_X + SYSTEM.w + GAP;
const SECOND_X = PLANET_X + PLANET.w + GAP;
const DOUBLE_WIDTH = SECOND_X + PLANET.w;

type Entity =
  | { kind: 'machine'; value: Machine }
  | { kind: 'system'; value: System }
  | { kind: 'body'; value: Body };

export type Branch = Entity & {
  key: string;
  target: SelectionTarget;
  /** Left edge and natural vertical center in unscaled canvas coordinates. */
  x: number;
  y: number;
  /** Displayed center after sliding the parent along its rail. */
  center: number;
  w: number;
  h: number;
  span: number;
  alertY?: number;
  count: number;
  children: Branch[];
};

export interface Forest {
  roots: Branch[];
  width: number;
  /** Leave room for an unfolding system without moving its arrow sideways. */
  expandedWidth: number;
  height: number;
}

/** Expansion belongs to one Tree instance. Folding a machine preserves its systems' choices. */
export class Branches {
  private cache: { index: SnapshotIndex; stagger: boolean; forest: Forest } | null = null;
  private readonly machines = new Set<string>();
  private readonly systems = new Set<string>();
  private started = false;

  initialFocus(index: SnapshotIndex, width: number, height: number): SelectionTarget | null {
    if (this.started) return null;
    const first = index.machineById.values().next().value;
    if (!first) return null;
    // A live snapshot can report the machines before it reports the agents.
    if (!index.orderedBodies.length) {
      for (const id of index.machineById.keys()) this.machines.add(id);
      return null;
    }
    this.started = true;
    const root = { kind: 'machine', machineId: first.id } as const;
    for (const id of index.machineById.keys()) this.machines.add(id);
    for (const id of index.systemById.keys()) this.systems.add(id);
    this.cache = null;
    const all = this.layout(index, width);
    if (Math.min(width / all.width, height / all.height) >= 0.65) return root;

    this.systems.clear();
    this.cache = null;
    let focus: Body | undefined;
    for (const body of index.orderedBodies) {
      if ((body.status !== 'blocked' && body.status !== 'error') || isHostUnavailable(body, index))
        continue;
      this.reveal({ kind: 'body', bodyId: body.rootPlanetId }, index);
      if (!focus || (focus.status !== 'blocked' && body.status === 'blocked')) focus = body;
    }
    return focus ? { kind: 'body', bodyId: focus.rootPlanetId } : root;
  }

  toggle(node: Branch) {
    if (!node.count) return;
    this.started = true;
    this.cache = null;
    const keys = node.kind === 'machine' ? this.machines : this.systems;
    if (!keys.delete(node.value.id)) keys.add(node.value.id);
  }

  reveal(target: SelectionTarget, index: SnapshotIndex) {
    this.cache = null;
    const body = target.kind === 'body' ? index.bodyById.get(target.bodyId) : undefined;
    const systemId = target.kind === 'system' ? target.systemId : body?.systemId;
    const system = systemId ? index.systemById.get(systemId) : undefined;
    if (system) {
      this.machines.add(system.machineId);
      this.systems.add(system.id);
    } else if (target.kind === 'machine') {
      this.machines.add(target.machineId);
    }
  }

  layout(index: SnapshotIndex, width: number): Forest {
    const stagger = width >= DOUBLE_WIDTH;
    if (this.cache?.index === index && this.cache.stagger === stagger) return this.cache.forest;
    const failed = new Set(index.attention.failed.map((body) => body.rootPlanetId));
    const roots: Branch[] = [];
    let bottom = 0;
    let right = MACHINE.w;
    let expandedWidth = MACHINE.w;
    for (const machine of index.machineById.values()) {
      const systems = index.systemsByMachine.get(machine.id) ?? [];
      const top = roots.length ? bottom + MACHINE_GAP : 0;
      const root = branch({ kind: 'machine', value: machine }, MACHINE, systems.length, 0, top);
      roots.push(root);
      bottom = top + MACHINE.h;
      if (!this.machines.has(machine.id)) continue;
      for (const system of systems) {
        const peers = index.peersBySystem.get(system.id) ?? [];
        const start = root.children.length ? bottom + SYSTEM_GAP : top;
        const family = branch(
          { kind: 'system', value: system },
          SYSTEM,
          peers.length,
          SYSTEM_X,
          start,
        );
        root.children.push(family);
        bottom = start + SYSTEM.h;
        right = Math.max(right, SYSTEM_X + SYSTEM.w);
        if (peers.length)
          expandedWidth = Math.max(
            expandedWidth,
            stagger && peers.length > 1 ? DOUBLE_WIDTH : PLANET_X + PLANET.w,
          );
        if (!this.systems.has(system.id)) continue;
        let failure: number | undefined;
        for (const [i, body] of peers.entries()) {
          // Half a pitch places each far connector in the gap between two near cards.
          const x = stagger && i % 2 ? SECOND_X : PLANET_X;
          const y = start + i * (stagger ? PITCH / 2 : PITCH);
          const agent = branch({ kind: 'body', value: body }, PLANET, 0, x, y);
          family.children.push(agent);
          bottom = y + PLANET.h;
          right = Math.max(right, x + PLANET.w);
          if (body.status === 'blocked' || index.helperSummaryByBody.get(body.id)?.blocked.length)
            family.alertY ??= agent.y;
          if (failed.has(body.rootPlanetId)) failure ??= agent.y;
        }
        if (family.alertY === undefined && failure !== undefined) family.alertY = failure;
        centerBranch(family, start, bottom);
      }
      centerBranch(root, top, bottom);
    }
    const forest = {
      roots,
      width: right,
      expandedWidth: Math.max(right, expandedWidth),
      height: bottom,
    };
    this.cache = { index, stagger, forest };
    return forest;
  }
}

/** Slide systems first so the machine is bounded by the actual ends of its rail. */
export function slideParents(
  forest: Forest,
  top: number,
  bottom: number,
  inset: number,
  pinned?: string,
) {
  function slide(node: Branch) {
    const first = node.children[0];
    const last = node.children.at(-1);
    if (!(first && last)) return;
    const margin = Math.min((bottom - top) / 2, node.h / 2 + inset);
    const visible =
      node.key === pinned ? node.y : Math.max(top + margin, Math.min(bottom - margin, node.y));
    node.center = Math.max(first.center, Math.min(last.center, visible));
  }
  for (const root of forest.roots) {
    for (const system of root.children) slide(system);
    slide(root);
  }
}

export function jumpCenter(node: Branch, visibleHeight: number): number {
  return node.span > visibleHeight ? (node.alertY ?? node.y) : node.y;
}

/** A moon is anchored to the planet where it is drawn, including cross-machine helpers. */
export function pathFor(forest: Forest, target: SelectionTarget, index: SnapshotIndex): Branch[] {
  const body = target.kind === 'body' ? index.bodyById.get(target.bodyId) : undefined;
  const systemId = target.kind === 'system' ? target.systemId : body?.systemId;
  const machineId =
    target.kind === 'machine'
      ? target.machineId
      : systemId
        ? index.systemById.get(systemId)?.machineId
        : undefined;
  const machine = forest.roots.find((node) => node.value.id === machineId);
  if (!machine) return [];
  const system = machine.children.find((node) => node.value.id === systemId);
  if (!system) return [machine];
  const planet = system.children.find((node) => node.value.id === body?.rootPlanetId);
  return planet ? [machine, system, planet] : [machine, system];
}

export function frameFor(forest: Forest, node: Branch, width: number, height: number) {
  const fit = Math.min(1, width / forest.expandedWidth, height / forest.height);
  const zoom =
    fit >= 0.65 ? fit : Math.max(TREE_MIN_ZOOM, Math.min(1, width / forest.expandedWidth));
  const center = (room: number, extent: number, focus: number) => {
    const spare = room - extent * zoom;
    return spare >= 0 ? spare / 2 : Math.max(spare, Math.min(0, room / 2 - focus * zoom));
  };
  return {
    x: center(width, forest.expandedWidth, node.x + node.w / 2),
    y: center(height, forest.height, node.y),
    zoom,
  };
}

function branch(
  entity: Entity,
  size: { w: number; h: number },
  count: number,
  x: number,
  top: number,
): Branch {
  const id = entity.value.id;
  const target: SelectionTarget =
    entity.kind === 'machine'
      ? { kind: 'machine', machineId: id }
      : entity.kind === 'system'
        ? { kind: 'system', systemId: id }
        : { kind: 'body', bodyId: id };
  const y = top + size.h / 2;
  return {
    ...entity,
    ...size,
    key: `tree-${entity.kind}-${id}`,
    target,
    x,
    y,
    center: y,
    span: size.h,
    count,
    children: [],
  };
}

function centerBranch(node: Branch, top: number, bottom: number) {
  node.span = bottom - top;
  node.y = node.center = (top + bottom) / 2;
}
