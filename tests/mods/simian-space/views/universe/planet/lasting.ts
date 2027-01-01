import {
  type AgentTrailState,
  type TrailBucket,
  trailContext,
} from '../../../../../../src/mods/simian-space/model/session/trail.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * A record of some hours that ended with a rest, in the form the reader gives it: whole UTC hours
 * up to a day ago, five minutes each since then, and only where something happened.
 */
export function lasting(nowMs: number, hours: number, restHours = 0): AgentTrailState {
  const fromMs = nowMs - hours * HOUR;
  const steps = Math.floor((hours - restHours) * 6);
  return {
    kind: 'ready',
    readAtMs: nowMs,
    trail: {
      knownFromMs: fromMs,
      knownUntilMs: nowMs,
      sessionStartMs: fromMs,
      contextLimit: 200_000,
      context: trailContext(
        Array.from({ length: steps }, (_unused, at) => ({
          atMs: fromMs + at * 10 * MINUTE,
          used: 20_000 + (at % 9) * 18_000,
        })),
      ),
      resets: Array.from(
        { length: Math.floor(steps / 9) },
        (_unused, at) => fromMs + (at + 1) * 90 * MINUTE,
      ),
      buckets: bucketsOf(fromMs, nowMs, nowMs - restHours * HOUR),
      pullRequests: {
        links: [{ repository: 'sample/app', number: 12, firstMs: nowMs - 2 * HOUR }],
        elsewhere: 2,
        atLeast: false,
      },
    },
  };
}

function bucketsOf(fromMs: number, nowMs: number, untilMs: number): TrailBucket[] {
  const buckets: TrailBucket[] = [];
  const fineMs = Math.floor((nowMs - 24 * HOUR) / HOUR) * HOUR;
  let at = Math.floor(fromMs / HOUR) * HOUR;
  while (at < untilMs) {
    const span = at < fineMs ? HOUR : 5 * MINUTE;
    const count = span / MINUTE;
    buckets.push({
      fromMs: at,
      toMs: at + span,
      written: count * 100,
      readNew: count * 300,
      readCached: count * 4_000,
      toolCalls: count,
    });
    at += span;
  }
  return buckets;
}
