import { describe, expect, test } from 'bun:test';
import {
  isNonNegativeSafeInt,
  isPositiveSafeInt,
  isRecord,
  readTrimmedNonEmpty,
} from '../../../../src/mods/simian-space/model/guards.ts';

describe('model/guards unknown-input guards', () => {
  test('isRecord accepts plain objects and rejects null, arrays, and primitives', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord(Object.create(null))).toBe(true);

    expect(isRecord(null)).toBe(false);
    expect(isRecord(undefined)).toBe(false);
    expect(isRecord([])).toBe(false);
    expect(isRecord(['a'])).toBe(false);
    expect(isRecord('text')).toBe(false);
    expect(isRecord(42)).toBe(false);
    expect(isRecord(true)).toBe(false);
    expect(isRecord(() => {})).toBe(false);
  });

  test('readTrimmedNonEmpty trims non-empty strings and rejects blank or non-string values', () => {
    expect(readTrimmedNonEmpty('hello')).toBe('hello');
    expect(readTrimmedNonEmpty('  padded  ')).toBe('padded');
    expect(readTrimmedNonEmpty('\tline\n')).toBe('line');

    expect(readTrimmedNonEmpty('')).toBeNull();
    expect(readTrimmedNonEmpty('   \t\n  ')).toBeNull();
    expect(readTrimmedNonEmpty(null)).toBeNull();
    expect(readTrimmedNonEmpty(undefined)).toBeNull();
    expect(readTrimmedNonEmpty(123)).toBeNull();
    expect(readTrimmedNonEmpty({})).toBeNull();
  });

  test('isNonNegativeSafeInt accepts 0 and positive safe integers and rejects negatives, floats, and unsafe numbers', () => {
    expect(isNonNegativeSafeInt(0)).toBe(true);
    expect(isNonNegativeSafeInt(1)).toBe(true);
    expect(isNonNegativeSafeInt(Number.MAX_SAFE_INTEGER)).toBe(true);

    expect(isNonNegativeSafeInt(-1)).toBe(false);
    expect(isNonNegativeSafeInt(1.5)).toBe(false);
    expect(isNonNegativeSafeInt(Number.NaN)).toBe(false);
    expect(isNonNegativeSafeInt(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isNonNegativeSafeInt(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isNonNegativeSafeInt('0')).toBe(false);
    expect(isNonNegativeSafeInt(null)).toBe(false);
  });

  test('isPositiveSafeInt accepts positive safe integers and rejects 0, negatives, floats, and unsafe numbers', () => {
    expect(isPositiveSafeInt(1)).toBe(true);
    expect(isPositiveSafeInt(42)).toBe(true);
    expect(isPositiveSafeInt(Number.MAX_SAFE_INTEGER)).toBe(true);

    expect(isPositiveSafeInt(0)).toBe(false);
    expect(isPositiveSafeInt(-5)).toBe(false);
    expect(isPositiveSafeInt(2.5)).toBe(false);
    expect(isPositiveSafeInt(Number.NaN)).toBe(false);
    expect(isPositiveSafeInt(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isPositiveSafeInt(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isPositiveSafeInt('1')).toBe(false);
    expect(isPositiveSafeInt(undefined)).toBe(false);
  });
});
