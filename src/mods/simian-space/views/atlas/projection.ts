import type { SpatialProps } from '../../bodies/spatial.ts';
import type { Mark } from './index.ts';
import type { Point, Site } from './positions.ts';
import { machineColor } from './spiral.ts';
import { sunSize } from './sun.ts';

/**
 * Where the map begins: it goes on under the rail. What is placed by itself, such as the map at Fit
 * or the card of a chosen one, keeps to the free area from 0 on.
 */
export function leftEdge({ railWidth = 0 }: Pick<SpatialProps, 'railWidth'>): number {
  return -railWidth;
}

// Estimate the space available for a body, its caption, and adjacent orbits.
// Fade the floor out for crowded maps. Natural world scale takes over on zoom.
export function fitProfile(p: SpatialProps) {
  const count = p.snapshot.bodies.length;
  const room = Math.sqrt((p.canvasWidth * p.canvasHeight) / Math.max(1, count));
  const base = Math.min(27, Math.max(11, room / 9.5));
  const weight = Math.min(1, Math.max(0, (60 - count) / 40));
  const fit = p.camera.fitZoom;
  const scale = weight * Math.min(1, p.camera.zoom / fit);
  return { base, scale, weight, padding: weight * Math.max(0, 40 / fit - 24) };
}

export function project(
  site: Site,
  p: SpatialProps,
  profile: ReturnType<typeof fitProfile>,
  anchor?: Mark,
  offset = 0,
): Mark {
  const { scale, base } = profile;
  const { zoom, x, y } = p.camera;
  const source = site.source;
  const hostId =
    'displayName' in source
      ? source.id
      : 'placedMachineId' in source
        ? source.placedMachineId
        : source.machineId;
  const color = machineColor(hostId, p.machineSlots?.get(hostId));
  const radius = Math.max(
    3,
    Math.round(site.radius * zoom),
    'role' in source
      ? Math.round(base * scale * (source.role === 'moon' ? 0.61 : 1) * Math.sqrt(site.radius / 14))
      : 0,
  );
  const sun = 'planetIds' in source ? sunSize(zoom) : null;
  // A sun stays a small star however close the camera comes.
  const reach = sun ? sun.ring / 2 : Math.max(8, radius);
  if (anchor && 'role' in source) {
    const dx = site.x;
    const dy = site.y;

    const distance = Math.max(
      site.lane * zoom,
      anchor.radius + radius + Math.min(14, base * 0.55) * scale,
      Math.min(site.lane * 0.78 * scale, site.lane * zoom + 28 * scale),
    );
    const angle = p.orbitPhase(source, distance) + offset;
    const localZoom = distance / site.lane;
    return {
      site,
      home: anchor.home,
      color,
      radius,
      reach,
      sun,
      x: anchor.x + localZoom * (dx * Math.cos(angle) - dy * Math.sin(angle)),
      y: anchor.y + localZoom * (dx * Math.sin(angle) + dy * Math.cos(angle)),
    };
  }
  return {
    site,
    home: site,
    x: x + site.x * zoom,
    y: y + site.y * zoom,
    radius: sun ? Math.min(radius, reach) : radius,
    reach,
    sun,
    color,
  };
}

// Try nearby longitudes once at Fit, before applying live orbital phases.
// Reserve the galaxy caption as well as each disk. Never chase a moving body.
export function placeAtFit(
  sites: ReadonlyMap<string, Site>,
  p: SpatialProps,
  profile: ReturnType<typeof fitProfile>,
  center: Point,
) {
  const angles = new Map<string, number>();
  const fit = p.camera.fitZoom;
  if (!(profile.scale && fit)) return angles;
  const scene = {
    ...p,
    camera: {
      ...p.camera,
      zoom: fit,
      x: p.canvasWidth / 2 - center.x * fit,
      y: p.canvasHeight / 2 - center.y * fit,
    },
    orbitPhase: () => 0,
  };
  const fitted = { ...profile, scale: profile.weight };
  const placed = new Map<string, Mark>();
  const reserved: { x: number; y: number; w: number; h: number }[] = [];
  for (const site of sites.values()) {
    const parent = site.parentKey === null ? undefined : placed.get(site.parentKey);
    const m = project(site, scene, fitted, parent);
    if (parent && site.target.kind === 'body') {
      const dx = m.x - parent.x,
        dy = m.y - parent.y;
      const margin = m.radius + Math.min(10, Math.ceil(m.radius / 2));
      let best = -Infinity;
      for (let i = 0; i < 24; i++) {
        const angle = (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 12;
        const x = parent.x + dx * Math.cos(angle) - dy * Math.sin(angle);
        const y = parent.y + dx * Math.sin(angle) + dy * Math.cos(angle);
        let clearance = Math.min(x, p.canvasWidth - x, y, p.canvasHeight - y) - margin - 22;
        for (const r of reserved)
          clearance = Math.min(
            clearance,
            Math.max(Math.abs(x - r.x) - r.w, Math.abs(y - r.y) - r.h) - margin,
          );
        if (clearance > best) {
          best = clearance;
          m.x = x;
          m.y = y;
          angles.set(site.key, angle);
        }
        if (clearance >= 0) break;
      }
    }
    placed.set(site.key, m);
    const r = Math.max(m.radius, 10);
    if (site.target.kind === 'body')
      reserved.push({ x: m.x + r * 0.88, y: m.y - r * 0.88, w: r * 0.36, h: r * 0.36 });
    reserved.push({ x: m.x, y: m.y, w: r, h: r });
    if (site.target.kind === 'machine') reserved.push({ x: m.x, y: m.y + r + 24, w: 84, h: 24 });
  }
  return angles;
}
