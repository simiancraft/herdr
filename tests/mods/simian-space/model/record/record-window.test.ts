import { describe, expect, test } from 'bun:test';
import {
  axisEnd,
  openingPlace,
  placeAt,
  type RecordStretch,
  recordEnd,
  recordWindow,
  WINDOW_MS,
} from '../../../../../src/mods/simian-space/model/record/record-window.ts';
import {
  endLabelOf,
  recordTicks,
} from '../../../../../src/mods/simian-space/model/record/ticks.ts';
import {
  describeResets,
  describeScope,
  describeWindow,
  withEnd,
} from '../../../../../src/mods/simian-space/model/record/words.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** A Monday, 08:20 local time. */
const START = new Date(2026, 0, 12, 8, 20).getTime();

function stretch(hours: number, restHours = 0): RecordStretch {
  const toMs = START + hours * HOUR;
  return {
    fromMs: START,
    toMs,
    activeUntilMs: toMs - restHours * HOUR,
    until: null,
    beganEarlier: false,
  };
}

describe('model/record/record-window', () => {
  test('up to twelve hours are shown whole, and one minute more shows the last twelve', () => {
    const at = (hours: number) => recordWindow(stretch(hours), openingPlace(stretch(hours)));
    expect(at(12)).toEqual({ fromMs: START, toMs: START + WINDOW_MS, kind: 'whole' });
    expect(at(12 + 1 / 60)).toEqual({
      fromMs: START + MINUTE,
      toMs: START + MINUTE + WINDOW_MS,
      kind: 'latest',
    });
  });

  test('at the end it follows the time; left elsewhere it stays', () => {
    const left = placeAt(stretch(60), START + 5 * HOUR);
    for (const later of [60, 61, 70]) {
      expect(recordWindow(stretch(later), { kind: 'latest' }).toMs).toBe(START + later * HOUR);
      expect(recordWindow(stretch(later), left)).toEqual({
        fromMs: START + 5 * HOUR,
        toMs: START + 17 * HOUR,
        kind: 'earlier',
      });
    }
  });

  test('moved close to the end it stands at the end again, and never before the start', () => {
    expect(placeAt(stretch(60), START + 48 * HOUR - 4 * MINUTE)).toEqual({ kind: 'latest' });
    expect(placeAt(stretch(60), START + 48 * HOUR - 6 * MINUTE).kind).toBe('at');
    expect(placeAt(stretch(60), START - 9 * HOUR)).toEqual({ kind: 'at', fromMs: START });
  });

  test('after twelve hours of rest it opens at the last hours with something in them', () => {
    expect(openingPlace(stretch(60, 11.9))).toEqual({ kind: 'latest' });
    const rested = stretch(60, 20);
    const window = recordWindow(rested, openingPlace(rested));
    expect(window).toEqual({ fromMs: START + 28 * HOUR, toMs: START + 40 * HOUR, kind: 'earlier' });
    expect(describeWindow(rested, window)).toBe('No activity for 20 h · Tue 12:20 to Wed 00:20');
    expect(describeWindow(rested, recordWindow(rested, { kind: 'latest' }))).toBe(
      'No activity for 20 h · Last 12 of 60 h',
    );
    // Active for two hours only, then a long rest: the window begins with the record.
    expect(openingPlace(stretch(60, 58))).toEqual({ kind: 'at', fromMs: START });
  });

  test('says which hours are shown, and that the rate counts the whole session', () => {
    const long = stretch(60);
    expect(describeWindow(long, recordWindow(long, { kind: 'latest' }))).toBe('Last 12 of 60 h');
    expect(describeWindow(long, recordWindow(long, placeAt(long, START + HOUR)))).toBe(
      'Mon 09:20 to 21:20 · 12 of 60 h',
    );
    const whole = describeScope(long, recordWindow(long, { kind: 'latest' }));
    const some = { count: 53, everyMs: 65 * MINUTE, atLeast: false };
    expect(describeResets(some, whole)).toBe(
      'Reset about every 65 min, 53 resets in the whole session',
    );
    const none = { count: 0, everyMs: null, atLeast: false };
    expect(describeResets(none, whole)).toBe('No reset in the whole session');
  });

  test('numbers of a record that does not hold the whole session never claim to', () => {
    const cut = { ...stretch(60), beganEarlier: true };
    const resets = { count: 1_000, everyMs: 25 * MINUTE, atLeast: true };
    for (const window of [recordWindow(cut, { kind: 'latest' }), null])
      expect(describeResets(resets, describeScope(cut, window))).toBe(
        'Reset about every 25 min, at least 1000 resets in this record',
      );
    expect(describeScope(stretch(3), null)).toBe('');
  });

  test('an old record says when it ends, in the words and on the axis, and never "Now"', () => {
    const now = START + 60 * HOUR;
    const end = (hoursAgo: number, ended = false) =>
      recordEnd({ knownUntilMs: now - hoursAgo * HOUR }, now - hoursAgo * HOUR, now, ended);
    // Wednesday, 20:20. A record is read every five minutes.
    expect([0, 0.15].map((ago) => end(ago))).toEqual([null, null]);
    expect(end(0.2)).toBe('20:08');
    expect(end(0, true)).toBe('20:20');
    expect(end(30)).toBe('Tue 14:20');
    expect(end(24 * 8)).toBe('1/6 20:20');

    const old = { ...stretch(60, 20), until: end(5) };
    const last = recordWindow(old, { kind: 'latest' });
    expect(endLabelOf(old, last)).toBe('Until 15:20');
    expect(withEnd(old, describeWindow(old, last))).toBe('Known until 15:20 · Last 12 of 60 h');
    expect(endLabelOf(old, recordWindow(old, placeAt(old, START)))).toBeNull();
    expect(endLabelOf(stretch(60), last)).toBe('Now');
  });

  test('the clock of another machine does not decide whether a record is old', () => {
    const now = START + 60 * HOUR;
    const end = (behind: number, minutesAgo: number): string | null => {
      const readAtMs = now - minutesAgo * MINUTE;
      return recordEnd({ knownUntilMs: readAtMs - behind * MINUTE }, readAtMs, now, false);
    };
    for (const behind of [-30, 0, 4, 7, 12, 90]) {
      expect([0, 5, 10].map((ago) => end(behind, ago))).toEqual([null, null, null]);
      expect(end(behind, 11)).not.toBeNull();
    }
    // The end itself is told as that machine told it.
    expect(end(12, 11)).toBe('19:57');
    // After a reading that failed only the record says how old it is.
    const failed = (ago: number) =>
      recordEnd({ knownUntilMs: now - ago * MINUTE }, null, now, false);
    expect([failed(9), failed(11)]).toEqual([null, '20:09']);
  });

  test('the axis reaches now, to the minute, by the clock of the machine; an old one ends', () => {
    const readAtMs = START + 60 * HOUR;
    for (const ahead of [-30, 0, 12]) {
      const past = { knownUntilMs: readAtMs + ahead * MINUTE };
      const after = (minutes: number, read: number | null = readAtMs): number =>
        (axisEnd(past, read, readAtMs + minutes * MINUTE, null) - past.knownUntilMs) / MINUTE;
      expect([0, 0.9, 1, 4.7].map((minutes) => after(minutes))).toEqual([0, 0, 1, 4]);
      expect(axisEnd(past, readAtMs, readAtMs + 9 * HOUR, '20:20')).toBe(past.knownUntilMs);
    }
    // After a reading that failed, and never before the end of what is known.
    const past = { knownUntilMs: readAtMs };
    expect(axisEnd(past, null, readAtMs + 3 * MINUTE, null)).toBe(readAtMs + 3 * MINUTE);
    expect(axisEnd(past, null, readAtMs - 3 * MINUTE, null)).toBe(readAtMs);
  });

  test('labels no hour "Now" in a window that ends earlier', () => {
    const labels = (end: string | null): string[] =>
      recordTicks(START, START + WINDOW_MS, 660, end).map(({ label }) => label);
    expect(labels('Now').at(-1)).toBe('Now');
    expect(labels(null)).not.toContain('Now');
    expect(labels(null).at(-1)).toBe('20:00');
  });

  test('every label of an axis fits beside the longest one, and their steps are even', () => {
    // What the chart keeps of them: it makes room for the longest at every place.
    const kept = (labels: readonly string[], width: number): number =>
      Math.floor(width / (Math.max(...labels.map(({ length }) => length)) * 6.7 + 6));
    for (const end of ['Now', 'Until 20:09', 'Until Tue 20:09', 'Until 12/14 20:09', null]) {
      for (const width of [190, 330, 520, 820, 1360]) {
        for (const minutes of [0, 31, 59]) {
          const from = START + minutes * MINUTE;
          const ticks = recordTicks(from, from + WINDOW_MS, width, end);
          const labels = ticks.map(({ label }) => label);
          expect(labels.length).toBeLessThanOrEqual(Math.max(2, kept(labels, width)));
          const hours = (end === null ? ticks : ticks.slice(0, -1)).map(({ value }) => value);
          const steps = hours.slice(1).map((value, at) => value - (hours[at] ?? 0));
          expect(new Set(steps).size).toBeLessThanOrEqual(1);
          expect(hours.length).toBeGreaterThan(0);
        }
      }
    }
    expect(recordTicks(START, START + WINDOW_MS, 820, 'Now')).toHaveLength(12);
  });
});
