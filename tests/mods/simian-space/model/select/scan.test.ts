import { describe, expect, test } from 'bun:test';
import {
  contextBand,
  scanEmphasis,
} from '../../../../../src/mods/simian-space/model/select/scan.ts';
import { makeBody } from './fixtures.ts';

describe('contextBand', () => {
  test('classifies ok, warm, and full at exact 0.65 and 0.85 boundaries', () => {
    expect(contextBand(0, 100)).toBe('ok');
    expect(contextBand(64, 100)).toBe('ok');
    expect(contextBand(649, 1000)).toBe('ok');
    expect(contextBand(65, 100)).toBe('warm');
    expect(contextBand(84, 100)).toBe('warm');
    expect(contextBand(849, 1000)).toBe('warm');
    expect(contextBand(85, 100)).toBe('full');
    expect(contextBand(100, 100)).toBe('full');
    expect(contextBand(120, 100)).toBe('full');
  });

  test('returns unknown for null, non-positive capacity, negative used, or non-finite values', () => {
    expect(contextBand(null, 100)).toBe('unknown');
    expect(contextBand(50, null)).toBe('unknown');
    expect(contextBand(null, null)).toBe('unknown');
    expect(contextBand(50, 0)).toBe('unknown');
    expect(contextBand(50, -10)).toBe('unknown');
    expect(contextBand(-1, 100)).toBe('unknown');
    expect(contextBand(Number.NaN, 100)).toBe('unknown');
    expect(contextBand(50, Number.POSITIVE_INFINITY)).toBe('unknown');
  });
});

describe('scanEmphasis', () => {
  test('emphasizes blocked, error, or blocked-moon bodies in attention scan', () => {
    const working = makeBody({ id: 'w', address: 't1', status: 'working' });
    const blocked = makeBody({ id: 'b', address: 't2', status: 'blocked' });
    const errored = makeBody({ id: 'e', address: 't3', status: 'error' });

    expect(scanEmphasis('attention', working, false)).toBe('quiet');
    expect(scanEmphasis('attention', working, true)).toBe('normal');
    expect(scanEmphasis('attention', blocked, false)).toBe('normal');
    expect(scanEmphasis('attention', errored, false)).toBe('normal');
  });

  test('returns normal for non-filtering scan modes', () => {
    const body = makeBody({ id: 'w', address: 't1', status: 'idle' });
    expect(scanEmphasis('activity', body, false)).toBe('normal');
    expect(scanEmphasis('communication', body, false)).toBe('normal');
    expect(scanEmphasis('consumption', body, false)).toBe('normal');
    expect(scanEmphasis('context', body, false)).toBe('normal');
    expect(scanEmphasis('ownership', body, false)).toBe('normal');
  });
});
