import type { SnapshotIndex } from './select/snapshot-index.ts';
import type { Body, Machine, SelectionTarget, System } from './types.ts';
export type TreeLayout = 'flat' | 'staggered' | 'compact' | 'radial' | 'fan';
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
export const DOUBLE_WIDTH = SECOND_X + PLANET.w;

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
  polar?: boolean;
  roots: Branch[];
  width: number;
  /** Leave room for an unfolding system without moving its arrow sideways. */
  expandedWidth: number;
  height: number;
}

type Input = { index: SnapshotIndex; machines: ReadonlySet<string>; opened: ReadonlySet<string> };
export const treeLayouts = {
  flat: (data: Input) => rows(data, false, false),
  staggered: (data: Input) => rows(data, true, false),
  compact: (data: Input) => rows(data, true, true),
  radial: (data: Input) => polar(rows(data, false, false), Math.PI * 2),
  fan: (data: Input) => fan(rows(data, false, false)),
};
function rows({ index, machines, opened }: Input, stagger: boolean, dense: boolean): Forest {
  const failed = new Set(index.attention.failed.map((body) => body.rootPlanetId));
  const roots: Branch[] = [];
  let bottom = 0;
  let right = MACHINE.w;
  let expandedWidth = MACHINE.w;
  for (const machine of index.machineById.values()) {
    const systems = index.systemsByMachine.get(machine.id) ?? [];
    const top = roots.length ? bottom + (dense ? 16 : MACHINE_GAP) : 0;
    const root = branch({ kind: 'machine', value: machine }, MACHINE, systems.length, 0, top);
    roots.push(root);
    bottom = top + MACHINE.h;
    if (!machines.has(machine.id)) continue;
    for (const system of systems) {
      const peers = index.peersBySystem.get(system.id) ?? [];
      const start = root.children.length ? bottom + (dense ? 10 : SYSTEM_GAP) : top;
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
      if (!opened.has(system.id)) continue;
      let failure: number | undefined;
      for (const [i, body] of peers.entries()) {
        // Half a pitch places each far connector in the gap between two near cards.
        const x = dense
          ? PLANET_X + (i % 3) * (PLANET.w + 10)
          : stagger && i % 2
            ? SECOND_X
            : PLANET_X;
        const y = start + (dense ? Math.floor(i / 3) * 96 : i * (stagger ? PITCH / 2 : PITCH));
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
  return forest;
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

// Lay out each machine independently. A system gets one angular slot per
// visible child. Measure distances in card units so labels stay horizontal.
function polar(forest: Forest, sweep: number): Forest {
  let width = 0,
    height = 0;
  for (const root of forest.roots) {
    const nodes = [root];
    const weights = root.children.map((n) => Math.max(1, n.children.length));
    const slots = weights.reduce((a, b) => a + b, 0);
    const step = sweep / Math.max(1, slots);
    const angle = (i: number) => (i - slots / 2) * step;
    // A chord longer than the diagonal separates even diagonally adjacent cards.
    const radius = (gap: number) => 0.72 / Math.sin(Math.min(Math.PI, gap) / 2);
    let inner = 1.26;
    if (weights.length > 1)
      for (const [i, w] of weights.entries()) {
        const next = weights[(i + 1) % weights.length] ?? 1;
        inner = Math.max(inner, radius((step * (w + next)) / 2) * 0.84);
      }
    const bands = Math.max(1, Math.ceil(Math.sqrt(slots / 9)));
    const outer = Math.max(inner + 1.3, radius(sweep / Math.ceil(slots / bands)));
    function put(n: Branch, a: number, r: number) {
      n.x = Math.cos(a) * r * 276 - n.w / 2;
      n.y = Math.sin(a) * r * 156;
      n.span = n.h;
      delete n.alertY;
      nodes.push(n);
    }
    root.x = -root.w / 2;
    root.y = 0;
    root.span = root.h;
    let cursor = 0;
    for (const system of root.children) {
      const weight = Math.max(1, system.children.length);
      put(system, angle(cursor + weight / 2), inner);
      for (const [i, body] of system.children.entries()) {
        const slot = cursor + i;
        const band = slot % bands;
        const count = Math.ceil((slots - band) / bands);
        const a = angle(((Math.floor(slot / bands) + 0.5) * slots) / count) + (band * step) / 2;
        put(body, a, outer + band * 1.3);
      }
      cursor += weight;
    }
    const left = Math.min(...nodes.map((n) => n.x));
    const top = Math.min(...nodes.map((n) => n.y - n.h / 2));
    const start = height + (height ? MACHINE_GAP : 0);
    for (const n of nodes) {
      n.x -= left;
      n.y += start - top;
      n.center = n.y;
      width = Math.max(width, n.x + n.w);
      height = Math.max(height, n.y + n.h / 2);
    }
  }
  return { roots: forest.roots, width, height, expandedWidth: width, polar: true };
}

// The leaves trace a separate arc per system. Keep the vertical pitch
// constant so horizontal labels at the ends cannot touch their neighbors.
function fan(forest: Forest): Forest {
  let width = forest.width;
  for (const root of forest.roots)
    for (const system of root.children) {
      const reach = Math.min(300, system.children.length * 42);
      for (const child of system.children) {
        const t = (child.y - system.y) / Math.max(1, system.span / 2);
        child.x += Math.round(reach * (1 - t * t));
        width = Math.max(width, child.x + child.w);
      }
    }
  return { ...forest, polar: true, width, expandedWidth: width };
}
