import { describe, expect, test } from 'bun:test';
import {
  buildCommittedValues,
  collectDirtyIds,
  countGroupDirty,
  evaluateSettingError,
  findSettingSpec,
  formatSettingValue,
  hasAnyValidationError,
  mergeMissingDefaults,
  type PreferenceGroupSpec,
  type PreferenceSettingSpec,
  resolveActiveGroupId,
  sameRecordValues,
} from '../../../../src/lib/simian-herdr-ui/components/preferences/preferences-draft.ts';

const saves: PreferenceSettingSpec = {
  kind: 'boolean',
  id: 'saves',
  label: 'Save by itself',
  defaultValue: true,
};
const pace: PreferenceSettingSpec = {
  kind: 'choice',
  id: 'pace',
  label: 'Pace',
  options: [{ value: 'slow', label: 'Slow' }],
  defaultValue: 'slow',
};
const limit: PreferenceSettingSpec = {
  kind: 'number',
  id: 'limit',
  label: 'Limit',
  unit: '%',
  defaultValue: 80,
};
const address: PreferenceSettingSpec = {
  kind: 'text',
  id: 'address',
  label: 'Address',
  defaultValue: 'https://example.org',
  validate: (text) => (text.startsWith('https://') ? null : ' Begin with https:// '),
};
const first: PreferenceGroupSpec = { id: 'first', title: 'First', settings: [saves, pace] };
const second: PreferenceGroupSpec = { id: 'second', title: 'Second', settings: [limit, address] };
const groups = [first, second];
const defaults = { saves: true, pace: 'slow', limit: 80, address: 'https://example.org' };

describe('preferences draft', () => {
  test('missing values take their default, and given ones stay', () => {
    expect(buildCommittedValues(groups)).toEqual(defaults);
    expect(buildCommittedValues(groups, { limit: 50 })).toEqual({ ...defaults, limit: 50 });
    expect(mergeMissingDefaults(groups, { saves: false })).toEqual({ ...defaults, saves: false });
    expect(mergeMissingDefaults(groups, defaults)).toBe(defaults);
  });

  test('a changed value counts, and one changed back does not', () => {
    const draft = { ...defaults, saves: false, limit: 50 };
    expect(collectDirtyIds(groups, defaults, draft)).toEqual(['saves', 'limit']);
    expect(countGroupDirty(first, defaults, draft)).toBe(1);
    expect(collectDirtyIds(groups, defaults, { ...draft, saves: true, limit: 80 })).toEqual([]);
    expect(sameRecordValues(defaults, { ...defaults })).toBe(true);
    expect(sameRecordValues(defaults, draft)).toBe(false);
  });

  test('only a text with a rule can be wrong, and its message is trimmed', () => {
    expect(evaluateSettingError(address, 'ftp://example.org')).toBe('Begin with https://');
    expect(evaluateSettingError(address, undefined)).toBeNull();
    expect(evaluateSettingError(limit, -1)).toBeNull();
    expect(hasAnyValidationError(groups, defaults)).toBe(false);
    expect(hasAnyValidationError(groups, { ...defaults, address: '' })).toBe(true);
  });

  test('values are written out as words', () => {
    expect(formatSettingValue(saves, false)).toBe('Disabled');
    expect(formatSettingValue(pace, 'slow')).toBe('Slow');
    expect(formatSettingValue(limit, 50)).toBe('50%');
    expect(formatSettingValue({ ...limit, unit: 'MB' }, 50)).toBe('50 MB');
    expect(formatSettingValue(address, '')).toBe('empty');
  });

  test('an unknown group falls back to the first, and an unknown setting to nothing', () => {
    expect(resolveActiveGroupId(groups, 'second')).toBe('second');
    expect(resolveActiveGroupId(groups, 'gone')).toBe('first');
    expect(resolveActiveGroupId([])).toBe('');
    expect(findSettingSpec(groups, 'limit')).toBe(limit);
    expect(findSettingSpec(groups, 'gone')).toBeUndefined();
  });
});
