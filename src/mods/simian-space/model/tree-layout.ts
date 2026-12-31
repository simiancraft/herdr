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

type Input = {
  portrait: boolean;
  index: SnapshotIndex;
  machines: ReadonlySet<string>;
  opened: ReadonlySet<string>;
};
export const treeLayouts = {
  flat: (data: Input) => rows(data, false, false),
  staggered: (data: Input) => rows(data, true, false),
  compact: (data: Input) => rows(data, true, true),
  radial: (data: Input) => polar(rows(data, false, false), Math.PI * 2, data.portrait),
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

// One shared center. Allocate an angular sector per machine, then per system.
// The nearest free vertical interval keeps even long horizontal labels apart.
function polar(forest: Forest, sweep: number, portrait: boolean): Forest {
  const weight = (n: Branch) => Math.max(1, n.children.length);
  const slotsFor = (root: Branch) =>
    Math.max(
      1,
      root.children.reduce((sum, n) => sum + weight(n), 0),
    );
  const total = forest.roots.reduce((sum, r) => sum + slotsFor(r), 0);
  const angle = (slot: number) => sweep * (slot / Math.max(total, 1) - 0.5);
  const nodes: Branch[] = [];
  function put(n: Branch, slot: number, r: number) {
    n.w = n.kind === 'body' ? 258 : 288;
    n.x = Math.cos(angle(slot)) * r - n.w / 2;
    n.y = Math.sin(angle(slot)) * r * 0.86;
    n.span = n.h;
    delete n.alertY;
    nodes.push(n);
  }
  let cursor = 0;
  const bands = Math.max(1, Math.ceil(Math.sqrt(total / 9)));
  const radius = Math.max(540, Math.sqrt(total) * 121);
  for (const root of forest.roots) {
    const span = slotsFor(root);
    put(root, cursor + span / 2, forest.roots.length === 1 ? 0 : radius * 0.2);
    for (const system of root.children) {
      const size = weight(system);
      put(system, cursor + size / 2, radius * (forest.roots.length === 1 ? 0.36 : 0.42));
      for (const [i, body] of system.children.entries()) {
        const band = (cursor + i) % bands;
        put(body, cursor + i + 0.5, radius * (1 - 0.2 * band));
      }
      cursor += size;
    }
    if (!root.children.length) cursor++;
  }
  if (portrait) portraitArcs(forest);
  const placed: Branch[] = [];
  for (const n of nodes.sort(
    (a, b) =>
      Number(a.kind === 'body') - Number(b.kind === 'body') || Math.abs(a.y) - Math.abs(b.y),
  )) {
    const near = placed.filter((other) => n.x < other.x + other.w + 12 && other.x < n.x + n.w + 12);
    const above = near.slice().sort((a, b) => b.y - a.y);
    let up = n.y,
      down = n.y;
    for (const peer of above) {
      const gap = (n.h + peer.h) / 2 + 12;
      if (Math.abs(peer.y - up) < gap) up = peer.y - gap;
    }
    for (const peer of above.reverse()) {
      const gap = (n.h + peer.h) / 2 + 12;
      if (Math.abs(peer.y - down) < gap) down = peer.y + gap;
    }
    n.y = n.y - up < down - n.y ? up : down;
    placed.push(n);
  }
  const left = Math.min(...nodes.map((n) => n.x)),
    top = Math.min(...nodes.map((n) => n.y - n.h / 2));
  let width = 0,
    height = 0;
  for (const node of nodes) {
    node.x -= left;
    node.y -= top;
    node.center = node.y;
    width = Math.max(width, node.x + node.w);
    height = Math.max(height, node.y + node.h / 2);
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

// Keep a system's children on one continuous arc. Place the next system
// on the shorter side so the machine can stay near the middle.
function portraitArcs(forest: Forest) {
  let top = 0;
  for (const root of forest.roots) {
    const sides = [
      { sign: -1, length: 0, groups: [] as Branch[] },
      { sign: 1, length: 0, groups: [] as Branch[] },
    ];
    for (const system of root.children) {
      const side = sides.reduce((a, b) => (a.length <= b.length ? a : b));
      side.groups.push(system);
      side.length += Math.max(1, system.children.length) * 100 + 54;
    }
    const height = Math.max(260, ...sides.map((s) => s.length));
    const middle = top + height / 2;
    const width = Math.max(430, Math.ceil(height / 6));
    root.w = width;
    root.x = -width / 2;
    root.y = middle;
    for (const side of sides) {
      let y = middle - side.length / 2;
      for (const system of side.groups) {
        const count = Math.max(1, system.children.length);
        system.w = width;
        system.x = -width / 2 + side.sign * 48;
        system.y = y + 50 * count + side.sign * 43;
        for (const [i, body] of system.children.entries()) {
          body.w = width;
          const arc = 1 - ((2 * i + 1 - count) / count) ** 2;
          body.x = side.sign * (width + 74 + arc * 82) - width / 2;
          body.y = y + 50 + i * 100;
        }
        y += count * 100 + 54;
      }
    }
    top += height + 90;
  }
}
