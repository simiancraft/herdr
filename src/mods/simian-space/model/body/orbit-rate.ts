import type { Body } from '../types.ts';
import { orbitalPeriodMs } from './spec.ts';

export function reportedTokenRate(body: Pick<Body, 'rateLabel' | 'rates'>): number | null {
  if (body.rates) return body.rates.writtenPerMin === null ? null : body.rates.writtenPerMin / 60;
  const value = body.rateLabel?.match(/^(?:at least\s+)?(\d+(?:\.\d+)?)\s+tok\/s(?:\s|$)/i)?.[1];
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

/** Integrate phase across rate changes. A pause never sends a body back to zero. */
export class OrbitPhases {
  private readonly phases = new Map<
    string,
    { angle: number; period: number | null; time: number }
  >();
  moving = false;
  begin() {
    this.moving = false;
  }
  phase(body: Pick<Body, 'id' | 'status' | 'rateLabel'>, now: number, enabled: boolean) {
    const period =
      enabled && body.status === 'working' ? orbitalPeriodMs(reportedTokenRate(body)) : null;
    const prev = this.phases.get(body.id);
    const dt = prev ? Math.max(0, now - prev.time) : 0;
    const angle =
      ((prev?.angle ?? 0) + (prev?.period && dt < 500 ? (dt * 2 * Math.PI) / prev.period : 0)) %
      (2 * Math.PI);
    this.phases.set(body.id, { angle, period, time: now });
    this.moving ||= period !== null;
    return angle;
  }
  prune(live: ReadonlyMap<string, Body>) {
    for (const key of this.phases.keys()) if (!live.has(key)) this.phases.delete(key);
  }
}
