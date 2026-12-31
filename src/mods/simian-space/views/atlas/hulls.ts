import type { Point, Site } from './positions.ts';
/** A convex envelope around the machine and the full reach of each orbit.
 * The boundary is independent of the animated bodies' current phases. */
export function border(machine: Site, padding = 0) {
  const points: Point[] = [];
  for (const center of [machine, ...machine.children]) {
    const radius = center.extent + 18 + padding;
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12;
      points.push({
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      });
    }
  }
  // Reserve the footprint of the name below the galaxy at natural scale.
  for (const dx of [-86, 86])
    points.push({ x: machine.x + dx, y: machine.y + machine.radius + 50 });
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return [...hullSide(points), ...hullSide(points.reverse())];
}

/** Settle each new group against the already placed ones. A rigid translation
 * leaves its local star lanes and every orbital phase untouched. */
export function settle(hosts: Site[], padding: number) {
  const placed: Point[][] = [];
  let right = -Infinity;
  for (const host of hosts) {
    const hull = border(host, padding);
    const move = (dx: number, dy: number) => {
      for (const point of [host, ...host.children, ...hull]) {
        point.x += dx;
        point.y += dy;
      }
    };
    for (let pass = 0; pass < 12; pass++) {
      let collision = false;
      for (const neighbor of placed) {
        const delta = separate(hull, neighbor);
        if (delta) {
          move(delta.x, delta.y);
          collision = true;
        }
      }
      if (!collision) break;
      // A group wedged between fixed neighbors always has an exit on the right.
      if (pass === 11) move(right + 8 - Math.min(...hull.map((p) => p.x)), 0);
    }
    placed.push(hull);
    for (const p of hull) right = Math.max(right, p.x);
  }
}

// Warm layouts can have a small host pinned between larger ones.
// Share the correction in inverse proportion to each group's size.
export function relax(hosts: Site[], padding: number) {
  const groups = hosts.map((host) => ({
    host,
    hull: border(host, padding),
    mass: Math.sqrt(1 + host.children.length),
  }));
  function move(group: (typeof groups)[number], delta: Point, weight: number) {
    for (const p of [group.host, ...group.host.children, ...group.hull]) {
      p.x += weight * delta.x;
      p.y += weight * delta.y;
    }
  }
  for (let pass = 0; pass < 16; pass++) {
    let changed = false;
    for (const [i, a] of groups.entries())
      for (const b of groups.slice(i + 1)) {
        const delta = separate(a.hull, b.hull);
        if (!delta) continue;
        move(a, delta, b.mass / (a.mass + b.mass));
        move(b, delta, -a.mass / (a.mass + b.mass));
        changed = true;
      }
    if (!changed) return;
  }
  settle(hosts, padding);
}

function hullSide(points: Point[]) {
  const side: Point[] = [];
  for (const c of points) {
    while (side.length > 1) {
      const a = side.at(-2),
        b = side.at(-1);
      if (!(a && b) || (b.x - a.x) * (c.y - a.y) > (b.y - a.y) * (c.x - a.x)) break;
      side.pop();
    }
    side.push(c);
  }
  side.pop();
  return side;
}

// Find the shortest translation out of a convex neighbor. Project onto
// both polygons' edge normals, including the case of complete containment.
function separate(a: Point[], b: Point[]) {
  let distance = Infinity;
  let shift = { x: 0, y: 0 };
  for (const polygon of [a, b]) {
    let prev = polygon.at(-1);
    if (!prev) continue;
    for (const p of polygon) {
      const dx = p.x - prev.x,
        dy = p.y - prev.y;
      prev = p;
      const length = Math.hypot(dx, dy);
      if (length === 0) continue;
      const x = -dy / length,
        y = dx / length;
      let minA = Infinity,
        maxA = -Infinity,
        minB = Infinity,
        maxB = -Infinity;
      for (const v of a) {
        const d = v.x * x + v.y * y;
        minA = Math.min(minA, d);
        maxA = Math.max(maxA, d);
      }
      for (const v of b) {
        const d = v.x * x + v.y * y;
        minB = Math.min(minB, d);
        maxB = Math.max(maxB, d);
      }
      if (maxA <= minB || maxB <= minA) return null;
      const delta = maxB - minA < maxA - minB ? maxB - minA : minB - maxA;
      if (Math.abs(delta) < distance) {
        distance = Math.abs(delta);
        const move = delta + Math.sign(delta) * 8;
        shift = { x: move * x, y: move * y };
      }
    }
  }
  return shift;
}
