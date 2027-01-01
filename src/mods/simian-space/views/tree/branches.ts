import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../model/types.ts';

export const TREE_MIN_ZOOM = 0.48;
/** Room at the left and right edges where the tree is as wide as the page, or wider. */
const EDGE = 4;

import {
  type Branch,
  DOUBLE_WIDTH,
  type Forest,
  type TreeLayout,
  treeLayouts,
} from '../../model/tree-layout.ts';

export type { Branch, Forest } from '../../model/tree-layout.ts';
/** Expansion belongs to one Tree instance. Folding a machine preserves its systems' choices. */
export class Branches {
  style: TreeLayout | undefined;
  private cache: {
    portrait: boolean;
    index: SnapshotIndex;
    style: TreeLayout;
    forest: Forest;
  } | null = null;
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
    const style = this.style ?? (width >= DOUBLE_WIDTH ? 'staggered' : 'flat');
    const portrait = style === 'radial' && width < 860;
    if (
      this.cache?.index === index &&
      this.cache.style === style &&
      this.cache.portrait === portrait
    )
      return this.cache.forest;
    const forest = treeLayouts[style]({
      portrait,
      index,
      machines: this.machines,
      opened: this.systems,
    });
    this.cache = { portrait, index, style, forest };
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
  if (forest.polar) return;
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
    fit >= 0.65
      ? fit
      : Math.max(TREE_MIN_ZOOM, Math.min(1, (width - 2 * EDGE) / forest.expandedWidth));
  const center = (room: number, extent: number, focus: number) => {
    const spare = room - extent * zoom;
    return spare >= 0 ? spare / 2 : Math.max(spare, Math.min(0, room / 2 - focus * zoom));
  };
  const x = center(width, forest.expandedWidth, node.x + node.w / 2);
  return {
    x: forest.polar ? x : wholeColumn(forest, node, x, zoom),
    y: center(height, forest.height, node.y),
    zoom,
  };
}

// A column cut by the left edge has no names to read: the view begins with the next whole one.
function wholeColumn(forest: Forest, node: Branch, x: number, zoom: number): number {
  const columns = forest.roots.flatMap((root) => [
    root,
    ...root.children.flatMap((system) => [system, ...system.children]),
  ]);
  const isCut = columns.some((item) => x + item.x * zoom < 0 && x + (item.x + item.w) * zoom > 0);
  if (!isCut) return x;
  const first = Math.min(
    node.x,
    ...columns.filter((item) => x + item.x * zoom >= 0).map((item) => item.x),
  );
  return EDGE - first * zoom;
}
