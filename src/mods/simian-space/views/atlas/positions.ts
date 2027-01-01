import { modelScale, reportedTokenRate } from '../../model/body/orbit-rate.ts';
import type {
  Body,
  Machine,
  SelectionTarget,
  SimianSpaceSnapshot,
  System,
} from '../../model/types.ts';
import { relax, settle } from './hulls.ts';

type Target = Extract<SelectionTarget, { kind: 'machine' | 'system' | 'body' }>;
type Source = Machine | System | Body;
export interface Point {
  x: number;
  y: number;
}
export interface Site extends Point {
  key: string;
  /** Only the key: a place and its parent that hold each other wait for a clean-up when dropped. */
  parentKey: string | null;
  source: Source;
  target: Target;
  name: string;
  radius: number;
  extent: number;
  lane: number;
  children: Site[];
}

/** The system or machine that a place belongs to; itself, if it is one. */
export function homeOf(site: Site, sites: ReadonlyMap<string, Site>): Site {
  let home = site;
  while (home.target.kind === 'body' && home.parentKey !== null) {
    const parent = sites.get(home.parentKey);
    if (!parent) break;
    home = parent;
  }
  return home;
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
  maxPadding = 0;
  movedUntil = 0;
  // Live departures preserve empty lanes. Only reconsider their cost between visits.
  compactAlternative(snapshot: SimianSpaceSnapshot) {
    const fresh = new AtlasPositions();
    fresh.prepare(snapshot);
    return this.bounds.width * this.bounds.height > 1.5 * fresh.bounds.width * fresh.bounds.height
      ? fresh
      : null;
  }
  prepare(snapshot: SimianSpaceSnapshot) {
    const previous = this.sites;
    const sites = new Map<string, Site>();
    let changed = false;
    const add = (source: Source, parent: Site | null) => {
      const site = describe(source, parent?.key ?? null);
      const old = previous.get(site.key);
      if (!old || old.parentKey !== site.parentKey || old.radius !== site.radius) changed = true;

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
    this.activity = activityByMachine(snapshot);
    if (!changed && previous.size === sites.size) {
      // Keep the minimap's projected dots and the cached hull paths. Labels
      // and status still follow the newest snapshot through the same sites.
      for (const node of nodes) {
        const old = previous.get(node.key);
        if (old) {
          old.source = node.source;
          old.name = node.name;
        }
      }
      return false;
    }
    this.sites = sites;
    const retained = (site: Site) => {
      const old = previous.get(site.key);
      return old?.parentKey === site.parentKey ? old : undefined;
    };
    for (const node of nodes) {
      const old = retained(node);
      if (old) {
        node.x = old.x;
        node.y = old.y;
        node.lane = old.lane;
      }
      node.children.sort(
        (a, b) =>
          (retained(a)?.lane ?? Infinity) - (retained(b)?.lane ?? Infinity) ||
          a.key.localeCompare(b.key),
      );
    }
    allocateOrbits(nodes);
    const hosts = nodes
      .filter((n) => n.target.kind === 'machine')
      .sort(
        (a, b) =>
          Number(!a.children.length) - Number(!b.children.length) ||
          Number('machineKey' in b.source && b.source.machineKey === null) -
            Number('machineKey' in a.source && a.source.machineKey === null) ||
          a.key.localeCompare(b.key),
      );
    const anchors = hosts.filter(retained);
    const continuing = anchors.length > 0;
    let cursor = 0;
    for (const host of hosts) if (!retained(host)) cursor = place(host, cursor, anchors);
    for (const host of hosts) {
      const local = [host];
      const ordered = [...host.children].sort(
        (a, b) =>
          Number(!retained(a)) - Number(!retained(b)) ||
          Number(a.extent > (retained(a)?.extent ?? 0)) -
            Number(b.extent > (retained(b)?.extent ?? 0)),
      );
      for (const system of ordered) {
        if (!retained(system)) placeSystem(system, host, local);
        local.push(system);
      }
      if (retained(host)) clearNeighbors(host, local);
      anchors.push(...host.children);
    }
    this.maxPadding = hosts.length > 1 ? 32 : Infinity;
    if (continuing)
      hosts.sort(
        (a, b) =>
          Number(!retained(a)) - Number(!retained(b)) || b.children.length - a.children.length,
      );
    if (hosts.length > 1)
      (continuing && hosts.every(retained) ? relax : settle)(hosts, this.maxPadding);
    this.movedUntil = anchors.some((site) => {
      const old = retained(site);
      return old && (old.x !== site.x || old.y !== site.y);
    })
      ? Date.now() + 260
      : 0;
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

    if (
      continuing &&
      hosts.length ===
        Array.from(previous.values()).filter((n) => n.target.kind === 'machine').length
    ) {
      left = Math.min(left, this.bounds.x);
      top = Math.min(top, this.bounds.y);
      right = Math.max(right, this.bounds.x + this.bounds.width);
      bottom = Math.max(bottom, this.bounds.y + this.bounds.height);
    }
    this.bounds = anchors.length
      ? { x: left, y: top, width: right - left, height: bottom - top }
      : { x: 0, y: 0, width: 1, height: 1 };
    return true;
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

function describe(source: Source, parentKey: string | null): Site {
  const origin = { x: 0, y: 0, parentKey, lane: 0, children: [] };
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

// Push apart only pairs that now intersect. The machine stays fixed.
function clearNeighbors(host: Site, local: Site[]) {
  for (let pass = 0; pass < 32; pass++) {
    let changed = false;
    for (const [i, other] of local.entries())
      for (const site of local.slice(i + 1)) {
        const dx = site.x - other.x,
          dy = site.y - other.y;
        const gap = Math.hypot(dx, dy);
        const overlap = site.extent + other.extent + 24 - gap;
        if (overlap <= 0) continue;
        const fraction = other === host ? 1 : other.extent / (site.extent + other.extent);
        const x = (dx * (overlap + 2)) / gap,
          y = (dy * (overlap + 2)) / gap;
        site.x += x * fraction;
        site.y += y * fraction;
        other.x -= x * (1 - fraction);
        other.y -= y * (1 - fraction);
        changed = true;
      }
    if (!changed) return;
  }
  const placed = [host];
  for (const site of local.slice(1)) {
    if (
      placed.some(
        (peer) => Math.hypot(site.x - peer.x, site.y - peer.y) < site.extent + peer.extent + 24,
      )
    )
      placeSystem(site, host, placed);
    placed.push(site);
  }
}

// Fit each system along the nearest clear ray. The intersection of
// each ray with a neighboring orbit gives its exclusion interval.
function placeSystem(site: Site, host: Site, local: Site[]) {
  const phase = TAU * seedOf(host.key);
  let best = Infinity;
  for (let i = 0; i < 24; i++) {
    const angle = phase + (Math.floor(i / 2) * TAU) / 24 + (i % 2) * Math.PI;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let distance = site.extent + host.extent + 30;
    for (const peer of local) {
      if (peer === host) continue;
      const x = peer.x - host.x,
        y = peer.y - host.y;
      const clearance = site.extent + peer.extent + 26;
      const chord = clearance ** 2 - (x * dy - y * dx) ** 2;
      if (chord > 0) distance = Math.max(distance, x * dx + y * dy + Math.sqrt(chord));
    }
    if (distance < best) {
      best = distance;
      site.x = host.x + distance * dx;
      site.y = host.y + distance * dy;
    }
  }
}

function place(site: Site, start: number, anchors: Site[]) {
  let next = start;
  do {
    const slot = next++;
    const angle = slot === 1 ? 2.82 : slot === 2 ? -0.36 : slot * 2.39996;
    const radius = slot === 0 ? 0 : slot < 3 ? 552 : 460 * Math.sqrt(slot);
    site.x = radius * Math.cos(angle);
    site.y = radius * Math.sin(angle) * 0.72;
  } while (anchors.some((other) => (site.x - other.x) ** 2 + (site.y - other.y) ** 2 < 490 ** 2));
  anchors.push(site);
  return next;
}

/** Allocate disjoint circular bands from the leaves inward. A large helper
 * reserves its full diameter even when its parent is a much smaller model. */
function allocateOrbits(sites: Site[]) {
  for (let i = sites.length - 1; i >= 0; i--) {
    const node = sites[i];
    if (!node || node.target.kind === 'machine') continue;
    // Consecutive terminal IDs have nearly identical hash fractions.
    let angle = TAU * seedOf(`${node.key}/orbit`);
    // Fill vacant bands before extending the outside of a busy system.
    // Otherwise replacing the innermost worker repeatedly grows the map.
    if (node.children.some((c) => c.lane > 0)) {
      const ordered = node.children.filter((c) => c.lane > 0);
      for (const child of node.children) {
        if (child.lane) continue;
        let slot = 0,
          edge = node.extent;
        for (const peer of ordered) {
          if (peer.lane - peer.extent - edge >= 2 * child.extent + 24) break;
          edge = peer.lane + peer.extent;
          slot++;
        }
        if (slot === ordered.length) break;
        ordered.splice(slot, 0, child);
      }
      const included = new Set(ordered);
      node.children = [...ordered, ...node.children.filter((c) => !included.has(c))];
    }
    for (const child of node.children) {
      const minimum = node.extent + child.extent + 12;
      if (child.lane < minimum) {
        const phase = child.lane ? Math.atan2(child.y, child.x) : angle;
        child.lane = minimum;
        child.x = minimum * Math.cos(phase);
        child.y = minimum * Math.sin(phase);
      }
      angle += 2.39996;
      node.extent = child.lane + child.extent;
    }
  }
}
