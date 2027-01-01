/**
 * How one agent compares with the others beside it, as medians: one unusual agent among the others
 * does not move them, and the words always say how many others there are.
 * Imports ONLY from `model/`.
 */

import type { ResetRate } from './context-record.ts';

/** The records of the others, as far as they were read. */
export interface Others<Value> {
  /** How many others there are, with a record or without one. */
  readonly count: number;
  /** How many of them are being read for the first time. */
  readonly reading: number;
  /** One for each other whose record says something. */
  readonly values: readonly Value[];
}

/** How often the middle one of several agents is reset; `few`: half of them or more have no rate. */
export type ResetMedian =
  | { readonly kind: 'every'; readonly everyMs: number }
  | { readonly kind: 'few' }
  | { readonly kind: 'none' };

/** One rate beside the median of the others; `times` is at least 1. */
export interface RateComparison {
  readonly kind: 'more-often' | 'about-as-often' | 'less-often';
  readonly times: number;
}

/** Up to here a difference is no finding. */
const SAME_RATE = 1.25;
/** One other agent is no measure. */
const FEWEST_OTHERS = 2;

/** Null where one side has no rate, or with fewer than two others. */
export function compareResets(
  own: ResetRate,
  { values }: Others<ResetRate>,
): RateComparison | null {
  const median = medianResets(values);
  if (values.length < FEWEST_OTHERS || own.everyMs === null || median?.kind !== 'every')
    return null;
  const ratio = median.everyMs / Math.max(1, own.everyMs);
  const times = Math.max(ratio, 1 / ratio);
  if (times < SAME_RATE) return { kind: 'about-as-often', times };
  return { kind: ratio > 1 ? 'more-often' : 'less-often', times };
}

/** Null without a single value. */
export function medianOf(values: readonly number[]): number | null {
  const upper = upperMiddleOf(values);
  const lower = [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
  return upper === null || lower === undefined ? null : (lower + upper) / 2;
}

/** The middle one of several values, or the upper one of the two in the middle. */
export function upperMiddleOf(values: readonly number[]): number | null {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;
}

/**
 * Rates alone are compared, never counts: a count says more about how long a record is. An agent
 * without a rate counts as one that is reset less often than all with one.
 */
export function medianResets(rates: readonly ResetRate[]): ResetMedian | null {
  const everyMs = medianOf(rates.map((rate) => rate.everyMs ?? Number.POSITIVE_INFINITY));
  if (everyMs === null) return null;
  if (Number.isFinite(everyMs)) return { kind: 'every', everyMs };
  return { kind: rates.every(({ count }) => count === 0) ? 'none' : 'few' };
}
