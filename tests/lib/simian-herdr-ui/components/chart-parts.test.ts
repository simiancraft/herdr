import { describe, expect, test } from 'bun:test';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  chartDimension,
  chartIndex,
  chartPlotBox,
  createChartMemo,
  describeChart,
  formatChartNumber,
  gapShapes,
  handleChartReadingKey,
  pickEvenly,
  polylineShapes,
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
});
