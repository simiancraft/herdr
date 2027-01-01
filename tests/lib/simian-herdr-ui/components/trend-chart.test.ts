import { describe, expect, test } from 'bun:test';
import type {
  TrendChartApi,
  TrendChartPrimitiveInstance,
  TrendChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-chart.ts';
import type {
  TrendEvent,
  TrendLineInput,
} from '../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-plot.ts';
import type { MountedTreeDriver } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { pointerOver, pressPart } from '../pointer.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';
import { findCollisions } from '../trend-collisions.ts';

await setupKitTestEnv();

const { renderTrendChart, trendChartPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-chart.ts'
);
const { xToColumn } = await import(
  '../../../../src/lib/simian-herdr-ui/components/trend-chart/trend-plot.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { attrOfNode, collectNodeText, findDuplicateIds, findNodeById, findNodesBySlot } =
  await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const RED = '#ff0000';
const BLUE = '#0000ff';

function line(id: string, ys: readonly (number | null)[], extra?: Partial<TrendLineInput>) {
  return {
    id,
    label: `Line ${id}`,
    points: ys.map((y, x) => ({ x, y })),
    color: RED,
    mark: 'circle',
    dash: 'solid',
    emphasis: 'normal',
    ...extra,
  } as const satisfies TrendLineInput;
}

const BASE = {
  label: 'Water level',
  emptyLabel: 'Nothing measured yet.',
  domain: { min: 0, max: 10 },
  ticks: [
    { value: 0, label: 'Start' },
    { value: 5, label: 'Half' },
    { value: 10, label: 'End' },
  ],
  lines: [
    line('a', [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 100], { emphasis: 'strong' }),
    line('b', [50, 50, 50, 50, 50, 50, 50, 50, 50, 50, 50], { color: BLUE, dash: 'dashed' }),
  ],
  width: 640,
  height: 280,
} as const;

function need(view: MountedTreeDriver, id: string): RecordedNode {
  const node = findNodeById(view.root(), id);
  if (node === null) throw new Error(`${id} is not rendered`);
  return node as unknown as RecordedNode;
}

function textOf(view: MountedTreeDriver, id: string): string {
  const node = findNodeById(view.root(), id);
  return node === null ? '' : collectNodeText(node).join('|');
}

/** Mounts one chart that keeps its instance, so that a test can ask for its places in pixels. */
function mountChart(id: string, options: Partial<TrendChartRenderOptions>) {
  const all: TrendChartRenderOptions = { ...BASE, ...options, id };
  const instance: TrendChartPrimitiveInstance = trendChartPrimitive.create(all);
  const view = mountKit((ctx) => renderTrendChart(ctx, { ...all, instance }));
  const api: TrendChartApi = instance.api;
  return {
    view,
    api,
    pointer: pointerOver(view, `${id}-plotFrame`, need),
    /** The pixel of a value of one line. */
    pixel: (lineId: string, x: number): readonly [number, number] => {
      const vertex = api
        .getPlot()
        .lines.find((candidate) => candidate.id === lineId)
        ?.path.vertices.find((candidate) => candidate.x === x);
      if (vertex === undefined) throw new Error(`${lineId} has no point at ${x}`);
      return [vertex.px, vertex.py];
    },
  };
}

describe('components/trend-chart: labels below', () => {
  test('a label that would run into the last one is left out, and comes back with the room', () => {
    const marks = [
      [1.7, '06:00'],
      [4.2, '12:00'],
      [6.7, '18:00'],
      [9.2, '00:00'],
      [10, 'Now'],
    ] as const;
    const labelsAt = (width: number) => {
      const id = `tc-end-${width}`;
      const ticks = marks.map(([value, label]) => ({ value, label }));
      const { view } = mountChart(id, { width, ticks });
      try {
        return marks
          .map(([value]) => textOf(view, `${id}-tick-label-${value}`))
          .filter((text) => text !== '');
      } finally {
        view.dispose();
      }
    };
    expect(labelsAt(280)).toEqual(['06:00', '12:00', '18:00', 'Now']);
    expect(labelsAt(900)).toEqual(['06:00', '12:00', '18:00', '00:00', 'Now']);
  });
});

describe('components/trend-chart: reading', () => {
  test('the panel lists the lines at the nearest place, highest first, and leaving clears it', () => {
    const seen: (number | null)[] = [];
    const { view, pointer, api } = mountChart('tc-read', {
      onReadingChange: (x) => seen.push(x),
      formatX: (x) => `Day ${x}`,
    });
    try {
      expect(findNodeById(view.root(), 'tc-read-panel')).toBeNull();
      pointer.move(xToColumn(api.getPlot(), 2.2), 100);
      expect(textOf(view, 'tc-read-panel')).toBe('Day 2|Line b|50|Line a|30');
      pointer.move(xToColumn(api.getPlot(), 8), 100);
      expect(textOf(view, 'tc-read-panel')).toBe('Day 8|Line a|90|Line b|50');
      expect(findNodeById(view.root(), 'tc-read-guide')).not.toBeNull();
      expect(findDuplicateIds(view.root())).toEqual([]);
      pointer.leave();
      expect(findNodeById(view.root(), 'tc-read-panel')).toBeNull();
      expect(findNodeById(view.root(), 'tc-read-guide')).toBeNull();
      expect(seen).toEqual([2, 8, null]);
    } finally {
      view.dispose();
    }
  });

  test('arrow keys, Home, End, and Escape move the reading without a pointer', () => {
    const { view, api } = mountChart('tc-keys', {});
    try {
      view.focus('tc-keys-plotFrame');
      const steps: (number | null)[] = [];
      for (const key of ['ArrowRight', 'ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home']) {
        view.pressKey(key);
        steps.push(api.getActiveX());
      }
      expect(steps).toEqual([0, 1, 10, 10, 9, 0]);
      expect(attrOfNode(need(view, 'tc-keys-plotFrame'), 'aria-label')).toBe(
        'Water level, 2 lines, 0: Line b 50, Line a 10',
      );
      view.pressKey('Escape');
      expect(api.getActiveX()).toBeNull();
      view.pressKey('ArrowLeft');
      expect(api.getActiveX()).toBe(10);
    } finally {
      view.dispose();
    }
  });

  test('the panel stays inside the chart and off the guide at every place', () => {
    const { view, api } = mountChart('tc-panel', { width: 360, height: 200 });
    try {
      for (const x of api.getStops()) {
        api.setActiveX(x);
        view.rerender();
        const panel = need(view, 'tc-panel-panel');
        const argOf = (method: string): number => {
          const call = panel.calls.filter((candidate) => candidate.method === method).at(-1);
          return Number(call?.args[0]);
        };
        const left = argOf('left');
        const width = argOf('w');
        const guide = xToColumn(api.getPlot(), x);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left + width).toBeLessThanOrEqual(360);
        expect(argOf('top')).toBeGreaterThanOrEqual(0);
        expect(left > guide || left + width < guide).toBe(true);
      }
    } finally {
      view.dispose();
    }
  });

  test('in a narrow chart the panel keeps the room of its longest name at every place', () => {
    const named = { ...line('a', [10, 20, 30]), label: 'Northern archive' };
    const { view, api } = mountChart('tc-narrow', { width: 230, height: 200, lines: [named] });
    try {
      for (const x of api.getStops()) {
        api.setActiveX(x);
        view.rerender();
        const panel = need(view, 'tc-narrow-panel');
        const [left, width] = ['left', 'w'].map((method) =>
          Number(panel.calls.filter((call) => call.method === method).at(-1)?.args[0]),
        );
        expect(width).toBeGreaterThanOrEqual(named.label.length * 6.7 + 50);
        expect(left).toBeGreaterThanOrEqual(0);
        expect((left ?? 0) + (width ?? 0)).toBeLessThanOrEqual(230);
      }
    } finally {
      view.dispose();
    }
  });

  test('a line without a value at a place is not listed there, never as zero', () => {
    const { view, api } = mountChart('tc-hole', {
      lines: [line('a', [1, null, 3]), line('b', [5, 5, 5])],
    });
    try {
      api.setActiveX(1);
      view.rerender();
      expect(textOf(view, 'tc-hole-panel')).toBe('1|Line b|5');
    } finally {
      view.dispose();
    }
  });

  test('a line that knows its value between its points is read at every place', () => {
    const { view, api } = mountChart('tc-between', {
      lines: [
        line('a', [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 100], {
          valueAt: (x) => (x > 9 ? null : 7),
        }),
        {
          ...line('b', []),
          points: [
            { x: 0.5, y: 3 },
            { x: 9.5, y: 4 },
          ],
        },
      ],
      events: [{ x: 4.2, y: 7, lineId: 'a', label: 'Crossing', detail: 'a passes b' }],
    });
    try {
      api.setActiveX(0.5);
      expect(api.describe()).toEndWith(', 0.5: Line a 7, Line b 3');
      // Its own points come first; the caller fills what lies between them.
      api.setActiveX(1);
      expect(api.describe()).toEndWith(', 1: Line a 20');
      api.setActiveX(9.5);
      expect(api.describe()).toEndWith(', 9.5: Line b 4');
      // An event is read exactly where it happened, not at the nearest point.
      expect(api.getPlot().flags[0]?.stop).toBe(4.2);
    } finally {
      view.dispose();
    }
  });

  test('nothing can be read inside a gap, and its label is shown', () => {
    const { view, api, pointer } = mountChart('tc-gap', {
      gaps: [{ from: 3, to: 6, label: 'No signal' }],
    });
    try {
      expect(textOf(view, 'tc-gap-plotFrame')).toContain('No signal');
      expect(api.getStops()).toEqual([0, 1, 2, 3, 6, 7, 8, 9, 10]);
      pointer.move(xToColumn(api.getPlot(), 4), 100);
      expect(api.getActiveX()).toBe(3);
      for (const { path } of api.getPlot().lines) expect(path.segments.length).toBe(2);
    } finally {
      view.dispose();
    }
  });

  test('a flag is named, and pointing at it tells its event in the panel', () => {
    const events: readonly TrendEvent[] = [
      { x: 4.2, y: 52, lineId: 'a', label: 'Crossing', detail: 'a passes b' },
      { x: 5, y: 5, lineId: 'gone', label: 'Other', detail: 'its line is not here' },
    ];
    const { view, api, pointer } = mountChart('tc-flag', { events });
    try {
      const flags = findNodesBySlot(view.root(), 'trend-chart-event');
      expect(flags.map((node) => attrOfNode(node, 'aria-label'))).toEqual(['Crossing: a passes b']);
      const [flag] = api.getPlot().flags;
      if (flag === undefined) throw new Error('one flag expected');
      pointer.move(flag.x + 6, flag.tip + 3);
      expect(api.getActiveX()).toBe(4);
      expect(textOf(view, 'tc-flag-panel')).toContain('Crossing: a passes b');
      expect(api.describe()).toContain('Crossing: a passes b');
      pointer.move(xToColumn(api.getPlot(), 8), 100);
      expect(textOf(view, 'tc-flag-panel')).not.toContain('Crossing');
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart: words and flags keep clear', () => {
  /** One strong line over the whole width, short ones that end inside, and flags on the strong one. */
  function crowded(
    width: number,
    ends: readonly (readonly [x: number, y: number])[],
    flagX: readonly number[],
  ) {
    const strong = line('own', [0, 6, 14, 22, 32, 44, 56, 68, 80, 90, 100], { emphasis: 'strong' });
    return mountChart('tc-crowd', {
      width,
      height: 210,
      domain: { min: 0, max: 11 },
      lines: [
        strong,
        ...ends.map(([x, y], index) => ({
          ...line(`end-${index}`, [], { color: BLUE, dash: 'dashed' }),
          points: [
            { x: 0, y: 0 },
            { x, y },
          ],
        })),
      ],
      events: flagX.map((x) => ({
        x,
        y: strong.points[x]?.y ?? 0,
        lineId: 'own',
        label: `Crossing ${x}`,
        detail: 'one passes another',
      })),
    });
  }
  const cases = [
    {
      ends: [
        [0.7, 20],
        [3, 24],
        [5, 30],
        [1.4, 16],
      ],
      flagX: [1, 3],
    },
    {
      ends: [
        [4, 33],
        [4.2, 50],
        [6, 57],
        [2, 40],
      ],
      flagX: [4, 5],
    },
    {
      ends: [
        [0.6, 30],
        [2, 12],
        [2.4, 18],
        [8, 8],
      ],
      flagX: [2, 7],
    },
    // The mark stands right of a flag that has only the numbers of the axis on its left.
    { ends: [[0.35, 15]], flagX: [0] },
  ] as const;

  test.each([700, 640, 480])('at %d px', (width) => {
    for (const { ends, flagX } of cases) {
      const { view, api } = crowded(width, ends, flagX);
      try {
        const plot = api.getPlot();
        expect(plot.flags).toHaveLength(flagX.length);
        expect(findCollisions(plot)).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });

  test('the same data stands in the same places, and is placed only once', () => {
    const [{ ends, flagX }] = cases;
    const first = crowded(700, ends, flagX);
    const second = crowded(700, ends, flagX);
    try {
      expect(second.api.getPlot().names).toEqual(first.api.getPlot().names);
      expect(second.api.getPlot().flags).toEqual(first.api.getPlot().flags);
      const before = first.api.getPlot();
      first.pointer.move(200, 100);
      expect(first.api.getPlot()).toBe(before);
    } finally {
      first.view.dispose();
      second.view.dispose();
    }
  });
});

describe('components/trend-chart: pressing a line', () => {
  test('a press reports the nearest line within 10 px', () => {
    const pressed: string[] = [];
    const { view, pointer, pixel } = mountChart('tc-press', {
      onLinePress: (id) => pressed.push(id),
    });
    try {
      const [x, y] = pixel('a', 8);
      pointer.press(x, y + 6);
      const [bx, by] = pixel('b', 8);
      pointer.press(bx, by - 6);
      expect(pressed).toEqual(['a', 'b']);
    } finally {
      view.dispose();
    }
  });

  test('a name in the legend is never wider than the chart', () => {
    const { view } = mountChart('tc-legend', { width: 230 });
    try {
      const name = need(view, 'tc-legend-lineText-a');
      expect(name.calls.filter((call) => call.method === 'max_w').at(-1)?.args[0]).toBe(230);
    } finally {
      view.dispose();
    }
  });

  test('a press beside all lines holds the panel, whose rows then report their line', () => {
    const pressed: string[] = [];
    const { view, api, pointer } = mountChart('tc-hold', {
      onLinePress: (id) => pressed.push(id),
    });
    try {
      const at = xToColumn(api.getPlot(), 2);
      pointer.press(at, 30);
      expect(pressed).toEqual([]);
      expect(attrOfNode(need(view, 'tc-hold-plotFrame'), 'data-held')).toBe('true');
      pointer.move(at + 60, 30);
      expect(api.getActiveX()).toBe(2);
      pressPart(view, 'tc-hold-panel-row-b', need);
      expect(pressed).toEqual(['b']);
      expect(attrOfNode(need(view, 'tc-hold-plotFrame'), 'data-held')).toBeUndefined();

      pointer.press(at, 30);
      pointer.press(at + 60, 30);
      pointer.move(at + 60, 30);
      expect(api.getActiveX()).not.toBe(2);
      expect(pressed).toEqual(['b']);
    } finally {
      view.dispose();
    }
  });

  test('a panel that covers the guide leaves the press to the chart below it', () => {
    const { view, api, pointer } = mountChart('tc-cover', {
      width: 230,
      lines: [{ ...line('a', [10, 20, 30]), label: 'Northern archive' }],
      onLinePress: () => undefined,
    });
    try {
      pointer.press(xToColumn(api.getPlot(), 1), 30);
      expect(attrOfNode(need(view, 'tc-cover-plotFrame'), 'data-held')).toBe('true');
      const row = need(view, 'tc-cover-panel-row-a');
      expect(row.calls.some((call) => call.method === 'on_click')).toBe(false);
    } finally {
      view.dispose();
    }
  });

  test('a press on a flag holds its words, though the flag stands on the line', () => {
    const pressed: string[] = [];
    const { view, api, pointer } = mountChart('tc-flag-press', {
      events: [{ x: 5, y: 60, lineId: 'a', label: 'Crossing', detail: 'a passes b' }],
      onLinePress: (id) => pressed.push(id),
    });
    try {
      const [flag] = api.getPlot().flags;
      if (flag === undefined) throw new Error('one flag expected');
      pointer.press(flag.x, flag.y - 4);
      expect(pressed).toEqual([]);
      expect(attrOfNode(need(view, 'tc-flag-press-plotFrame'), 'data-held')).toBe('true');
      expect(textOf(view, 'tc-flag-press-panel')).toContain('Crossing: a passes b');
    } finally {
      view.dispose();
    }
  });

  test('a name reports its line by pointer and keyboard, and hides the panel below it', () => {
    const pressed: string[] = [];
    const { view, api, pointer } = mountChart('tc-name', {
      onLinePress: (id) => pressed.push(id),
    });
    try {
      view.click('tc-name-lineName-b');
      view.focus('tc-name-lineName-b');
      view.pressKey('Enter');
      expect(pressed).toEqual(['b', 'b']);
      expect(attrOfNode(need(view, 'tc-name-lineName-a'), 'aria-label')).toBe('Line a, 100');
      const name = api.getPlot().names.find(({ id }) => id === 'b');
      if (name === undefined) throw new Error('b has a name');
      pointer.move(name.left + 4, name.centre);
      expect(findNodeById(view.root(), 'tc-name-panel')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('the arrow keys walk through the names from top to bottom, whatever the order of the lines', () => {
    const { view } = mountChart('tc-walk', {
      // The middle line ends early, so its name stands beside it and not in the column.
      lines: [line('high', [9, 9, 9, 9]), line('middle', [5, 5]), line('low', [1, 1, 1, 1])],
      domain: { min: 0, max: 3 },
      onLinePress: () => {},
    });
    try {
      view.focus('tc-walk-lineName-high');
      const walked: (string | null)[] = [];
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) {
        view.pressKey(key);
        walked.push(view.focusedId());
      }
      expect(walked).toEqual([
        'tc-walk-lineName-middle',
        'tc-walk-lineName-low',
        'tc-walk-lineName-middle',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('the line pointed at is told and drawn strong, as is the one the caller raises', () => {
    const pointed: (string | null)[] = [];
    const { view, api, pointer, pixel } = mountChart('tc-raise', {
      onLinePress: () => {},
      onLinePoint: (id) => pointed.push(id),
      raisedLine: 'b',
    });
    try {
      const [x, y] = pixel('a', 8);
      pointer.move(x, y + 4);
      pointer.move(x + 1, y + 4);
      pointer.move(x, 5);
      expect(pointed).toEqual(['a', null]);
      const raised = api.getShapes(resolveKitTokens({})).raised.get('b') ?? [];
      expect(raised.some(({ strokeWidth }) => strokeWidth === 3)).toBe(true);
      expect(findNodeById(view.root(), 'tc-raise-surface')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('a faint line and its end take the color the caller names for them', () => {
    const { view, api } = mountChart('tc-faint', {
      lines: [
        line('named', [1, 2, 3], { emphasis: 'faint', faintColor: '#445566' }),
        line('plain', [3, 2, 1], { emphasis: 'faint' }),
      ],
      domain: { min: 0, max: 2 },
    });
    try {
      const { shapes, raised } = api.getShapes(resolveKitTokens({}));
      const of = (id: string) => shapes.filter((shape) => shape.id?.startsWith(`tc-faint-${id}`));
      expect(of('line-named')[0]).toMatchObject({ strokeColor: '#445566', strokeOpacity: 1 });
      expect(of('end-named')[0]).toMatchObject({ fill: '#445566' });
      expect(of('line-plain')[0]).toMatchObject({ strokeColor: RED, strokeOpacity: 0.6 });
      expect(raised.get('named')?.[0]).toMatchObject({ strokeColor: RED });
    } finally {
      view.dispose();
    }
  });

  test('without onLinePress nothing looks or acts pressable', () => {
    const { view, api, pointer, pixel } = mountChart('tc-plain', {});
    try {
      expect(findNodesBySlot(view.root(), 'trend-chart-lineName')).toEqual([]);
      expect(findNodesBySlot(view.root(), 'trend-chart-lineText').length).toBe(2);
      const [x, y] = pixel('a', 8);
      pointer.press(x, y);
      expect(api.getActiveX()).toBe(8);
      expect(attrOfNode(need(view, 'tc-plain-plotFrame'), 'data-held')).toBeUndefined();
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart: a caller that answers itself', () => {
  test('a press hands over the context of the press, from a line, a row, and a name', () => {
    const contexts: unknown[] = [];
    const { view, api, pointer, pixel } = mountChart('tc-context', {
      onLinePress: (_id, context) => contexts.push(context),
    });
    try {
      const [x, y] = pixel('a', 8);
      pointer.press(x, y);
      pointer.press(xToColumn(api.getPlot(), 2), 30);
      pressPart(view, 'tc-context-panel-row-b', need);
      pressPart(view, 'tc-context-lineName-a', need);
      expect(contexts).toHaveLength(3);
      for (const context of contexts) {
        expect(typeof (context as { notify?: unknown }).notify).toBe('function');
      }
    } finally {
      view.dispose();
    }
  });

  test('formatReading writes the panel and the line ends with the place', () => {
    const { view, api, pointer } = mountChart('tc-bound', {
      formatReading: (value, x, lineId, place) => `${place}:${lineId}:${x}:${value}`,
    });
    try {
      expect(textOf(view, 'tc-bound-endValue-a')).toContain('name:a:10:100');
      pointer.move(xToColumn(api.getPlot(), 2), 100);
      expect(textOf(view, 'tc-bound-panel')).toContain('reading:b:2:50');
    } finally {
      view.dispose();
    }
  });

  test('with reading none there is no panel, and the place is still reported', () => {
    const seen: (number | null)[] = [];
    const { view, api, pointer } = mountChart('tc-silent', {
      reading: 'none',
      onReadingChange: (x) => seen.push(x),
    });
    try {
      pointer.move(xToColumn(api.getPlot(), 2), 100);
      expect(seen).toEqual([2]);
      expect(findNodeById(view.root(), 'tc-silent-panel')).toBeNull();
      expect(findNodeById(view.root(), 'tc-silent-guide')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart: charts that stand on one axis', () => {
  test('the room beside the plot is the one the caller gives, with names and without', () => {
    for (const width of [640, 400]) {
      const { view, api } = mountChart('tc-sides', { width, sides: { left: 70, right: 90 } });
      try {
        expect(api.getPlot().plot).toMatchObject({ x: 70, width: width - 160 });
      } finally {
        view.dispose();
      }
    }
  });

  test('more places can be read than the lines have points', () => {
    const seen: (number | null)[] = [];
    const { view } = mountChart('tc-stops', {
      reading: 'none',
      lines: [line('a', [10, 20, null, null])],
      stops: [1.5, 3.5, 12],
      onReadingChange: (x) => seen.push(x),
    });
    try {
      view.focus('tc-stops-plotFrame');
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'End']) view.pressKey(key);
      expect(seen).toEqual([0, 1, 1.5, 3.5]);
    } finally {
      view.dispose();
    }
  });

  test('a place held by the caller is shown at the nearest one, and only reported otherwise', () => {
    const seen: (number | null)[] = [];
    const { view, api } = mountChart('tc-held', {
      reading: 'none',
      activeX: 3.2,
      onReadingChange: (x) => seen.push(x),
    });
    try {
      expect(api.getActiveX()).toBe(3);
      view.focus('tc-held-plotFrame');
      view.pressKey('ArrowRight');
      expect(seen).toEqual([4]);
      // The caller did not take it over.
      view.rerender();
      expect(api.getActiveX()).toBe(3);
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart: layout', () => {
  test('names move to a legend below 520 px and when there are more names than room', () => {
    const wide = mountChart('tc-520', { width: 520 });
    const narrow = mountChart('tc-519', { width: 519 });
    const crowded = mountChart('tc-crowd', {
      height: 160,
      lines: Array.from({ length: 11 }, (_unused, i) => line(`n${i}`, [i, i + 1])),
    });
    try {
      expect(wide.api.getPlot().names.length).toBe(2);
      expect(findNodeById(wide.view.root(), 'tc-520-legend')).toBeNull();
      expect(narrow.api.getPlot().names).toEqual([]);
      expect(textOf(narrow.view, 'tc-519-legend')).toBe('Line a|100|Line b|50');
      expect(crowded.api.getPlot().legend).toBe(true);
    } finally {
      for (const { view } of [wide, narrow, crowded]) view.dispose();
    }
  });

  test('a caller that names the lines itself gets no legend, at no width', () => {
    const lines = Array.from({ length: 11 }, (_unused, i) => line(`n${i}`, [i, i + 1]));
    const wide = mountChart('tc-own', { legend: false });
    const narrow = mountChart('tc-own-519', { width: 519, legend: false });
    const crowded = mountChart('tc-own-crowd', { height: 160, lines, legend: false });
    try {
      expect(wide.api.getPlot().names.length).toBe(2);
      for (const { api, view } of [narrow, crowded]) {
        expect(api.getPlot().names).toEqual([]);
        expect(api.getPlot().plot.width).toBeGreaterThan(400);
        expect(findNodesBySlot(view.root(), 'legend')).toEqual([]);
      }
    } finally {
      for (const { view } of [wide, narrow, crowded]) view.dispose();
    }
  });

  test('keeps the width between its limits and the plot steady when another line is strong', () => {
    const widthOf = (width: number): number => {
      const { api, view } = mountChart(`tc-w${width}`, { width });
      view.dispose();
      return api.getPlot().width;
    };
    expect([100, 200, 1400, 5000].map(widthOf)).toEqual([200, 200, 1400, 1400]);
    const boxFor = (strong: string) => {
      const { api, view } = mountChart(`tc-strong-${strong}`, {
        lines: BASE.lines.map((item) => ({
          ...item,
          emphasis: item.id === strong ? 'strong' : 'normal',
        })),
      });
      view.dispose();
      return api.getPlot().plot;
    };
    expect(boxFor('a')).toEqual(boxFor('b'));
  });

  test('says so in a sentence when there is nothing to draw', () => {
    for (const [name, lines] of [
      ['none', []],
      ['nulls', [line('a', [null, null])]],
      ['outside', [{ ...line('a', []), points: [{ x: 99, y: 1 }] }]],
    ] as const) {
      const { view } = mountChart(`tc-empty-${name}`, { lines });
      try {
        expect(collectNodeText(view.root())).toEqual(['Nothing measured yet.']);
        expect(findNodeById(view.root(), `tc-empty-${name}-plotFrame`)).toBeNull();
      } finally {
        view.dispose();
      }
    }
  });

  test('forgets a reading when the data goes away and comes back', () => {
    let lines: readonly TrendLineInput[] = BASE.lines;
    const view = mountKit((ctx) => renderTrendChart(ctx, { ...BASE, id: 'tc-gone', lines }));
    try {
      view.focus('tc-gone-plotFrame');
      view.pressKey('Home');
      expect(findNodeById(view.root(), 'tc-gone-panel')).not.toBeNull();
      lines = [];
      view.rerender();
      lines = BASE.lines;
      view.rerender();
      expect(findNodeById(view.root(), 'tc-gone-panel')).toBeNull();
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart: cost', () => {
  const MANY = Array.from({ length: 14 }, (_unused, index) =>
    line(
      `m${index}`,
      Array.from({ length: 160 }, (_point, x) => 40 + index * 9 + 20 * Math.sin(x / (9 + index))),
      { emphasis: index === 3 ? 'strong' : 'faint' },
    ),
  );

  test('keeps paths between renders and builds them again only for other data', () => {
    let lines: readonly TrendLineInput[] = MANY;
    let activeX: number | null = null;
    const instance = trendChartPrimitive.create({ ...BASE, id: 'tc-keep', lines });
    const view = mountKit((ctx) => {
      instance.api.setActiveX(activeX);
      return renderTrendChart(ctx, { ...BASE, id: 'tc-keep', lines, instance });
    });
    try {
      const first = instance.api.getPlot();
      activeX = 5;
      lines = MANY.map((item) => ({ ...item }));
      view.rerender();
      expect(instance.api.getPlot()).toBe(first);
      lines = MANY.map((item) => ({ ...item, points: [...item.points] }));
      view.rerender();
      expect(instance.api.getPlot()).not.toBe(first);
    } finally {
      view.dispose();
    }
  });

  test('renders 14 lines with 160 points in under 4 ms once warm, also while being read', () => {
    const { view, api } = mountChart('tc-cost', {
      lines: MANY,
      domain: { min: 0, max: 159 },
      width: 900,
      height: 360,
      onLinePress: () => {},
    });
    try {
      const measure = (rounds: number): number => {
        const times = Array.from({ length: rounds }, (_unused, round) => {
          api.setActiveX(round % 160);
          const start = performance.now();
          view.rerender();
          return performance.now() - start;
        }).sort((a, b) => a - b);
        return times[Math.floor(rounds / 2)] ?? Number.POSITIVE_INFINITY;
      };
      measure(40);
      expect(measure(60)).toBeLessThan(4);
    } finally {
      view.dispose();
    }
  });
});

describe('components/trend-chart footnote', () => {
  test('stands in the reading and is spoken with it', () => {
    const chart = mountChart('tc-foot', { footnote: 'Shared work counts twice.' });
    try {
      chart.pointer.move(300, 100);
      expect(textOf(chart.view, 'tc-foot-panel')).toContain('Shared work counts twice.');
      expect(attrOfNode(need(chart.view, 'tc-foot-plotFrame'), 'aria-label')).toContain(
        'Shared work counts twice.',
      );
    } finally {
      chart.view.dispose();
    }
  });
});
