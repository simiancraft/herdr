/** Where the moons of a planet stand on a system card, clear of each other and of the helper pill. */

export const MOON_BASE_THETA = -0.66;
export const MOON_DIAMETER_CARD = 26;
export const MOON_MARK_OVERHANG_PX = 4;
export const MOON_CLEARANCE_PX = 4;
export const HELPER_PILL_HEIGHT_PX = 21;
export const HELPER_PILL_RESERVED_WIDTH_PX = 184;
export const MOON_LAYOUT_CACHE_MAX = 128;
const MAX_ORBITAL_MOONS = 10;
const MOON_BADGE_RADIUS_PX = 7;
const MOON_BADGE_INSET_PX = 3;
const FULL_CIRCLE = Math.PI * 2;
const ARC_SAMPLES = 720;
const ROTATION_STEP_RAD = Math.PI / 360;

interface PillRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface OrbitalMoonPosition {
  readonly left: number;
  readonly top: number;
  readonly theta: number;
}

interface PlanetMoonLayout {
  readonly diameter: number;
  readonly pillRect: PillRect | null;
  readonly positions: readonly OrbitalMoonPosition[];
  readonly mode: 'default' | 'rotated' | 'arc';
}

const moonLayoutCache = new Map<string, PlanetMoonLayout>();

/** Returns the current number of cached orbital moon layouts (for bounded-cache tests). */
export function planetMoonLayoutCacheSize(): number {
  return moonLayoutCache.size;
}

/**
 * Reserves the longest bottom-right helper pill rectangle for `frameSize` so status changes
 * (e.g. toggling `blocked` or `Last known`) never shift orbital click targets.
 */
export function computeHelperPillRect(frameSize: number): PillRect {
  const safeFrame = Math.max(0, Math.round(frameSize));
  const width = Math.min(safeFrame, HELPER_PILL_RESERVED_WIDTH_PX);
  const height = Math.min(safeFrame, HELPER_PILL_HEIGHT_PX);
  return {
    left: safeFrame - width,
    top: safeFrame - height,
    right: safeFrame,
    bottom: safeFrame,
  };
}

/**
 * True when a moon's hit circle AND its top-right waiting mark overhang (`right(-4), top(-4)`)
 * stay at least `MOON_CLEARANCE_PX` (4px) clear of the reserved bottom-right helper pill.
 */
export function isMoonClearOfPill(
  pos: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  diameter: number,
  pill: PillRect,
): boolean {
  const horizClear =
    pos.left + diameter + MOON_MARK_OVERHANG_PX + MOON_CLEARANCE_PX <= pill.left ||
    pos.left >= pill.right + MOON_CLEARANCE_PX;
  const vertClear =
    pos.top + diameter + MOON_CLEARANCE_PX <= pill.top ||
    pos.top - MOON_MARK_OVERHANG_PX >= pill.bottom + MOON_CLEARANCE_PX;
  return horizClear || vertClear;
}

/**
 * True when two moons' hit circles AND their top-right waiting badge marks stay at least
 * `MOON_CLEARANCE_PX` (4px) apart.
 */
export function areMoonsClearOfEachOther(
  a: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  b: Pick<OrbitalMoonPosition, 'left' | 'top'>,
  diameter: number,
): boolean {
  const half = diameter / 2;
  const ax = a.left + half;
  const ay = a.top + half;
  const bx = b.left + half;
  const by = b.top + half;
  if (Math.hypot(ax - bx, ay - by) < diameter + MOON_CLEARANCE_PX) {
    return false;
  }
  const aBadgeX = a.left + diameter - MOON_BADGE_INSET_PX;
  const aBadgeY = a.top + MOON_BADGE_INSET_PX;
  const bBadgeX = b.left + diameter - MOON_BADGE_INSET_PX;
  const bBadgeY = b.top + MOON_BADGE_INSET_PX;
  const badgeToMoonMin = MOON_BADGE_RADIUS_PX + half + MOON_CLEARANCE_PX;
  if (Math.hypot(aBadgeX - bx, aBadgeY - by) < badgeToMoonMin) {
    return false;
  }
  if (Math.hypot(bBadgeX - ax, bBadgeY - ay) < badgeToMoonMin) {
    return false;
  }
  if (
    Math.hypot(aBadgeX - bBadgeX, aBadgeY - bBadgeY) <
    MOON_BADGE_RADIUS_PX * 2 + MOON_CLEARANCE_PX
  ) {
    return false;
  }
  return true;
}

/**
 * Pure orbital placement for direct moons around the planet of a system card:
 * 1. Keeps the default `-0.66 + i * 2pi / n` full-circle layout whenever nothing overlaps the
 *    reserved helper pill or another moon (a wide card stays unchanged).
 * 2. Otherwise searches for the smallest full-circle rotation (`|delta| <= pi / n`, preserving
 *    moon order, breaking exact step ties counter-clockwise via `-absDelta` first) that clears
 *    the reserved pill with >= 4px margin on hit circles and waiting marks.
 * 3. If no full-circle rotation works, distributes moons evenly along the longest clear open arc,
 *    capping count only when geometry requires to preserve >= 4px clearance.
 *
 * Results are deeply frozen and memoized in a bounded cache keyed by rounded frame size,
 * clamped moon count, and pill presence.
 */
export function layoutPlanetMoons(opts: {
  frameSize: number;
  moonCount: number;
  hasHelperPill?: boolean;
}): PlanetMoonLayout {
  const diameter = MOON_DIAMETER_CARD;
  const count = Math.min(MAX_ORBITAL_MOONS, Math.max(0, Math.floor(opts.moonCount)));
  const frameSize = count === 0 ? 0 : Math.max(diameter, Math.round(opts.frameSize));
  const hasPill = opts.hasHelperPill !== false;
  const cacheKey = `${frameSize}:${count}:${hasPill ? 1 : 0}`;
  const cached = moonLayoutCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const computed = computePlanetMoons(frameSize, diameter, count, hasPill);
  const frozen = freezeMoonLayout(computed);
  if (moonLayoutCache.size >= MOON_LAYOUT_CACHE_MAX) {
    const oldestKey = moonLayoutCache.keys().next().value;
    if (oldestKey !== undefined) {
      moonLayoutCache.delete(oldestKey);
    }
  }
  moonLayoutCache.set(cacheKey, frozen);
  return frozen;
}

/**
 * Selects up to `maxCount` orbital moons while strictly respecting the geometric cap:
 * preserves selected first, then blocked/waiting/error priority, then remaining moons,
 * and returns the chosen moons in their original relative order.
 */
export function selectOrbitalMoons<T>(
  moons: readonly T[],
  maxCount: number,
  isPriority: (moon: T) => boolean,
  isSelected?: (moon: T) => boolean,
): T[] {
  const limit = Math.max(0, Math.floor(maxCount));
  if (limit === 0 || moons.length === 0) return [];
  if (moons.length <= limit) return [...moons];

  const picked = new Set<number>();
  const addMatching = (pred: (moon: T) => boolean): void => {
    for (let i = 0; i < moons.length && picked.size < limit; i += 1) {
      if (picked.has(i)) continue;
      const item = moons[i];
      if (item !== undefined && pred(item)) {
        picked.add(i);
      }
    }
  };

  if (isSelected) addMatching(isSelected);
  addMatching(isPriority);
  addMatching(() => true);

  const orderedIndices = [...picked].sort((a, b) => a - b);
  const result: T[] = [];
  for (const idx of orderedIndices) {
    const item = moons[idx];
    if (item !== undefined) result.push(item);
  }
  return result;
}

function freezeMoonLayout(layout: PlanetMoonLayout): PlanetMoonLayout {
  const frozenPill = layout.pillRect !== null ? Object.freeze({ ...layout.pillRect }) : null;
  const frozenPositions = Object.freeze(layout.positions.map((p) => Object.freeze({ ...p })));
  return Object.freeze({
    diameter: layout.diameter,
    pillRect: frozenPill,
    positions: frozenPositions,
    mode: layout.mode,
  });
}

function moonPositionAt(frameSize: number, diameter: number, theta: number): OrbitalMoonPosition {
  const radius = Math.max(0, (frameSize - diameter) / 2);
  return {
    left: Math.round(radius * (1 + Math.cos(theta))),
    top: Math.round(radius * (1 + Math.sin(theta))),
    theta,
  };
}

function allPairsClear(positions: readonly OrbitalMoonPosition[], diameter: number): boolean {
  for (let i = 0; i < positions.length; i += 1) {
    const a = positions[i];
    if (!a) continue;
    for (let j = i + 1; j < positions.length; j += 1) {
      const b = positions[j];
      if (b && !areMoonsClearOfEachOther(a, b, diameter)) {
        return false;
      }
    }
  }
  return true;
}

function positionsFit(
  positions: readonly OrbitalMoonPosition[],
  diameter: number,
  pill: PillRect | null,
): boolean {
  if (pill !== null) {
    for (const pos of positions) {
      if (!isMoonClearOfPill(pos, diameter, pill)) {
        return false;
      }
    }
  }
  return allPairsClear(positions, diameter);
}

function computePlanetMoons(
  frameSize: number,
  diameter: number,
  count: number,
  hasPill: boolean,
): PlanetMoonLayout {
  if (count === 0) {
    return { diameter, pillRect: null, positions: [], mode: 'default' };
  }

  const pillRect = hasPill ? computeHelperPillRect(frameSize) : null;

  // 1. Default (-0.66) then smallest rotation |delta| <= pi / count preserving clockwise order
  const maxDelta = Math.PI / count;
  const maxSteps = Math.ceil(maxDelta / ROTATION_STEP_RAD);
  for (let step = 0; step <= maxSteps; step += 1) {
    const absDelta = Math.min(maxDelta, step * ROTATION_STEP_RAD);
    const deltas = step === 0 ? [0] : [-absDelta, absDelta];
    for (const delta of deltas) {
      const positions: OrbitalMoonPosition[] = [];
      for (let i = 0; i < count; i += 1) {
        positions.push(
          moonPositionAt(frameSize, diameter, MOON_BASE_THETA + delta + (i * FULL_CIRCLE) / count),
        );
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return {
          diameter,
          pillRect,
          positions,
          mode: step === 0 ? 'default' : 'rotated',
        };
      }
    }
  }

  // 2. Longest contiguous clear open arc around the orbit; cap count only when geometry requires
  const clearFlags: boolean[] = [];
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    const theta = (i * FULL_CIRCLE) / ARC_SAMPLES;
    const pos = moonPositionAt(frameSize, diameter, theta);
    clearFlags.push(pillRect === null || isMoonClearOfPill(pos, diameter, pillRect));
  }

  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    if (clearFlags[i] && !clearFlags[(i - 1 + ARC_SAMPLES) % ARC_SAMPLES]) {
      let len = 0;
      while (len < ARC_SAMPLES && clearFlags[(i + len) % ARC_SAMPLES]) {
        len += 1;
      }
      if (len > bestLen) {
        bestLen = len;
        bestStart = i;
      }
    }
  }

  if (bestLen === 0 && clearFlags[0]) {
    bestStart = 0;
    bestLen = ARC_SAMPLES;
  }

  if (bestLen > 0) {
    const startRad = (bestStart * FULL_CIRCLE) / ARC_SAMPLES;
    const spanRad = ((bestLen - 1) * FULL_CIRCLE) / ARC_SAMPLES;
    for (let k = count; k >= 1; k -= 1) {
      const positions: OrbitalMoonPosition[] = [];
      for (let i = 0; i < k; i += 1) {
        const theta = k === 1 ? startRad + spanRad / 2 : startRad + (i * spanRad) / (k - 1);
        positions.push(moonPositionAt(frameSize, diameter, theta));
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return { diameter, pillRect, positions, mode: 'arc' };
      }
    }
  }

  return { diameter, pillRect, positions: [], mode: 'arc' };
}
