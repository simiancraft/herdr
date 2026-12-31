import type { Body } from '../types.ts';

export function reportedTokenRate(body: Pick<Body, 'rateLabel'>): number | null {
  const value = body.rateLabel?.match(/^(\d+(?:\.\d+)?)\s+tok\/s(?:\s|$)/i)?.[1];
  return value && Number.isFinite(Number(value)) ? Number(value) : null;
}

/** Relative cost tiers share a scale for hosts and helpers. They are not prices. */
export function modelScale(body: Pick<Body, 'modelName' | 'sizeBand'>): number {
  const model = body.modelName?.toLowerCase() ?? '';
  if (/\bfable\b/.test(model)) return 1.4;
  if (/\bopus\b/.test(model)) return 1.16;
  if (/\bsonnet\b/.test(model)) return 0.88;
  if (/\bhaiku\b/.test(model)) return 0.58;
  const count = model.match(/(?:^|[^0-9.])(\d+(?:\.\d+)?)\s*b\b/i)?.[1];
  if (count && Number(count) > 0)
    return Math.min(1.4, Math.max(0.58, 0.55 + Math.log2(Number(count)) * 0.1));
  return { small: 0.68, medium: 1, large: 1.25, unknown: 1 }[body.sizeBand];
}
