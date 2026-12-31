import { describe, expect, test } from 'bun:test';
import { buildActivity } from '../../../../../src/mods/simian-space/model/activity/build.ts';
import {
  type ActivityEvidence,
  findEvidence,
  isSameEvidence,
  shownEntries,
  shownMarks,
} from '../../../../../src/mods/simian-space/model/activity/evidence.ts';
import type { ActivityRange } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import {
  activity,
  agentKey,
  agentNow,
  change,
  day,
  HOUR,
  localMs,
  MINUTE,
  moment,
} from './fixtures.ts';

const now = localMs(2026, 6, 16, 9);
const BUILDER = agentKey('t1', now - 20 * HOUR);
const ASKER = agentKey('t2', now - 20 * HOUR);

/** One agent with five turns, one that waits, and a factory with two merges and an issue. */
function view(range: ActivityRange = '24h') {
  const turns = [170, 160, 100, 40, 20].flatMap((ago, i) => [
    change(now - (ago + 5) * MINUTE, BUILDER, 'done', 'working', i),
    change(now - ago * MINUTE, BUILDER, 'working', 'done', i + 1),
  ]);
  return buildActivity({
    days: [
      day(
        [{ startMs: now - 3 * HOUR, endMs: now }],
        [
          ...turns,
          change(now - 3 * HOUR, ASKER, null, 'working', 1),
          change(now - 12 * MINUTE, ASKER, 'working', 'blocked', 1),
        ].sort((a, b) => a.atMs - b.atMs),
      ),
    ],
    factories: [
      {
        id: 'demo',
        name: 'Demo works',
        repositoryActivity: activity(now, [
          moment('merged-pull-request', now - 30 * MINUTE, 3),
          moment('closed-issue', now - 50 * MINUTE, 2),
          moment('merged-pull-request', now - 2 * HOUR, 1),
        ]),
      },
    ],
    agents: [
      agentNow(BUILDER, 'Builder', { status: 'done' }),
      agentNow(ASKER, 'Asker', {
        status: 'blocked',
        sinceMs: now - 12 * MINUTE,
        blockedKind: 'question',
        blockedRequest: 'Which one?',
      }),
    ],
    nowMs: now,
    range,
    lastVisitMs: now - 3 * HOUR,
  });
}

describe('model/activity/evidence', () => {
  test('every number leads to exactly the marks and entries it was counted from', () => {
    const shown = view();
    const { finishedTurns, merged, closed, needsYou } = shown.tiles;
    if (!(finishedTurns.data.known && merged.data.known && closed.data.known)) {
      throw new Error('everything is known here');
    }
    const counts = {
      'needs-you': needsYou.agents.count,
      'finished-turns': finishedTurns.data.turns.count,
      merged: merged.data.items.count,
      closed: closed.data.items.count,
    } as const;
    expect(counts).toEqual({ 'needs-you': 1, 'finished-turns': 5, merged: 2, closed: 1 });
    for (const kind of ['needs-you', 'finished-turns', 'merged', 'closed'] as const) {
      const evidence: ActivityEvidence = { kind };
      const { keys, beforeRange } = findEvidence(shown, evidence);
      expect([kind, keys.size]).toEqual([kind, counts[kind]]);
      expect(beforeRange).toBe(0);
      const entries = shownEntries(shown, evidence, keys);
      const marks = entries.reduce((sum, entry) => sum + shownMarks(entry, evidence, keys), 0);
      expect(kind === 'needs-you' ? entries.length : marks).toBe(counts[kind]);
    }
  });

  test('without evidence everything is shown', () => {
    const shown = view();
    expect(shownEntries(shown, null, null)).toBe(shown.entries);
    for (const entry of shown.entries) {
      expect(shownMarks(entry, null, null)).toBe(entry.momentKeys.length);
    }
  });

  test('pressed marks count only themselves in the entry of their hour', () => {
    const shown = view();
    const lane = shown.agentLanes.find((item) => item.label === 'Builder');
    const pressed = lane?.moments.slice(0, 1).map((item) => item.key) ?? [];
    const evidence: ActivityEvidence = {
      kind: 'marks',
      laneKey: lane?.key ?? '',
      momentKeys: pressed,
    };
    const { keys } = findEvidence(shown, evidence);
    const entries = shownEntries(shown, evidence, keys);
    expect(entries.length).toBe(1);
    const [entry] = entries;
    if (entry === undefined) throw new Error('the marks have an entry');
    expect(entry.momentKeys.length).toBe(2);
    expect(shownMarks(entry, evidence, keys)).toBe(1);
  });

  test('a lane shows everything of its agent and nothing of another', () => {
    const shown = view();
    const lane = shown.agentLanes.find((item) => item.label === 'Builder');
    const evidence: ActivityEvidence = { kind: 'lane', laneKey: lane?.key ?? '' };
    const { keys } = findEvidence(shown, evidence);
    const entries = shownEntries(shown, evidence, keys);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => 'laneKey' in entry && entry.laneKey === lane?.key)).toBe(true);
  });

  test('says how many marks are older than the lanes show', () => {
    const shown = view('1h');
    expect(findEvidence(shown, { kind: 'finished-turns' }).beforeRange).toBe(3);
    expect(findEvidence(shown, { kind: 'merged' }).beforeRange).toBe(1);
    expect(findEvidence(shown, { kind: 'closed' }).beforeRange).toBe(0);
  });

  test('the same choice again is the same evidence', () => {
    const marks = (...momentKeys: string[]): ActivityEvidence => ({
      kind: 'marks',
      laneKey: 'a',
      momentKeys,
    });
    expect(isSameEvidence(null, null)).toBe(true);
    expect(isSameEvidence({ kind: 'merged' }, null)).toBe(false);
    expect(isSameEvidence({ kind: 'merged' }, { kind: 'merged' })).toBe(true);
    expect(isSameEvidence({ kind: 'merged' }, { kind: 'closed' })).toBe(false);
    expect(isSameEvidence(marks('1', '2'), marks('1', '2'))).toBe(true);
    expect(isSameEvidence(marks('1', '2'), marks('1'))).toBe(false);
    expect(isSameEvidence({ kind: 'lane', laneKey: 'a' }, { kind: 'lane', laneKey: 'a' })).toBe(
      true,
    );
    expect(isSameEvidence({ kind: 'lane', laneKey: 'a' }, { kind: 'lane', laneKey: 'b' })).toBe(
      false,
    );
  });
});
