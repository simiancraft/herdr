/**
 * Pure geometry for `tick-strip`: moments on a stretch of time become small
 * vertical ticks, ticks closer than a minimum gap merge into one tick with a
 * count, and a weight picks one of a few heights. Without any weight all ticks
 * have the full height.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

export interface TickMoment {
  readonly id: string;
  readonly at: number;
  readonly label: string;
  readonly weight?: number | undefined;
}

export interface TickCluster {
  readonly key: string;
  readonly ids: readonly string[];
  /** The label of its first moment. */
  readonly label: string;
  readonly x: number;
  readonly step: number;
  readonly count: number;
  /** The count fits between this tick and the next one. */
  readonly showCount: boolean;
}

export interface TickClusterOptions {
  readonly left: number;
  readonly width: number;
  readonly minGap: number;
  readonly steps: number;
  /** Room a count of so many digits needs right of its tick. */
  readonly countRoom: (digits: number) => number;
}

interface TickDraft {
  readonly ids: string[];
  readonly label: string;
  sum: number;
  step: number;
}

/**
 * Places moments inside `domain` along `[left, left + width]`. A moment closer
 * than `minGap` pixels to the tick before it joins that tick, which then
 * stands at the middle of its moments; two ticks are never closer than `minGap`.
 */
export function clusterTickMoments(
  moments: readonly TickMoment[],
  domain: { readonly min: number; readonly max: number },
  options: TickClusterOptions,
): TickCluster[] {
  const span = domain.max - domain.min;
  const visible = moments.filter(
    (moment) => Number.isFinite(moment.at) && moment.at >= domain.min && moment.at <= domain.max,
  );
  visible.sort((a, b) => a.at - b.at);
  let maxWeight = 0;
  for (const moment of visible) {
    const weight = moment.weight;
    if (weight !== undefined && Number.isFinite(weight) && weight > maxWeight) maxWeight = weight;
  }
  const project = (at: number): number =>
    span > 0 ? options.left + ((at - domain.min) / span) * options.width : options.left;

  const drafts: TickDraft[] = [];
  for (const moment of visible) {
    const x = project(moment.at);
    const step =
      maxWeight > 0 ? resolveTickStep(moment.weight, maxWeight, options.steps) : options.steps;
    const open = drafts[drafts.length - 1];
    if (open !== undefined && x - open.sum / open.ids.length < options.minGap) {
      open.ids.push(moment.id);
      open.sum += x;
      open.step = Math.max(open.step, step);
    } else {
      drafts.push({ ids: [moment.id], label: moment.label, sum: x, step });
    }
  }

  const centres = drafts.map((draft) => draft.sum / draft.ids.length);
  return drafts.map((draft, index) => {
    const x = centres[index] ?? options.left;
    const count = draft.ids.length;
    const free = (centres[index + 1] ?? options.left + options.width) - x;
    return {
      key: draft.ids[0] ?? String(index),
      ids: draft.ids,
      label: draft.label,
      x,
      step: draft.step,
      count,
      showCount: count > 1 && free >= options.countRoom(String(count).length),
    };
  });
}

/** Returns the index of the cluster nearest to `px` within `maxDistance`, or `-1`. */
export function findNearestCluster(
  clusters: readonly TickCluster[],
  px: number,
  maxDistance: number,
): number {
  let best = -1;
  let bestDistance = maxDistance;
  clusters.forEach((cluster, index) => {
    const distance = Math.abs(cluster.x - px);
    if (distance <= bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** Maps a weight to a height step in `1..steps` relative to the heaviest moment. */
function resolveTickStep(weight: number | undefined, maxWeight: number, steps: number): number {
  if (weight === undefined || !(weight > 0)) return 1;
  return Math.min(steps, Math.ceil((weight / maxWeight) * steps));
}
