import { describe, expect, test } from 'bun:test';
import { demoAgentWork } from '../../../../../src/mods/simian-space/model/demo/agent-work.ts';
import { demoTrail } from '../../../../../src/mods/simian-space/model/demo/system-day.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';

const NOW = Date.parse('2026-12-31T12:00:00Z');

describe('invented work of demo agents', () => {
  test('one with several pull requests, one with none, and one whose program notes none', () => {
    const bodies = new Map(buildDemoSnapshot(NOW).bodies.map((body) => [body.address, body]));
    const several = demoAgentWork('orbital-west/t1', NOW);
    expect(bodies.get('orbital-west/t1')?.software).toBe('Claude Code');
    expect(several?.pullRequests?.links.length).toBeGreaterThan(5);
    expect(several?.pullRequests?.elsewhere).toBe(2);
    expect(demoTrail('orbital-west/t1', null, NOW).pullRequests).toEqual(
      several?.pullRequests as never,
    );
    const outcomes = several?.outcomes ?? [];
    expect(
      outcomes.map(({ repository, number, firstMs }) => ({ repository, number, firstMs })),
    ).toEqual(several?.pullRequests?.links as never);
    expect(new Set(outcomes.map((item) => item.outcome.kind))).toEqual(
      new Set(['merged', 'not-merged', 'not-known']),
    );
    expect(new Set(outcomes.map((item) => item.closedIssues.kind))).toEqual(
      new Set(['known', 'none', 'not-known']),
    );
    for (const { outcome, firstMs } of outcomes) {
      expect(firstMs).toBeGreaterThan(NOW - 60 * 3_600_000);
      if (outcome.kind === 'merged') expect(outcome.atMs).toBeGreaterThan(firstMs);
    }

    expect(bodies.get('orbital-west/t4')?.software).toBe('Claude Code');
    expect(demoAgentWork('orbital-west/t4', NOW)?.pullRequests).toEqual({
      links: [],
      elsewhere: 0,
      atLeast: false,
    });
    expect(bodies.get('forge-east/t9')?.software).toBe('Codex');
    expect(demoAgentWork('forge-east/t9', NOW)?.pullRequests).toBeNull();
    expect(demoAgentWork('orbital-west/t3', NOW)).toBeNull();
  });
});
