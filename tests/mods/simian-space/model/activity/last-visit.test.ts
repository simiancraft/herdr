import { describe, expect, test } from 'bun:test';
import {
  joinVisits,
  parseVisitText,
  seeVisit,
  serializeVisit,
  VISIT_GAP_MS,
} from '../../../../../src/mods/simian-space/model/activity/last-visit.ts';
import { HOUR, localMs, MINUTE } from './fixtures.ts';

const now = localMs(2026, 6, 16, 9);

describe('model/activity/last-visit', () => {
  test('the first look has no visit before it', () => {
    expect(seeVisit(null, now)).toEqual({ seenAtMs: now, beforeMs: null });
  });

  test('a glance elsewhere belongs to the same visit; a longer absence starts a new one', () => {
    const first = { seenAtMs: now, beforeMs: now - HOUR };
    const soon = now + VISIT_GAP_MS - 1;
    expect(seeVisit(first, soon)).toEqual({ seenAtMs: soon, beforeMs: now - HOUR });
    const later = now + VISIT_GAP_MS;
    expect(seeVisit(first, later)).toEqual({ seenAtMs: later, beforeMs: now });
  });

  test('a clock that was set back leaves no visit in the future', () => {
    const record = { seenAtMs: now, beforeMs: now - MINUTE };
    const earlier = now - HOUR;
    expect(seeVisit(record, earlier)).toEqual({ seenAtMs: earlier, beforeMs: null });
  });

  test('two windows: the later look wins, and a known visit is not lost', () => {
    const own = { seenAtMs: now, beforeMs: null };
    const other = { seenAtMs: now - MINUTE, beforeMs: now - HOUR };
    expect(joinVisits(own, other)).toEqual({ seenAtMs: now, beforeMs: now - HOUR });
    expect(joinVisits(other, own)).toEqual({ seenAtMs: now, beforeMs: now - HOUR });
    expect(joinVisits(null, other)).toBe(other);
    expect(joinVisits(own, null)).toBe(own);
    expect(joinVisits(null, null)).toBeNull();
  });

  test('the stored text reads back; anything else is no visit', () => {
    const record = { seenAtMs: now, beforeMs: now - HOUR };
    expect(parseVisitText(serializeVisit(record))).toEqual(record);
    const first = { seenAtMs: now, beforeMs: null };
    expect(parseVisitText(serializeVisit(first))).toEqual(first);
    for (const text of [
      null,
      '',
      '{',
      '[]',
      JSON.stringify({ version: 2, ...record }),
      JSON.stringify({ version: 1, seenAtMs: 'today', beforeMs: null }),
      JSON.stringify({ version: 1, seenAtMs: now }),
      JSON.stringify({ version: 1, seenAtMs: now, beforeMs: -5 }),
    ]) {
      expect(parseVisitText(text)).toBeNull();
    }
  });
});
