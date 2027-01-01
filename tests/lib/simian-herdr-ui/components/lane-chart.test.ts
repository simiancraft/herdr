import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import type {
  LaneMoment,
  LaneStretch,
} from '../../../../src/lib/simian-herdr-ui/behaviors/lane-geometry.ts';
import type {
  LaneChartAxis,
  LaneChartLane,
  LaneChartPress,
  LaneChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/lane-chart/lane-chart.ts';
import type { MountedTreeDriver } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  mountLaneChart,
  prepareLane,
  renderLaneChart,
  renderLaneChartLegend,
  renderLaneChartSwatch,
} = await import('../../../../src/lib/simian-herdr-ui/components/lane-chart/lane-chart.ts');
const { RetainedPictures } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/retained-pictures.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { LANE_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/lane-chart/scene.ts'
);
const { attrOfNode, collectNodeText, findAllNodes, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

/** A kept picture belongs to one set of tokens, as a window has it. */
const SHARED_TOKENS = { tokens: resolveKitTokens() };
const HOUR = 3_600_000;
const START = new Date(2030, 0, 1, 20).getTime();
const HEAD = 100;
const TRACK = 200;
const AXIS: LaneChartAxis = {
  fromMs: START,
  toMs: START + 10 * HOUR,
  ticks: [
    { atMs: START + 2 * HOUR, label: '22:00' },
    { atMs: START + 5 * HOUR, label: '01:00' },
    { atMs: START + 9.9 * HOUR, label: '05:54' },
  ],
  midnights: [START + 4 * HOUR],
  lastVisitMs: START + 3 * HOUR,
};

const stretch = (tone: LaneStretch['tone'], fromHour: number, toHour: number): LaneStretch => ({
  id: `${tone}-${fromHour}`,
  tone,
  label: tone === 'solid' ? 'Running' : 'Waiting',
  fromMs: START + fromHour * HOUR,
  toMs: START + toHour * HOUR,
});
const moment = (id: string, hour: number, shape: LaneMoment['shape'] = 'dot'): LaneMoment => ({
  id,
  shape,
  atMs: START + hour * HOUR,
  label: `Batch ${id}`,
});

const LANES: readonly LaneChartLane[] = [
  {
    id: 'north',
    label: 'North hall',
    stretches: [stretch('solid', 0, 5), stretch('alert', 5, 10)],
    moments: [moment('a', 2), moment('b', 2.2), moment('c', 8)],
  },
  {
    id: 'south',
    label: 'South hall',
    stretches: [stretch('hatched', 0, 10)],
    moments: [moment('d', 6, 'diamond')],
  },
];

function options(over: Partial<LaneChartRenderOptions> = {}): LaneChartRenderOptions {
  return {
    id: 'lc',
    axis: AXIS,
    width: HEAD + TRACK + 80,
    headWidth: HEAD,
    tailWidth: 80,
    lanes: LANES,
    ...over,
  };
}

function readouts(view: MountedTreeDriver): string[] {
  return findAllNodes(view.root())
    .filter((node) => node.idName?.startsWith('lc-readout-') === true)
    .flatMap((node) => collectNodeText(node));
}

function nodeOf(view: MountedTreeDriver, id: string): RecordedNode {
  const node = findNodeById(view.root(), id);
  if (node === null) throw new Error(`no node ${id}`);
  return node as unknown as RecordedNode;
}

function pointer(x: number, y: number) {
  const at = { x: HEAD + x, y };
  return { button: 'left', click_count: 1, position: at, local_position: at, modifiers: {} };
}

function movePointer(view: MountedTreeDriver, laneId: string, x: number, y: number): void {
  const move = nodeOf(view, `lc-lane-${laneId}`).calls.find(
    (call) => call.method === 'on_mouse_move',
  )?.args[0];
  if (typeof move !== 'function') throw new Error('a lane must follow the pointer');
  move(pointer(x, y), makeFakeContext());
  view.rerender();
}

describe('components/lane-chart', () => {
  test('draws one axis, stretches and dots as boxes, and the rest as a few native paths', () => {
    const view = mountKit((ctx) => renderLaneChart(ctx, options()));
    try {
      expect(findDuplicateIds(view.root())).toEqual([]);
      const text = collectNodeText(view.root());
      expect(text).toContain('22:00');
      expect(text).toContain('Now');
      // The tick beside the end label would touch it.
      expect(text).not.toContain('05:54');
      // Two moments an eighth of a track apart are one mark with its count.
      expect(text).toContain('2');
      const drawn = (id: string, kind: string) => {
        const part = nodeOf(view, id) as unknown as Parameters<typeof findAllNodes>[0];
        return findAllNodes(part).filter((node) => node.kind === kind).length;
      };
      // Ticks, midnights, the last visit, and the end.
      expect(drawn('lc-track-north', 'paint_path')).toBe(4);
      // The layer itself, then one box for each stretch or mark.
      expect(drawn('lc-north-stretches', 'div')).toBe(1 + 2);
      expect(drawn('lc-north-lit', 'div')).toBe(1 + 2);
      // The pattern of unseen time and the diamond are paths.
      expect(drawn('lc-track-south', 'paint_path')).toBe(4 + 2);
    } finally {
      view.dispose();
    }
  });

  test('keeps its native paths from one frame to the next', () => {
    const view = mountKit((ctx) => renderLaneChart(ctx, options()));
    const pathsOf = () =>
      findAllNodes(view.root()).flatMap((node) => {
        const path = (node as unknown as RecordedNode).paintPathArg;
        return path === null ? [] : [path];
      });
    try {
      const before = pathsOf();
      view.rerender();
      const after = pathsOf();
      expect(before.length).toBeGreaterThan(8);
      expect(after.every((path, index) => path === before[index])).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('the pointer reads the stretch or the mark under it, and leaving clears it', () => {
    const view = mountKit((ctx) => renderLaneChart(ctx, options()));
    try {
      expect(readouts(view)).toEqual([]);
      movePointer(view, 'north', 30, 40);
      expect(readouts(view)).toEqual(['Running · 20:00 to 01:00']);
      movePointer(view, 'north', 45, 10);
      expect(readouts(view)).toEqual(['2 moments · 22:00 to 22:12']);
      movePointer(view, 'north', 160, 10);
      expect(readouts(view)).toEqual(['Batch c · 04:00']);
      movePointer(view, 'north', -20, 10);
      expect(readouts(view)).toEqual([]);
      movePointer(view, 'south', 10, 40);
      expect(readouts(view).length).toBe(1);
      const hover = nodeOf(view, 'lc-lane-south').calls.find((call) => call.method === 'on_hover')
        ?.args[0];
      if (typeof hover === 'function') hover(false, makeFakeContext());
      view.rerender();
      expect(readouts(view)).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('a press says what lies under it: a stretch, the moments, or the lane', () => {
    const presses: LaneChartPress[] = [];
    const view = mountKit((ctx) =>
      renderLaneChart(ctx, options({ onPress: (press) => presses.push(press) })),
    );
    const pressAt = (x: number, y: number) => {
      nodeOf(view, 'lc-lane-north').mouseDown.get('left')?.(pointer(x, y), makeFakeContext());
      view.click('lc-lane-north');
    };
    try {
      pressAt(150, 40);
      pressAt(42, 10);
      pressAt(-40, 20);
      pressAt(TRACK + 20, 20);
      expect(presses).toEqual([
        { kind: 'stretch', laneId: 'north', stretchId: 'alert-5' },
        { kind: 'moments', laneId: 'north', momentIds: ['a', 'b'] },
        { kind: 'lane', laneId: 'north' },
        { kind: 'lane', laneId: 'north' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('keys step along a lane, keep the time across lanes, and Escape clears', () => {
    const focused: string[] = [];
    const presses: LaneChartPress[] = [];
    const view = mountKit((ctx) =>
      renderLaneChart(
        ctx,
        options({
          onLaneFocus: (id) => focused.push(id),
          onPress: (press) => presses.push(press),
        }),
      ),
    );
    try {
      expect(view.tabStops().map((node) => node.idName)).toEqual(['lc-lane-north']);
      view.tab();
      view.pressKey('ArrowRight');
      expect(readouts(view)).toEqual(['Running · 20:00 to 01:00']);
      view.pressKey('ArrowRight');
      expect(readouts(view)).toEqual(['2 moments · 22:00 to 22:12']);
      view.pressKey('ArrowRight');
      expect(readouts(view)).toEqual(['Waiting · 01:00 to 06:00']);
      expect(attrOfNode(nodeOf(view, 'lc-lane-north'), 'aria-label')).toBe(
        'North hall, Waiting · 01:00 to 06:00',
      );
      view.pressKey('Enter');
      expect(presses).toEqual([{ kind: 'stretch', laneId: 'north', stretchId: 'alert-5' }]);
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('lc-lane-south');
      expect(focused).toEqual(['south']);
      expect(readouts(view)).toEqual(['Waiting · 20:00 to 06:00']);
      view.pressKey('End');
      expect(readouts(view)).toEqual(['Batch d · 02:00']);
      view.pressKey('Home');
      expect(readouts(view)).toEqual(['Waiting · 20:00 to 06:00']);
      view.pressKey('Escape');
      expect(readouts(view)).toEqual([]);
      view.pressKey('Enter');
      expect(presses[1]).toEqual({ kind: 'lane', laneId: 'south' });
    } finally {
      view.dispose();
    }
  });

  test('highlighting counts only the marks it brings out and fades the rest', () => {
    const view = mountKit((ctx) =>
      renderLaneChart(ctx, options({ highlighted: new Set(['b', 'south']) })),
    );
    try {
      const opacityOf = (id: string) =>
        nodeOf(view, id).calls.find((call) => call.method === 'opacity')?.args[0];
      expect(opacityOf('lc-north-stretches')).toBeLessThan(1);
      expect(opacityOf('lc-north-rest')).toBeLessThan(1);
      expect(opacityOf('lc-north-lit')).toBeUndefined();
      // The highlighted lane stays whole; the lone highlighted moment has no count.
      expect(
        nodeOf(view, 'lc-south-stretches').calls.some((call) => call.method === 'opacity'),
      ).toBe(false);
      expect(collectNodeText(view.root())).not.toContain('2');
    } finally {
      view.dispose();
    }
  });

  test('a count stays on the track: at its end it stands left of its mark, unless another mark is there', () => {
    const many = (id: string, hour: number, count: number) =>
      Array.from({ length: count }, (_, i) => moment(`${id}${i}`, hour));
    for (const [hour, ...places] of [
      [5, { left: 107 }, { right: 7 }],
      [9, { left: 187 }, { left: 207 }],
    ] as const) {
      const moments = [...many('a', hour, 2), ...many('b', 10, 13)];
      const lane = { id: 'north', label: 'North hall', stretches: [], moments };
      const view = mountKit((ctx) => renderLaneChart(ctx, options({ lanes: [lane] })));
      try {
        const counts = nodeOf(view, 'lc-north-counts');
        expect(counts.calls.some((call) => call.method === 'whitespace_nowrap')).toBe(true);
        const sides = counts.childNodes.map(({ calls }) =>
          calls.filter(({ method }) => method === 'left' || method === 'right'),
        );
        expect(
          sides.map((side) =>
            Object.fromEntries(side.map(({ method, args }) => [method, args[0]])),
          ),
        ).toEqual(places);
      } finally {
        view.dispose();
      }
    }
  });

  test('without room for a tail beside the track, it goes under the head', () => {
    const view = mountKit((ctx) => {
      const rows = mountLaneChart(ctx, {
        id: 'lc',
        axis: AXIS,
        laneIds: ['north'],
        width: 300,
        headWidth: HEAD,
        tailWidth: 0,
        laneHeight: 60,
        formatReading: (reading) => reading.kind,
      });
      expect(rows.laneHeight).toBe(60);
      const lane = LANES[0];
      if (lane === undefined) throw new Error('fixture');
      const tail = renderLaneChartLegend(ctx, { id: 'tail', items: [], columnWidth: 10 });
      return rows.stack([rows.lane(lane, { tailZone: tail })]);
    });
    try {
      const head = nodeOf(view, 'lc-head-north') as unknown as Parameters<typeof findNodeById>[0];
      expect(findNodeById(head, 'tail-legend')).not.toBeNull();
      expect(findNodeById(view.root(), 'lc-tail-north')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('with a height of its own the head is a line over a track as wide as the chart', () => {
    const presses: LaneChartPress[] = [];
    const view = mountKit((ctx) => {
      const rows = mountLaneChart(ctx, {
        id: 'lc',
        axis: AXIS,
        laneIds: ['north'],
        width: TRACK,
        headHeight: 20,
        laneHeight: 70,
        onPress: (press) => presses.push(press),
      });
      expect(rows.laneHeight).toBe(70);
      const lane = LANES[0];
      if (lane === undefined) throw new Error('fixture');
      const tail = renderLaneChartLegend(ctx, { id: 'tail', items: [], columnWidth: 10 });
      return rows.stack([rows.axis(), rows.lane(lane, { tailZone: tail })]);
    });
    const at = (x: number, y: number) => {
      const position = { x, y };
      const event = { button: 'left', click_count: 1, position, local_position: position };
      nodeOf(view, 'lc-lane-north').mouseDown.get('left')?.(
        { ...event, modifiers: {} },
        makeFakeContext(),
      );
      view.click('lc-lane-north');
    };
    try {
      const last = (id: string, method: string) =>
        nodeOf(view, id)
          .calls.filter((call) => call.method === method)
          .at(-1)?.args[0];
      expect(last('lc-track-north', 'w')).toBe(TRACK);
      expect(last('lc-track-north', 'h')).toBe(50);
      expect(last('lc-head-north', 'h')).toBe(20);
      const beside = nodeOf(view, 'lc-tail-north') as unknown as Parameters<typeof findNodeById>[0];
      expect(findNodeById(beside, 'tail-legend')).not.toBeNull();
      // The line with the name is the lane; the marks begin under it.
      at(42, 10);
      at(42, 30);
      at(150, 60);
      expect(presses.map((press) => press.kind)).toEqual(['lane', 'moments', 'stretch']);
    } finally {
      view.dispose();
    }
  });

  test('a lane that leaves takes its reading along', () => {
    let lanes = LANES;
    const view = mountKit((ctx) => renderLaneChart(ctx, options({ lanes })));
    try {
      movePointer(view, 'south', 10, 40);
      expect(readouts(view).length).toBe(1);
      lanes = LANES.slice(0, 1);
      view.rerender();
      expect(readouts(view)).toEqual([]);
      lanes = LANES;
      view.rerender();
      expect(readouts(view)).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('a key reading ends when the lane loses the keys, also when nobody told it', () => {
    const view = mountKit((ctx) => renderLaneChart(ctx, options()));
    try {
      view.tab();
      view.pressKey('ArrowRight');
      expect(readouts(view).length).toBe(1);
      view.host.clearFocus();
      view.rerender();
      expect(readouts(view)).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('Escape ends a key reading; over a pointer reading it goes on to the view', () => {
    const view = mountKit((ctx) => renderLaneChart(ctx, options()));
    const pressEscape = () => {
      const isTaken = view.host.handleEscape(makeFakeContext() as unknown as Context);
      view.rerender();
      return isTaken;
    };
    try {
      view.tab();
      view.pressKey('ArrowRight');
      expect(pressEscape()).toBe(true);
      expect(readouts(view)).toEqual([]);
      movePointer(view, 'north', 30, 40);
      expect(pressEscape()).toBe(false);
      expect(readouts(view).length).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('lanes prepared for two widths are drawn at both without drawing a track', () => {
    const made: string[] = [];
    const cx = {
      ...makeFakeContext(),
      new: (view: NestedViewClass, props: unknown) => {
        nestedView(view, props).render();
        made.push('view');
        return { idName: 'kept', calls: [], childNodes: [], textNodes: [], release: () => {} };
      },
    } as unknown as Context;
    const pictures = new RetainedPictures(() => {});
    const wide = options({ pictures });
    const narrow = options({ pictures, width: HEAD + 120 + 80 });
    const batch = pictures.batch(cx);
    let isPrepared = false;
    for (const size of [wide, narrow, wide]) {
      const view = mountKit((ctx) => {
        if (!isPrepared) {
          for (const item of [wide, narrow]) {
            for (const lane of LANES) prepareLane(ctx, lane, item, batch);
          }
          isPrepared = true;
        }
        return renderLaneChart(ctx, size);
      }, SHARED_TOKENS);
      try {
        expect(made.length).toBe(4);
        // Only the kept views stand on the tracks.
        expect(findNodeById(view.root(), 'lc-north-stretches')).toBeNull();
        movePointer(view, 'north', 30, 40);
        expect(readouts(view)).toEqual(['Running · 20:00 to 01:00']);
      } finally {
        view.dispose();
      }
    }
  });

  test('a swatch by itself is the sample of one mark', () => {
    const view = mountKit((ctx) =>
      renderLaneChartSwatch(ctx, 'sample', { kind: 'moment', shape: 'diamond' }),
    );
    try {
      expect(nodeOf(view, 'sample').kind).toBe('div');
      const paths = findAllNodes(view.root()).filter((node) => node.kind === 'paint_path');
      expect(paths.length).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('every catalogue scene shows its legend', () => {
    for (const scene of LANE_CHART_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(collectNodeText(view.root())).toContain('Printing press');
      } finally {
        view.dispose();
      }
    }
  });
});
