import { describe, expect, test } from 'bun:test';
import { AGENT_USAGE_OFF_LINES } from '../../../../../src/mods/simian-space/model/format/usage.ts';
import {
  NO_SCAN_GAPS,
  scanGaps,
} from '../../../../../src/mods/simian-space/model/select/scan-gaps.ts';
import type { Body, Machine } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody } from './fixtures.ts';

const RATES = { readPerMin: 1_000, readCachedPerMin: 0, writtenPerMin: 10, rateCovered: true };
const CONTEXT = { contextUsed: 50, contextCapacity: 100 };

function gaps(usage: 'on' | 'off', ...planets: Partial<Body>[]) {
  const bodies = planets.map((planet, at) =>
    makeBody({ id: `p${at}`, address: `t${at}`, ...planet }),
  );
  const index = { peersBySystem: new Map([['sys-alpha', bodies]]), machineById: new Map() };
  return Object.fromEntries(scanGaps({ usage, bodies }, index, 'system', 'sys-alpha'));
}

describe('scans without a number', () => {
  test('one known number among the planets is enough, each scan for itself', () => {
    expect(gaps('on', {}, { rates: RATES, ...CONTEXT })).toEqual({});
    expect(Object.keys(gaps('on', {}, { rates: RATES }))).toEqual(['context']);
    expect(Object.keys(gaps('on', CONTEXT, {}))).toEqual(['consumption']);
    expect(Object.keys(gaps('on'))).toEqual(['consumption', 'context']);
  });

  test('a seen zero is a number; a zero that was seen in part, or tokens without a limit, is none', () => {
    const zero = { readPerMin: 0, readCachedPerMin: 0, writtenPerMin: 0 };
    expect(gaps('on', { rates: { ...zero, rateCovered: true }, ...CONTEXT })).toEqual({});
    expect(Object.keys(gaps('on', { rates: { ...zero, rateCovered: false }, ...CONTEXT }))).toEqual(
      ['consumption'],
    );
    expect(
      Object.keys(gaps('on', { rates: RATES, contextUsed: 500, contextCapacity: null })),
    ).toEqual(['context']);
  });

  test('what is missing is the switch while it is off, and the numbers while it is on', () => {
    expect(gaps('off', {})).toEqual({
      consumption: AGENT_USAGE_OFF_LINES,
      context: AGENT_USAGE_OFF_LINES,
    });
    expect(AGENT_USAGE_OFF_LINES).toContain('Settings > Data');
    const missing = gaps('on', {});
    // At 360 px a tooltip has room for about this many letters in one line.
    for (const words of [AGENT_USAGE_OFF_LINES, ...Object.values(missing)])
      for (const line of String(words).split('\n')) expect(line.length).toBeLessThan(50);
    expect(missing.consumption).toContain('token use');
    expect(missing.context).toContain('context');
  });

  test('the map asks every agent of a machine that is there', () => {
    const body = makeBody({ id: 'p', address: 't', machineId: 'm', rates: RATES, ...CONTEXT });
    const on = (connection: 'connected' | 'unavailable') => {
      const machine = { id: 'm', connection } as Machine;
      const index = { peersBySystem: new Map(), machineById: new Map([['m', machine]]) };
      const snapshot = {
        usage: 'on' as const,
        bodies: [makeBody({ id: 'q', address: 'u' }), body],
      };
      return [...scanGaps(snapshot, index, 'map', null).keys()];
    };
    expect(on('connected')).toEqual([]);
    expect(on('unavailable')).toEqual(['consumption', 'context']);
  });

  test('cards have none, and the answer stays the same object while the snapshot does', () => {
    const body = makeBody({ id: 'p', address: 't' });
    const snapshot = { usage: 'off' as const, bodies: [body] };
    const index = { peersBySystem: new Map([['a', [body]]]), machineById: new Map() };
    for (const place of ['all', 'galaxy', 'planet'] as const)
      expect(scanGaps(snapshot, index, place, 'a')).toBe(NO_SCAN_GAPS);
    const first = scanGaps(snapshot, index, 'system', 'a');
    expect(first.size).toBe(2);
    expect(scanGaps(snapshot, index, 'system', 'a')).toBe(first);
    expect(scanGaps({ ...snapshot }, index, 'system', 'a')).not.toBe(first);
  });
});
