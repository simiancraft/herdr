import type { Body } from '../types.ts';

export function reportedTokenRate(body: Pick<Body, 'rates'>): number | null {
  const written = body.rates?.writtenPerMin;
  return written == null ? null : written / 60;
}

// Repeated context can dominate reads without any new document being processed.
export function mapTokensPerMinute({ rates }: Pick<Body, 'rates'>): number | null {
  if (rates?.readPerMin == null && rates?.writtenPerMin == null) return null;
  const fresh = Math.max(0, (rates?.readPerMin ?? 0) - (rates?.readCachedPerMin ?? 0));
  return fresh + (rates?.writtenPerMin ?? 0);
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
  stepMs = 1000;
  moving = false;
  begin() {
    this.stepMs = 1000;
    this.moving = false;
  }
  phase(body: Pick<Body, 'id' | 'status' | 'rates'>, now: number, enabled: boolean, radius = 0) {
    const period = enabled ? mapOrbitPeriod(body) : null;
    const prev = this.phases.get(body.id);
    const dt = prev ? Math.max(0, now - prev.time) : 0;
    const angle =
      ((prev?.angle ?? 0) + (prev?.period && dt < 1500 ? (dt * 2 * Math.PI) / prev.period : 0)) %
      (2 * Math.PI);
    this.phases.set(body.id, { angle, period, time: now });
    this.moving ||= period !== null;
    if (period && radius > 0) {
      // Travel at most three pixels per chord. Round down to avoid timer churn.
      const step = (3 * period) / (2 * Math.PI * radius);
      this.stepMs = Math.min(this.stepMs, Math.max(33, Math.floor(step / 10) * 10));
    }
    return angle;
  }
  prune(live: ReadonlyMap<string, Body>) {
    for (const key of this.phases.keys()) if (!live.has(key)) this.phases.delete(key);
  }
}

export function mapOrbitPeriod(body: Pick<Body, 'status' | 'rates'>): number | null {
  return body.status === 'working' ? mapPeriodMs(mapTokensPerMinute(body)) : null;
}

// A two-minute baseline narrows to 40 seconds only at 200k fresh tokens per minute.
function mapPeriodMs(tokensPerMinute: number | null): number | null {
  if (tokensPerMinute === null) return 120_000;
  if (!Number.isFinite(tokensPerMinute) || tokensPerMinute <= 0) return null;
  const activity = Math.min(1, tokensPerMinute / 200_000);
  const degreesPerSecond = 3 + 6 * activity;
  return 360_000 / degreesPerSecond;
}
