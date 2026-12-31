import {
  type FlowRange,
  type FlowStep,
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from './summary.ts';

interface Profile {
  readonly turns: readonly number[];
  readonly waitMinutes: readonly number[];
  readonly phase: number;
}

// The final six intervals match the demo's visible work and requests.
const profiles = new Map<string, Profile>(
  Object.entries({
    'planet-arch': { turns: [2, 1, 3, 0, 0, 0], waitMinutes: [0, 1, 0, 0, 0, 0], phase: 2 },
    'moon-schema': { turns: [1, 2, 0, 1, 2, 0], waitMinutes: [0, 0, 2, 0, 0, 4], phase: 3 },
    'planet-design': { turns: [3, 2, 4, 2, 0, 0], waitMinutes: [0, 0, 0, 0, 0, 0], phase: 7 },
    'planet-review': { turns: [0, 1, 2, 1, 3, 4], waitMinutes: [0, 2, 0, 0, 0, 0], phase: 5 },
    'planet-forge': { turns: [2, 0, 1, 2, 1, 0], waitMinutes: [1, 5, 2, 0, 0, 0], phase: 11 },
  }),
);

/** Demo only. All ranges are slices of one invented record, with one unavailable agent. */
export function demoFlow(bodyId: string, range: FlowRange, nowMs: number): FlowSummary {
  const profile = profiles.get(bodyId);
  const empty = flowSummary(range, nowMs, []);
  if (!profile?.turns || empty.endMs === 0) return empty;
  const steps: FlowStep[] = [];
  for (let at = empty.endMs - STEP_MS, i = 0; at >= empty.startMs; at -= STEP_MS, i++) {
    const day = Math.floor(i / 288);
    const hour = Math.floor(i / 12) % 24;
    // The capture stops for one hour in the last 24 hours and for one full day last week.
    if ((hour === 9 && day === 0) || day === 7) continue;
    const rhythm = (day * 7 + hour * 3 + profile.phase) % 13;
    const busy = hour < 9 || hour >= 19;
    const finishedTurns =
      i < 6 ? (profile.turns[5 - i] ?? 0) : busy && rhythm > 1 ? (rhythm + i) % 3 : 0;
    const waitingSeconds =
      i < 6 ? (profile.waitMinutes[5 - i] ?? 0) * 60 : busy && (i + rhythm) % 17 === 0 ? 120 : 0;
    steps.push({ startMs: at, finishedTurns, waitingSeconds, coveredSeconds: STEP_MS / 1000 });
  }
  return flowSummary(range, nowMs, steps);
}
