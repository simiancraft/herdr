import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { holdsItself } from '../../../mods/simian-space/kit-standin.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { PathBuilder } = await import('gpui-kit');
const { PathTrace } = await import('../../../../src/lib/simian-herdr-ui/adapter/path-trace.ts');

describe('adapter/path-trace', () => {
  const started = spyOn(PathBuilder, 'stroke');
  afterEach(() => {
    started.mockClear();
  });

  test('a finished path leaves no builder that holds itself', () => {
    const path = PathTrace.stroke(1, [3, 6])
      .polyline(
        [
          [0, 0],
          ['50%', 4],
        ],
        true,
      )
      .move_to(9, 9)
      .arc_to(2, 2, 0, false, true, 13, 9)
      .build();

    expect(started).toHaveBeenCalledTimes(1);
    for (const { value } of started.mock.results) expect(holdsItself(Object(value))).toBe(false);
    expect(path).toMatchObject({ dashed: [3, 6], contours: 2 });
    expect(holdsItself(PathBuilder.stroke(1))).toBe(true);
  });

  test('a moving ring has four quarter arcs at full precision, with no diameter chord', () => {
    const trace = PathTrace.stroke(1, [3, 6]);
    const arcs = spyOn(trace, 'arc_to');
    for (const r of [86.65, 172.65, 258.65]) {
      for (let i = 0; i < 36; i++) {
        const x = i / 36;
        const y = 31 - x;
        trace.circle(x, y, r);
        expect(arcs.mock.calls.map((args) => args.slice(5))).toEqual([
          [x, y - r],
          [x + r, y],
          [x, y + r],
          [x - r, y],
        ]);
        arcs.mockClear();
      }
    }
    expect(trace.build()).toMatchObject({ contours: 108, dashed: [3, 6] });
  });

  test('a trace with nothing drawn is empty and starts no path', () => {
    const trace = PathTrace.stroke(1, [3, 6]);
    expect(trace.empty).toBe(true);
    expect(trace.polyline([], true).empty).toBe(true);
    expect(started).not.toHaveBeenCalled();
    expect(trace.move_to(1, 1).empty).toBe(false);
  });

  test('what is drawn after the path is built begins a new one', () => {
    const trace = PathTrace.stroke(1).move_to(0, 0).line_to(1, 1).move_to(2, 2);
    expect(trace.build()).toMatchObject({ contours: 2 });
    expect(trace.empty).toBe(true);
    expect(trace.move_to(5, 5).build()).toMatchObject({ contours: 1 });
  });
});
