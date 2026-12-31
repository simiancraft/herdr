import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, Machine, SelectionTarget, System } from '../../model/types.ts';

export const TREE_MIN_ZOOM = 0.48;
const GAP = 22;
const ROW_GAP = 52;
const MACHINE = { w: 274, h: 106 };
const SYSTEM = { w: 252, h: 86 };
const PLANET = { w: 230, h: 292 };

type Entity =
  | { kind: 'machine'; value: Machine }
  | { kind: 'system'; value: System }
  | { kind: 'body'; value: Body };

export type Branch = Entity & {
  key: string;
  target: SelectionTarget;
  /** Horizontal center and top edge in unscaled canvas coordinates. */
  x: number;
  y: number;
  w: number;
  h: number;
  span: number;
  alertX?: number;
  count: number;
  children: Branch[];
};

export interface Forest {
  roots: Branch[];
  width: number;
  height: number;
}

/** Expansion belongs to one Tree instance. Folding a machine preserves its systems' choices. */
export class Branches {
  private cache: { index: SnapshotIndex; forest: Forest } | null = null;
  private readonly machines = new Set<string>();
  private readonly systems = new Set<string>();

  private started = false;
  private anchor: SelectionTarget | null = null;

  initialFocus(index: SnapshotIndex): SelectionTarget | null {
    if (this.started || !index.orderedBodies.length) return null;
    this.started = true;
    let focus: Body | undefined;
    for (const body of index.orderedBodies) {
      if (
        (body.status !== 'blocked' && body.status !== 'working' && body.status !== 'error') ||
        isHostUnavailable(body, index)
      )
        continue;
      const parent = index.bodyById.get(body.rootPlanetId) ?? body;
      this.reveal({ kind: 'body', bodyId: parent.id }, index);
      if (!focus || (focus.status !== 'blocked' && body.status === 'blocked')) focus = body;
    }
    if (focus) {
      this.anchor = { kind: 'body', bodyId: focus.rootPlanetId };
      this.cache = null;
      return this.anchor;
    }
    const first = index.machineById.values().next().value;
    return first ? { kind: 'machine', machineId: first.id } : null;
  }

  toggle(node: Branch) {
    if (!node.count) return;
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

  layout(index: SnapshotIndex): Forest {
    if (this.cache?.index === index) return this.cache.forest;
    let height = MACHINE.h;
    const roots = Array.from(index.machineById.values(), (machine) => {
      const systems = index.systemsByMachine.get(machine.id) ?? [];
      const branches = this.machines.has(machine.id)
        ? systems.map((system) => {
            const peers = index.peersBySystem.get(system.id) ?? [];
            const planets = this.systems.has(system.id)
              ? peers.map((body) => branch({ kind: 'body', value: body }, PLANET, 0, []))
              : [];
            return branch({ kind: 'system', value: system }, SYSTEM, peers.length, planets);
          })
        : [];
      return branch({ kind: 'machine', value: machine }, MACHINE, systems.length, branches);
    });

    function position(nodes: Branch[], left: number, y: number) {
      let x = left;
      for (const node of nodes) {
        node.x = x + node.span / 2;
        node.y = y;
        height = Math.max(height, y + node.h);
        if (node.children.length)
          position(node.children, node.x - span(node.children) / 2, y + node.h + ROW_GAP);
        x += node.span + GAP;
      }
    }
    position(roots, 0, 0);
    // Compute once per layout, including alerts from nested helpers.
    for (const root of roots) {
      for (const system of root.children) {
        for (const child of system.children) {
          if (child.kind !== 'body') continue;
          const body = child.value;
          if (body.status === 'blocked' || index.helperSummaryByBody.get(body.id)?.blocked.length) {
            system.alertX = child.x;
            break;
          }
          if (
            system.alertX === undefined &&
            index.attention.failed.some((f) => f.rootPlanetId === body.id)
          )
            system.alertX = child.x;
        }
      }
    }
    const forest = { roots, width: span(roots), height };
    // Keep the first active path within one column while allowing other siblings to fan out.
    if (this.anchor) {
      const path = pathFor(forest, this.anchor, index);
      const leaf = path.at(-1);
      if (leaf?.kind === 'body') {
        for (const node of path.slice(0, -1)) {
          const limit = (node.span - node.w) / 2;
          const waiting = node.children.filter((child) =>
            child.kind === 'body'
              ? child.value.status === 'blocked' ||
                index.helperSummaryByBody.get(child.value.id)?.blocked.length
              : child.value.attentionCount > 0,
          );
          const center =
            waiting.length > 1
              ? (Math.min(...waiting.map((child) => child.x)) +
                  Math.max(...waiting.map((child) => child.x))) /
                2
              : leaf.x + 80;
          node.x = Math.max(node.x - limit, Math.min(node.x + limit, center));
        }
      }
    }
    this.cache = { index, forest };
    return forest;
  }
}

export function jumpCenter(node: Branch, visibleWidth: number): number {
  return node.span > visibleWidth ? (node.alertX ?? node.x) : node.x;
}

// Include both ends of the waiting row even if the first active branch is off-center.
export function waitingFrame(forest: Forest, index: SnapshotIndex, width: number, height: number) {
  let left = Infinity,
    right = -Infinity;
  const parents = new Set<string>();
  for (const body of index.orderedBodies) {
    if (
      body.status !== 'blocked' ||
      isHostUnavailable(body, index) ||
      parents.has(body.rootPlanetId)
    )
      continue;
    const node = pathFor(forest, { kind: 'body', bodyId: body.rootPlanetId }, index).at(-1);
    if (node?.kind !== 'body') continue;
    parents.add(body.rootPlanetId);
    left = Math.min(left, node.x - node.w / 2);
    right = Math.max(right, node.x + node.w / 2);
  }
  if (parents.size < 2) return null;
  const whole = (width - 32) / forest.width;
  if (whole >= TREE_MIN_ZOOM) {
    left = 0;
    right = forest.width;
  }
  const zoom = Math.max(
    TREE_MIN_ZOOM,
    Math.min(0.95, (width - 32) / (right - left), (height - 90) / forest.height),
  );
  if ((right - left) * zoom > width - 32) {
    return { zoom, x: 16 - left * zoom, y: (height - forest.height * zoom) / 2 };
  }
  return { zoom, x: (width - (left + right) * zoom) / 2, y: (height - forest.height * zoom) / 2 };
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

/** Keep the path to the root in view if space permits. Let broad rows extend sideways
 * instead of shrinking every planet to a dot when a large system is opened. */
export function frameFor(node: Branch, width: number, height: number) {
  const bottom =
    node.y + node.h + (node.children.length ? ROW_GAP + (node.children[0]?.h ?? 0) : 0);
  const space = Math.max(1, height - 100);
  const breadth = Math.max(1, width - 44);
  const zoom = Math.max(
    0.5,
    Math.min(
      1,
      breadth / node.w,
      Math.max(0.8, breadth / node.span),
      Math.max(0.8, space / bottom),
      space / (bottom - node.y),
    ),
  );
  const visible = Math.min(space, bottom * zoom);
  return {
    x: Math.round(width / 2 - node.x * zoom),
    y: Math.round(50 + (space + visible) / 2 - bottom * zoom),
    zoom,
  };
}

function span(nodes: Branch[]) {
  return nodes.reduce((sum, node) => sum + node.span, 0) + Math.max(0, nodes.length - 1) * GAP;
}

function branch(
  entity: Entity,
  size: { w: number; h: number },
  count: number,
  children: Branch[],
): Branch {
  const id = entity.value.id;
  const target: SelectionTarget =
    entity.kind === 'machine'
      ? { kind: 'machine', machineId: id }
      : entity.kind === 'system'
        ? { kind: 'system', systemId: id }
        : { kind: 'body', bodyId: id };
  return {
    ...entity,
    ...size,
    key: `tree-${entity.kind}-${id}`,
    target,
    x: 0,
    y: 0,
    span: Math.max(size.w, span(children)),
    count,
    children,
  };
}
