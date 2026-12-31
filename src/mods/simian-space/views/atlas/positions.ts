import { modelScale, reportedTokenRate } from '../../model/body/orbit-rate.ts';
import type {
  Body,
  Machine,
  SelectionTarget,
  SimianSpaceSnapshot,
  System,
} from '../../model/types.ts';

type Target = Extract<SelectionTarget, { kind: 'machine' | 'system' | 'body' }>;
type Source = Machine | System | Body;
export interface Point {
  x: number;
  y: number;
}
export interface Site extends Point {
  key: string;
  parent: Site | null;
  source: Source;
  target: Target;
  name: string;
  radius: number;
  extent: number;
  lane: number;
  children: Site[];
}

export function keyFor(t: SelectionTarget) {
  switch (t.kind) {
    case 'machine':
      return `galaxy/${t.machineId}`;
    case 'system':
      return `star/${t.systemId}`;
    case 'body':
      return `world/${t.bodyId}`;
    default:
      return '';
  }
}

export function seedOf(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0) / 4294967296;
}

export interface Activity {
  sum: number;
  reported: number;
  total: number;
}
export class AtlasPositions {
  sites = new Map<string, Site>();
  activity = new Map<string, Activity>();
  bounds = { x: 0, y: 0, width: 1, height: 1 };
  prepare(snapshot: SimianSpaceSnapshot) {
    const previous = this.sites;
    const sites = new Map<string, Site>();
    const additions: Site[] = [];
    const anchors: Site[] = [];
    const add = (source: Source, parent: Site | null) => {
      const site = describe(source, parent);
      const old = previous.get(site.key);
      if (site.target.kind !== 'body') {
        if (old && old.parent?.key === parent?.key) {
          site.x = old.x;
          site.y = old.y;
          anchors.push(site);
        } else additions.push(site);
      }
      parent?.children.push(site);
      sites.set(site.key, site);
    };
    for (const machine of snapshot.machines) add(machine, null);
    for (const system of snapshot.systems) {
      const parent = sites.get(`galaxy/${system.machineId}`);
      if (parent) add(system, parent);
    }
    const children = new Map<string, Body[]>();
    const queue: Body[] = [];
    for (const body of snapshot.bodies) {
      if (body.role === 'planet' || !body.parentId) queue.push(body);
      else {
        const group = children.get(body.parentId) ?? [];
        group.push(body);
        children.set(body.parentId, group);
      }
    }
    for (const body of queue) {
      if (sites.has(`world/${body.id}`)) continue;
      const parent =
        (body.parentId ? sites.get(`world/${body.parentId}`) : undefined) ??
        sites.get(`star/${body.systemId}`);
      if (parent) add(body, parent);
      for (const child of children.get(body.id) ?? []) queue.push(child);
    }
    const nodes = Array.from(sites.values());
    for (const node of nodes)
      if (node.target.kind !== 'machine')
        node.children.sort(
          (a, b) =>
            (previous.get(a.key)?.lane ?? Infinity) - (previous.get(b.key)?.lane ?? Infinity) ||
            a.key.localeCompare(b.key),
        );
    allocateOrbits(nodes);
    const cursors = new Map<Site | null, number>();
    for (const site of additions)
      cursors.set(site.parent, place(site, cursors.get(site.parent) ?? 0, anchors));
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const site of anchors) {
      const pad = site.extent + 48;
      left = Math.min(left, site.x - pad);
      right = Math.max(right, site.x + pad);
      top = Math.min(top, site.y - pad);
      bottom = Math.max(bottom, site.y + pad);
    }
    this.sites = sites;
    this.activity = activityByMachine(snapshot);
    this.bounds = anchors.length
      ? { x: left, y: top, width: right - left, height: bottom - top }
      : { x: 0, y: 0, width: 1, height: 1 };
  }
}

function activityByMachine(snapshot: SimianSpaceSnapshot) {
  const values = new Map<string, Activity>();
  for (const body of snapshot.bodies) {
    const value = values.get(body.machineId) ?? { sum: 0, reported: 0, total: 0 };
    value.total++;
    const rate = reportedTokenRate(body);
    if (rate !== null) {
      value.sum += rate;
      value.reported++;
    }
    values.set(body.machineId, value);
  }
  return values;
}

function describe(source: Source, parent: Site | null): Site {
  const origin = { x: 0, y: 0, parent, lane: 0, children: [] };
  if ('displayName' in source) {
    const radius = Math.min(124, 64 + 14 * Math.sqrt(source.totalAgents + source.systemIds.length));
    return {
      ...origin,
      key: `galaxy/${source.id}`,
      name: source.displayName,
      source,
      target: { kind: 'machine', machineId: source.id },
      radius,
      extent: 132,
    };
  }
  if ('planetIds' in source) {
    return {
      ...origin,
      key: `star/${source.id}`,
      name: source.name,
      source,
      target: { kind: 'system', systemId: source.id },
      radius: 11,
      extent: 22,
    };
  }
  const radius = 14 * modelScale(source);
  return {
    ...origin,
    key: `world/${source.id}`,
    name: source.label,
    source,
    target: { kind: 'body', bodyId: source.id },
    radius,
    extent: radius,
  };
}

const TAU = Math.PI * 2;

/** Keep old anchor positions. Place new hosts and systems along a flattened spiral
 * or an outward ring, reserving each system's outermost orbit. */
function place(site: Site, start: number, anchors: Site[]) {
  const parent = site.parent;
  const phase = parent ? TAU * seedOf(parent.key) : 0;
  let next = start;
  do {
    const slot = next++;
    if (!parent) {
      const angle = slot === 1 ? 2.82 : slot === 2 ? -0.36 : slot * 2.39996;
      const radius = slot === 0 ? 0 : slot < 3 ? 552 : 460 * Math.sqrt(slot);
      site.x = radius * Math.cos(angle);
      site.y = radius * Math.sin(angle) * 0.72;
    } else {
      const ring = Math.floor((Math.sqrt(1 + (slot * 4) / 3) - 1) / 2);
      const index = slot - 3 * ring * (ring + 1);
      const angle =
        phase +
        ring * 1.37 +
        (TAU * Math.floor(index / 2)) / (6 * (ring + 1)) +
        (index % 2) * Math.PI;
      const radius = Math.max(218, site.extent + parent.extent + 30) + ring * 180;
      site.x = parent.x + radius * Math.cos(angle);
      site.y = parent.y + radius * Math.sin(angle);
    }
  } while (
    anchors.some((other) => {
      const spacing = !(parent || other.parent) ? 490 : site.extent + other.extent + 25;
      return (site.x - other.x) ** 2 + (site.y - other.y) ** 2 < spacing ** 2;
    })
  );
  anchors.push(site);
  return next;
}

/** Allocate disjoint circular bands from the leaves inward. A large helper
 * reserves its full diameter even when its parent is a much smaller model. */
function allocateOrbits(sites: Site[]) {
  for (let i = sites.length - 1; i >= 0; i--) {
    const node = sites[i];
    if (!node || node.target.kind === 'machine') continue;
    for (const child of node.children) {
      child.lane = node.extent + child.extent + 12;
      node.extent = child.lane + child.extent;
    }
  }
  for (const node of sites) {
    const parent = node.parent;
    if (!parent || node.target.kind !== 'body') continue;
    const angle = TAU * seedOf(node.key);
    node.x = node.lane * Math.cos(angle);
    node.y = node.lane * Math.sin(angle);
  }
}
