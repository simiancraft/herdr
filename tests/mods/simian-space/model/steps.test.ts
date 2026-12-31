import { describe, expect, test } from 'bun:test';
import {
  activitySteps,
  buildActivity,
} from '../../../../src/mods/simian-space/model/activity/build.ts';
import { buildDemoActivity } from '../../../../src/mods/simian-space/model/demo/activity-data.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import {
  buildRecordTimelines,
  recordTimelineSteps,
} from '../../../../src/mods/simian-space/model/history/aggregate.ts';
import { runSteps, type Steps } from '../../../../src/mods/simian-space/model/steps.ts';
import { HOUR, localMs } from './activity/fixtures.ts';

const now = localMs(2026, 6, 16, 9);

/** Runs steps with a pause at every chance, as a task does, and counts the pauses. */
function walk<Result>(steps: Steps<Result>): { readonly value: Result; readonly pauses: number } {
  let pauses = 0;
  let step = steps.next();
  while (!step.done) {
    pauses += 1;
    step = steps.next();
  }
  return { value: step.value, pauses };
}

describe('model/steps', () => {
  test('runs a calculation to its end and hands out what it returns', () => {
    const seen: number[] = [];
    function* count(): Steps<string> {
      for (const n of [1, 2, 3]) {
        seen.push(n);
        yield;
      }
      return 'done';
    }
    expect(runSteps(count())).toBe('done');
    expect(seen).toEqual([1, 2, 3]);
  });

  test('Activity built in steps is the same as built at once, and pauses for every agent', () => {
    const snapshot = buildDemoSnapshot(now);
    const { days, factories, lastVisitMs } = buildDemoActivity(now, now, snapshot.factories);
    for (const range of ['1h', '24h', '14d'] as const) {
      const input = { days, factories, agents: snapshot.bodies, nowMs: now, range, lastVisitMs };
      const { value, pauses } = walk(activitySteps(input));
      expect(value).toEqual(buildActivity(input));
      expect(pauses).toBeGreaterThan(days.length + 2 * value.agentLanes.length);
    }
    expect(walk(recordTimelineSteps(days, now)).value).toEqual(buildRecordTimelines(days, now));
    expect(now - lastVisitMs).toBeGreaterThan(9 * HOUR);
  });
});
