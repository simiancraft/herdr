import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../src/mods/simian-space/model/activity/build.ts';
import type { ActivityRange } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildDemoActivity } from '../../../../../src/mods/simian-space/model/demo/activity-data.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { HOUR, localMs, MINUTE } from '../activity/fixtures.ts';

const anchor = localMs(2026, 6, 16, 9);

function demo(range: ActivityRange, nowMs = anchor) {
  const snapshot = buildDemoSnapshot(anchor);
  const data = buildDemoActivity(anchor, nowMs, snapshot.factories);
  return {
    snapshot,
    data,
    view: buildActivity({ ...data, agents: snapshot.bodies, nowMs, range }),
  };
}

describe('model/demo/activity-data', () => {
  test('two weeks with gaps: days that nobody watched and a night read afterwards', () => {
    const { view, data } = demo('14d');
    expect(data.days.length).toBeLessThan(14);
    expect(data.days.length).toBeGreaterThan(9);
    expect(view.coverage.coverage).toBe('part');
    const night = demo('24h').view;
    expect(night.coverage.coverage).toBe('part');
    const rings = night.agentLanes.flatMap((lane) =>
      lane.moments.filter((moment) => moment.source === 'read-afterwards'),
    );
    expect(rings.length).toBeGreaterThan(10);
  });

  test('every tile has a number since a last visit in the evening', () => {
    const { view, data } = demo('24h');
    expect(anchor - data.lastVisitMs).toBe(9 * HOUR + 15 * MINUTE);
    const { needsYou, finishedTurns, merged, closed } = view.tiles;
    expect(needsYou.agents.count).toBeGreaterThan(0);
    for (const count of [
      finishedTurns.data.known && finishedTurns.data.turns.count,
      merged.data.known && merged.data.items.count,
      closed.data.known && closed.data.items.count,
    ]) {
      expect(count).toBeGreaterThan(0);
    }
    expect(view.factoryLanes.length).toBeGreaterThan(1);
  });

  test('what an agent does now in the record is what the demo agent reports', () => {
    const { view, snapshot } = demo('1h');
    for (const body of snapshot.bodies) {
      const lane = view.agentLanes.find((item) => item.now.present && item.now.bodyId === body.id);
      const last = lane?.stretches.at(-1);
      if (last === undefined || last.state === 'unobserved') continue;
      const expected =
        body.status === 'working' ? 'working' : body.status === 'blocked' ? 'waiting' : 'idle';
      expect([body.label, last.state]).toEqual([body.label, expected]);
    }
  });

  test('time goes on: later the visit is longer and nothing else changed', () => {
    const { view } = demo('1h', anchor + 10 * MINUTE);
    expect(view.axis.toMs).toBe(anchor + 10 * MINUTE);
    for (const lane of view.agentLanes) {
      const last = lane.stretches.at(-1);
      if (last !== undefined) expect(last.toMs).toBe(anchor + 10 * MINUTE);
    }
  });
});
