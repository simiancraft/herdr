import { describe, expect, test } from 'bun:test';
import {
  computeLaneBands,
  groupLaneMoments,
  type LaneMoment,
  type LaneSpan,
  type LaneStretch,
  type LaneStretchTone,
  type LaneTrack,
  laneReadingAtEdge,
  laneX,
  readLaneAt,
  stepLaneReading,
} from '../../../../src/lib/simian-herdr-ui/behaviors/lane-geometry.ts';
import { fastestMs } from '../../../fastest-ms.ts';

const SPAN: LaneSpan = { fromMs: 1_000, toMs: 2_000 };

function stretch(tone: LaneStretchTone, fromMs: number, toMs: number): LaneStretch {
  return { id: `${tone}@${fromMs}`, tone, label: tone, fromMs, toMs };
}

function moment(atMs: number, shape: LaneMoment['shape'] = 'dot'): LaneMoment {
  return { id: `${shape}@${atMs}`, shape, atMs, label: shape };
}

function trackOf(
  stretches: readonly LaneStretch[],
  moments: readonly LaneMoment[],
  width = 100,
): LaneTrack {
  return {
    span: SPAN,
    width,
    stretches,
    bands: computeLaneBands(stretches, SPAN, width),
    marks: groupLaneMoments(moments, SPAN, width),
  };
}

describe('behaviors/lane-geometry', () => {
  test('places times on the track, and nowhere on an empty span', () => {
    expect(laneX(1_250, SPAN, 200)).toBe(50);
    expect(laneX(900, SPAN, 200)).toBe(-20);
    expect(laneX(1_250, { fromMs: 5, toMs: 5 }, 200)).toBe(0);
    expect(computeLaneBands([stretch('solid', 5, 5)], { fromMs: 5, toMs: 5 }, 200)).toEqual([]);
    expect(groupLaneMoments([moment(5)], { fromMs: 5, toMs: 5 }, 200)).toEqual([]);
  });

  test('joins equal neighbours, cuts to the span, and leaves uncovered time without a band', () => {
    const bands = computeLaneBands(
      [
        stretch('thin', 500, 1_100),
        stretch('solid', 1_100, 1_200),
        stretch('solid', 1_200, 1_300),
        stretch('hatched', 1_500, 2_400),
      ],
      SPAN,
      100,
    );
    expect(bands).toEqual([
      { tone: 'thin', x0: 0, x1: 10 },
      { tone: 'solid', x0: 10, x1: 30 },
      { tone: 'hatched', x0: 50, x1: 100 },
    ]);
  });

  test('a column shows what took most of it; alert always shows', () => {
    const tone = (...stretches: LaneStretch[]) => computeLaneBands(stretches, SPAN, 1)[0]?.tone;
    expect(tone(stretch('hatched', 1_000, 1_600), stretch('solid', 1_600, 2_000))).toBe('hatched');
    expect(tone(stretch('solid', 1_000, 1_600), stretch('hatched', 1_600, 2_000))).toBe('solid');
    expect(tone(stretch('absent', 1_000, 1_600), stretch('hatched', 1_600, 2_000))).toBe('absent');
    expect(tone(stretch('thin', 1_000, 1_990), stretch('alert', 1_990, 2_000))).toBe('alert');
    expect(tone(stretch('thin', 1_000, 1_700), stretch('solid', 1_700, 2_000))).toBe('solid');
    expect(tone(stretch('thin', 1_000, 1_900), stretch('solid', 1_900, 2_000))).toBe('thin');
  });

  test('groups moments that would overlap into one counted mark and loses none', () => {
    const moments = [1_100, 1_110, 1_250, 1_270, 1_280, 1_900].map((atMs) => moment(atMs));
    const marks = groupLaneMoments(moments, SPAN, 200);
    expect(marks.map((mark) => mark.moments.length)).toEqual([2, 3, 1]);
    expect(marks.flatMap((mark) => mark.moments)).toEqual(moments);
    expect(marks[1]).toMatchObject({ x: 50, fromMs: 1_250, toMs: 1_280 });
  });

  test('leaves out moments outside the span and keeps those on its edges', () => {
    const marks = groupLaneMoments(
      [moment(999), moment(1_000), moment(2_000), moment(2_001)],
      SPAN,
      100,
    );
    expect(marks.map((mark) => mark.fromMs)).toEqual([1_000, 2_000]);
  });

  test('a mixed mark takes the shape with most to say', () => {
    const shape = (...moments: LaneMoment[]) => groupLaneMoments(moments, SPAN, 10)[0];
    expect(shape(moment(1_100, 'ring'), moment(1_101))?.shape).toBe('dot');
    expect(shape(moment(1_100, 'ring'), moment(1_101, 'diamond'))).toMatchObject({
      shape: 'diamond',
      tone: 'info',
    });
    expect(shape({ ...moment(1_100), tone: 'neutral' })?.tone).toBe('neutral');
  });

  test('reads the mark near the pointer on its row, and the stretch elsewhere', () => {
    const track = trackOf(
      [stretch('thin', 1_000, 1_500), stretch('solid', 1_500, 2_000)],
      [moment(1_200), moment(1_800)],
    );
    expect(readLaneAt(track, { x: 26, row: 'moments' })).toMatchObject({
      kind: 'moments',
      cursor: { x: 20 },
    });
    expect(readLaneAt(track, { x: 26, row: 'stretches' })).toMatchObject({
      kind: 'stretch',
      cursor: { x: 0 },
      stretch: { tone: 'thin' },
    });
    expect(readLaneAt(track, { x: 50, row: 'moments' })).toMatchObject({
      kind: 'stretch',
      cursor: { x: 50 },
      stretch: { tone: 'solid' },
    });
    expect(readLaneAt(trackOf([], []), { x: 10, row: 'stretches' })).toBeNull();
  });

  test('reads the stretch that is drawn, not a hidden sliver beside it', () => {
    const track = trackOf(
      [stretch('thin', 1_000, 1_504), stretch('hatched', 1_504, 2_000)],
      [],
      10,
    );
    expect(readLaneAt(track, { x: 5, row: 'stretches' })).toMatchObject({
      stretch: { tone: 'hatched' },
      cursor: { x: 5 },
    });
  });

  test('steps visit every stretch and mark in order, and the same ones on the way back', () => {
    const track = trackOf(
      [
        stretch('thin', 1_000, 1_300),
        stretch('solid', 1_300, 1_600),
        stretch('hatched', 1_600, 2_000),
      ],
      [moment(1_100), moment(1_450), moment(1_900)],
    );
    const name = (reading: ReturnType<typeof readLaneAt>) => {
      if (reading === null) return null;
      return reading.kind === 'stretch' ? reading.stretch.tone : reading.mark.fromMs;
    };
    const walk = (edge: 'first' | 'last', direction: 1 | -1) => {
      const seen: (string | number | null)[] = [];
      let reading = laneReadingAtEdge(track, edge);
      while (reading !== null && seen.length < 20) {
        seen.push(name(reading));
        reading = stepLaneReading(track, reading.cursor, direction);
      }
      return seen;
    };
    const forward = ['thin', 1_100, 'solid', 1_450, 'hatched', 1_900];
    expect(walk('first', 1)).toEqual(forward);
    expect(walk('last', -1)).toEqual([...forward].reverse());
  });

  test('stays fast with a long history on one lane', () => {
    const count = 20_000;
    const tones: readonly LaneStretchTone[] = ['solid', 'thin', 'alert', 'hatched'];
    const stretches = Array.from({ length: count }, (_, index) =>
      stretch(tones[index % 4] ?? 'thin', 1_000 + index / 20, 1_000 + (index + 1) / 20),
    );
    const bands = () => computeLaneBands(stretches, SPAN, 1_200);
    expect(fastestMs(100, bands)).toBeLessThan(100);
    expect(bands()).toEqual([{ tone: 'alert', x0: 0, x1: 1_200 }]);
  });
});
