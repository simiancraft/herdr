import { describe, expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  ALL_ARROW_STEPS,
  buildSeriesRows,
  chartDimension,
  chartGuides,
  chartIndex,
  chartPlotBox,
  createChartDatum,
  createChartMemo,
  describeActiveDatum,
  describeChart,
  formatChartNumber,
  formatChartValue,
  gapShapes,
  handleChartDatumKey,
  handleChartReadingKey,
  pickEvenly,
  pickSpread,
  polylineShapes,
  renderChartHeader,
  SIDEWAYS_STEPS,
} = await import('../../../../src/lib/simian-herdr-ui/components/chart-parts.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');

describe('components/chart-parts', () => {
  test('sizes and positions stay usable whatever the caller passes', () => {
    expect(
      [undefined, Number.NaN, 10, 300.4, 9000].map((raw) => chartDimension(raw, 640, 280, 1400)),
    ).toEqual([640, 640, 280, 300, 1400]);
    expect([null, undefined, Number.NaN, -3, 1.9, 99].map((raw) => chartIndex(raw, 5))).toEqual([
      null,
      null,
      null,
      0,
      1,
      4,
    ]);
    expect(chartIndex(0, 0)).toBeNull();
    const margins = { left: 40, right: 30, top: 10, bottom: 20 };
    expect(chartPlotBox(200, 100, margins)).toEqual({ x: 40, y: 10, width: 130, height: 70 });
    expect(chartPlotBox(20, 10, margins)).toEqual({ x: 40, y: 10, width: 1, height: 1 });
  });

  test('rules cross the axis of values, and the dashed line crosses them where the reader is', () => {
    const tokens = resolveKitTokens();
    const plotBox = { x: 40, y: 10, width: 100, height: 50 };
    const base = { id: 'c', plotBox, ticks: [20, 60], readingId: 'here', tokens };
    const drawn = (valueAxis: 'x' | 'y', readingAt: number | undefined) =>
      chartGuides({ ...base, valueAxis, readingAt }).map(({ id, points }) => [id, points]);
    expect(drawn('y', 70)).toEqual([
      [
        'c-grid-0',
        [
          [40, 20],
          [140, 20],
        ],
      ],
      [
        'c-grid-1',
        [
          [40, 60],
          [140, 60],
        ],
      ],
      [
        'c-here',
        [
          [70, 10],
          [70, 60],
        ],
      ],
    ]);
    expect(drawn('x', 30)).toEqual([
      [
        'c-grid-0',
        [
          [20, 10],
          [20, 60],
        ],
      ],
      [
        'c-grid-1',
        [
          [60, 10],
          [60, 60],
        ],
      ],
      [
        'c-here',
        [
          [40, 30],
          [140, 30],
        ],
      ],
    ]);
    expect(drawn('x', undefined)).toHaveLength(2);
  });

  test('moves the active datum, unless it is canceled or belongs to the caller', () => {
    const place = {
      active: null as number | null,
      count: 3,
      controlled: false,
      cancel: false,
      around: false,
    };
    const reports: unknown[] = [];
    const datumOf = () =>
      createChartDatum({
        read: () => ({ active: place.active, initial: 1, count: place.count }),
        isControlled: () => place.controlled,
        report: (index, details) => {
          reports.push([index, details.reason, details.source]);
          if (place.cancel) details.cancel();
        },
        keep: (index) => {
          place.active = index;
        },
        around: place.around,
      });
    const datum = datumOf();
    expect([datum.step(-1), place.active]).toEqual([true, 2]);
    expect([datum.step(1), datum.step(0), place.active]).toEqual([false, false, 2]);
    expect([datum.step(Number.NEGATIVE_INFINITY), place.active]).toEqual([true, 0]);
    expect([datum.last(), datum.first(), datum.point(1, 'pointer-move'), place.active]).toEqual([
      true,
      true,
      true,
      1,
    ]);
    expect([datum.clear(), datum.clear(), place.active]).toEqual([true, false, null]);
    expect([datum.reset(), place.active]).toEqual([true, 1]);
    expect(reports).toEqual([
      [2, 'arrow-key', 'pointer'],
      [0, 'arrow-key', 'pointer'],
      [2, 'end-key', 'pointer'],
      [0, 'home-key', 'pointer'],
      [1, 'pointer-move', 'pointer'],
      [null, 'escape-key', 'pointer'],
      [1, 'reset', 'programmatic'],
    ]);

    place.around = true;
    expect([datumOf().step(2), place.active, datumOf().step(-1), place.active]).toEqual([
      true,
      0,
      true,
      2,
    ]);
    place.cancel = true;
    expect([datum.first(), place.active]).toEqual([false, 2]);
    place.cancel = false;
    place.controlled = true;
    expect([datum.set(0), datum.reset(), place.active]).toEqual([true, false, 2]);
    place.controlled = false;
    place.count = 0;
    expect([datum.step(1), datum.last(), place.active]).toEqual([false, true, null]);
  });

  test('thins labels evenly and keeps both ends', () => {
    const items = Array.from({ length: 13 }, (_unused, index) => index);
    expect(pickEvenly(items, 13)).toEqual(items);
    expect(pickEvenly(items, 8)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(pickEvenly(items, 5)).toEqual([0, 3, 6, 9, 12]);
    for (let count = 2; count < 13; count += 1) {
      const picked = pickEvenly(items, count);
      expect(picked.length).toBeLessThanOrEqual(count);
      expect([picked[0], picked[picked.length - 1]]).toEqual([0, 12]);
    }
    expect(pickEvenly(items, 0)).toEqual([0, 12]);
    for (const count of [0, 1, 1.9]) {
      expect(pickEvenly(['first', 'last'], count)).toEqual(['first', 'last']);
      expect(pickEvenly(['only'], count)).toEqual(['only']);
    }
    expect(pickSpread(items, 13)).toBe(items);
    expect(pickSpread(items, 8)).toEqual([0, 2, 3, 5, 7, 9, 10, 12]);
    expect(pickSpread(items, 1)).toEqual([0, 12]);
  });

  test('keys move the reading, and Escape is left alone when nothing is read', () => {
    const moves: string[] = [];
    const press = (key: string, reading: boolean): boolean => {
      let stopped = false;
      const note = (name: string) => () => moves.push(name) > 0;
      handleChartReadingKey(
        {
          key,
          stopPropagation: () => {
            stopped = true;
          },
        },
        reading,
        {
          step: (delta) => moves.push(`step ${delta}`) > 0,
          first: note('first'),
          last: note('last'),
          clear: note('clear'),
        },
      );
      return stopped;
    };
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Escape'];
    expect(keys.map((key) => press(key, true))).toEqual([true, true, true, true, true]);
    expect(moves).toEqual(['step 1', 'step -1', 'first', 'last', 'clear']);
    expect(press('Escape', false)).toBe(false);
    expect(press('a', true)).toBe(false);
    expect(moves.length).toBe(5);
  });

  test('arrows step along a row or all around, and the event stops before the move', () => {
    const seen: unknown[] = [];
    const press = (key: string, active: boolean, steps: typeof SIDEWAYS_STEPS): unknown[] => {
      seen.length = 0;
      const note = (name: string) => (details: unknown) => seen.push(name, details) > 0;
      handleChartDatumKey({ key, stopPropagation: () => seen.push('stop') }, active, steps, {
        step: (delta, details) => seen.push(delta, details) > 0,
        first: note('first'),
        last: note('last'),
        clear: note('clear'),
      });
      return [...seen];
    };
    const by = (reason: string) => ({ reason, source: 'keyboard' });
    expect(press('ArrowRight', false, SIDEWAYS_STEPS)).toEqual(['stop', 1, by('arrow-key')]);
    expect(press('ArrowUp', false, ALL_ARROW_STEPS)).toEqual(['stop', -1, by('arrow-key')]);
    expect(press('ArrowUp', false, SIDEWAYS_STEPS)).toEqual([]);
    expect(press('Home', false, SIDEWAYS_STEPS)).toEqual(['stop', 'first', by('home-key')]);
    expect(press('End', false, SIDEWAYS_STEPS)).toEqual(['stop', 'last', by('end-key')]);
    expect(press('Escape', true, SIDEWAYS_STEPS)).toEqual(['stop', 'clear', by('escape-key')]);
    expect(press('Escape', false, SIDEWAYS_STEPS)).toEqual([]);
  });

  test('a tooltip row without a known value stays null', () => {
    const series = [0, 1, 2].map((seriesIndex) => ({
      id: `s${seriesIndex}`,
      label: `S${seriesIndex}`,
      seriesIndex,
      colorKey: 'series1' as const,
      marker: 'x',
    }));
    const values = [1.5, Number.NaN, undefined];
    const rows = buildSeriesRows(series, (index) => values[index], 'ms', formatChartNumber);
    expect(rows.map(({ value }) => value)).toEqual(['1.5', null, null]);
    expect(rows[0]).toMatchObject({ id: 's0', label: 'S0', unit: 'ms', marker: 'x' });
  });

  test('has a header only with a title or a subtitle', () => {
    const tokens = resolveKitTokens();
    expect(renderChartHeader('c', undefined, '', tokens)).toBeNull();
    const header = renderChartHeader('c', '', 'Under', tokens) as unknown as InspectableNode;
    expect(header.childNodes.map(({ idName }) => idName)).toEqual(['c-subtitle']);
  });

  test('keeps a value until something in its key changes', () => {
    const keep = createChartMemo<{ readonly n: number }>();
    let built = 0;
    const read = (...key: readonly unknown[]) => keep(key, () => ({ n: ++built }));
    const first = read(1, 'a', Number.NaN);
    expect(read(1, 'a')).not.toBe(first);
    const second = read(1, 'b');
    expect(read(1, 'b')).toBe(second);
    expect(read(1, 'b', undefined)).not.toBe(second);
  });

  test('speaks a chart and writes plain numbers', () => {
    expect(describeChart('Level', 1, ['line', 'lines'])).toBe('Level, 1 line');
    expect(describeChart('Level', 0, ['line', 'lines'], 'at 3: 4')).toBe('Level, 0 lines, at 3: 4');
    expect(describeActiveDatum('slice', 'North')).toBe('active slice North');
    expect([undefined, ''].map((label) => describeActiveDatum('slice', label))).toEqual([
      undefined,
      undefined,
    ]);
    expect([3, 0.1 + 0.2, -1.005, 12.345].map(formatChartNumber)).toEqual([
      '3',
      '0.3',
      '-1',
      '12.35',
    ]);
  });

  test('draws lines with one look as one shape, and nothing for no lines', () => {
    const look = { strokeColor: '#ffffff', strokeWidth: 1 } as const;
    expect(polylineShapes('none', [], look)).toEqual([]);
    const a = [
      [0, 0],
      [1, 1],
    ] as const;
    expect(polylineShapes('two', [a, a], look)).toEqual([
      { id: 'two', points: a, moreLines: [a], ...look },
    ]);
    const tokens = resolveKitTokens();
    expect(gapShapes('gap', [], 0, 100, tokens)).toEqual([]);
    const shapes = gapShapes('gap', [{ left: 10, right: 40, label: undefined }], 0, 100, tokens);
    expect(shapes.map(({ id }) => id)).toEqual(['gap-hatch', 'gap-edges']);
  });

  test('a value is written the way the caller asked for, or as a plain number', () => {
    expect(formatChartValue(12.345, (value) => `${value} kg`)).toBe('12.345 kg');
    expect(formatChartValue(12.345, undefined)).toBe('12.35');
  });
});
