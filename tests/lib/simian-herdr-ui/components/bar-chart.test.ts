import { describe, expect, test } from 'bun:test';
import type {
  BarChartApi,
  BarChartChangeReason,
  BarChartController,
  BarChartMode,
  BarChartOptions,
  BarChartOrientation,
  BarChartPrimitiveInstance,
  BarChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/bar-chart/bar-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { computeBarChartGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts'
);
const { barChartPrimitive, createBarChartController, renderBarChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/bar-chart/bar-chart.ts'
);
const { BAR_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/bar-chart/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/bar-chart', () => {
  test('compact daily plots retain both endpoints without overlapping category labels', () => {
    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'daily',
        width: 160,
        height: 100,
        categories: Array.from({ length: 14 }, (_, i) => String(i + 1)),
        series: [{ id: 'merged', label: 'Merged', values: Array.from({ length: 14 }, () => 2) }],
      }),
    );
    try {
      expect(findNodeById(view.root(), 'daily-catlabel-0')).not.toBeNull();
      const first = findNodeById(view.root(), 'daily-catlabel-0') as unknown as RecordedNode;
      const last = findNodeById(view.root(), 'daily-catlabel-13') as unknown as RecordedNode;
      expect(first.calls.find((c) => c.method === 'left')?.args[0]).toBe(44);
      expect(first.calls.some((c) => c.method === 'justify_start')).toBe(true);
      expect(last.calls.find((c) => c.method === 'left')?.args[0]).toBe(92);
      expect(last.calls.some((c) => c.method === 'justify_end')).toBe(true);
      for (let i = 1; i < 13; i++)
        expect(findNodeById(view.root(), `daily-catlabel-${i}`)).toBeNull();
    } finally {
      view.dispose();
    }
  });
  test('mark only positive bars shorter than one pixel and inspect counts natively', () => {
    const categories = ['Zero', 'Tiny', 'Whole'];
    const series = [{ id: 'a', label: 'A', values: [0, 1, 10] }];
    const geom = computeBarChartGeometry(
      categories,
      series,
      { x: 0, y: 0, width: 180, height: 100 },
      { domainMax: 1000, markSubpixel: true },
    );
    expect(geom.bars.map((b) => !!b.diamond)).toEqual([false, true, false]);
    expect(geom.bars[1]).toMatchObject({ value: 1, y: 96, height: 4 });
    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'exact',
        categories,
        series,
        domainMax: 1000,
        markSubpixel: true,
        categoryTooltip: (i) => String(series[0]?.values[i]),
      }),
    );
    try {
      const hint = findNodeById(view.root(), 'exact-hint-1') as unknown as RecordedNode;
      expect(hint.tooltipText).toBe('1');
    } finally {
      view.dispose();
    }
  });
  test('share a scale without clipping values or adding visible bars', () => {
    const box = { x: 0, y: 0, width: 160, height: 100 };
    const geometry = (v: number, bound: number) =>
      computeBarChartGeometry(['Day'], [{ id: 'a', label: 'A', values: [v] }], box, {
        domainMax: bound,
      });
    const small = geometry(2, 12);
    const large = geometry(12, 12);
    expect(small.domain).toEqual(large.domain);
    expect(small.bars).toHaveLength(1);
    expect(small.bars[0]?.height).toBeCloseTo((large.bars[0]?.height ?? 0) / 6);
    expect(geometry(22, 12).domain.max).toBeGreaterThanOrEqual(22);
    expect(geometry(2, Number.NaN).domain).toEqual(geometry(2, 0).domain);
  });

  for (const mode of ['grouped', 'stacked'] as const)
    for (const orientation of ['vertical', 'horizontal'] as const) {
      test(`${mode} ${orientation} clicks identify a bar on commit, independent of hover`, () => {
        const hits: string[] = [];
        const categories = ['Mon', 'Tue'];
        const series = [
          { id: 'a', label: 'A', values: [1, 0] },
          { id: 'b', label: 'B', values: [2, 5] },
        ];
        const cx = makeFakeContext();
        const changes: number[] = [];
        const view = mountKit((ctx) =>
          renderBarChart(ctx, {
            id: 'tap',
            width: 400,
            height: 240,
            domainMax: 10,
            categories,
            series,
            mode,
            orientation,
            onBarClick: (bar, context) => {
              expect(Object.is(context, cx)).toBe(true);
              hits.push(`${bar.seriesId}-${bar.categoryIndex}-${bar.value}`);
            },
            onActiveCategoryChange: (i) => changes.push(i ?? -1),
          }),
        );
        try {
          const surface = findNodeById(view.root(), 'tap-surface') as unknown as RecordedNode;
          const plot = findNodeById(view.root(), 'tap-plotFrame') as unknown as RecordedNode;
          const geom = computeBarChartGeometry(
            categories,
            series,
            orientation === 'vertical'
              ? { x: 44, y: 18, width: 344, height: 198 }
              : { x: 76, y: 12, width: 288, height: 204 },
            { mode, orientation, domainMax: 10 },
          );
          const move = plot.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
          const press = surface.mouseDown.get('left');
          const click = () => surface.onClick?.({ click_count: 1 }, cx);
          const expected: string[] = [];
          for (const b of geom.bars) {
            if (b.value === 0) continue;
            const event = {
              local_position: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
              modifiers: {},
            };
            if (typeof move === 'function') move({ ...event, position: event.local_position }, cx);
            for (let n = 0; n < 2; n++) {
              press?.(event, cx);
              expect(hits).toEqual(expected);
              click();
              expected.push(`${b.seriesId}-${b.categoryIndex}-${b.value}`);
              click();
              expect(hits).toEqual(expected);
            }
          }
          expect(hits).toHaveLength(6);
          expect(changes).toEqual([]);
          for (const ev of [{}, { local_position: { x: 0, y: 0 } }]) {
            press?.(ev, cx);
            click();
          }
          expect(hits).toHaveLength(6);
        } finally {
          view.dispose();
        }
      });
    }
  test('renders grouped vertical bar vector layers, marker-keyed legend items, and active category highlight', () => {
    const mode: BarChartMode = 'grouped';
    const orientation: BarChartOrientation = 'vertical';
    const primOpts: BarChartOptions = {
      id: 'bc-prim',
      title: 'Regional Dispatch',
      mode,
      orientation,
      categories: ['North', 'East', 'South', 'West'],
      series: [
        { id: 'freight', label: 'Freight', values: [120, 160, 140, 180] },
        { id: 'express', label: 'Express', values: [80, 95, 110, 105] },
        { id: 'cold', label: 'Cold chain', values: [40, 50, 60, 55] },
      ],
    };
    const instance: BarChartPrimitiveInstance = barChartPrimitive.create(primOpts);
    const api: BarChartApi = instance.api;
    expect(api.getCategoryCount()).toBe(4);
    expect(api.getMode()).toBe('grouped');
    expect(api.getOrientation()).toBe('vertical');
    expect(api.getActiveCategoryIndex()).toBeNull();

    const renderOpts: BarChartRenderOptions = {
      ...primOpts,
      id: 'bc-grouped',
      subtitle: 'Weekly dispatch lanes',
      unit: 'jobs',
      defaultActiveCategoryIndex: 2,
    };

    const view = mountKit((ctx) => renderBarChart(ctx, renderOpts));
    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(attrOfNode(root, 'data-mode')).toBe('grouped');
      expect(attrOfNode(root, 'data-orientation')).toBe('vertical');

      // Inactive and active bar vector layers paint inside the single vector surface.
      const inactiveFreight = findNodeById(
        root,
        'bc-grouped-bars-freight',
      ) as unknown as RecordedNode | null;
      const activeFreight = findNodeById(
        root,
        'bc-grouped-bars-active-freight',
      ) as unknown as RecordedNode | null;
      expect(inactiveFreight).not.toBeNull();
      expect(activeFreight).not.toBeNull();
      expect(inactiveFreight?.childNodes.length).toBe(2);
      expect(activeFreight?.childNodes.length).toBe(2);

      // Inactive fill wraps color in translucent Background.solid(color).opacity(0.84);
      // active fill renders full-opacity color, and active stroke uses foreground vs rule.
      const inactivePaint = inactiveFreight?.childNodes[0]?.paintColor as {
        kind?: string;
        color?: string;
      } | null;
      expect(inactivePaint?.kind).toBe('solid');
      expect(typeof inactivePaint?.color).toBe('string');
      expect(typeof activeFreight?.childNodes[0]?.paintColor).toBe('string');
      expect(inactiveFreight?.childNodes[1]?.paintColor).not.toBe(
        activeFreight?.childNodes[1]?.paintColor,
      );

      expect(findNodeById(root, 'bc-grouped-highlight')).not.toBeNull();
      expect(findNodesBySlot(root, 'bar-chart-legendItem').length).toBe(3);

      const text = collectNodeText(root).join(' ');
      expect(text).toContain('Regional Dispatch');
      expect(text).toContain('Weekly dispatch lanes');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('South');
      expect(text).toContain('140');
      expect(text).toContain('jobs');

      const plotFrame = findNodeById(root, 'bc-grouped-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Regional Dispatch');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('grouped vertical');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('3 series');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('South');
      }
    } finally {
      view.dispose();
    }
  });

  test('computes distinct grouped vs stacked and vertical vs horizontal bar geometry and renders stacked total tooltip subtitle', () => {
    const plotBox = { x: 44, y: 18, width: 444, height: 178 };
    const categories = ['Q1', 'Q2', 'Q3'];
    const series = [
      { id: 'compute', label: 'Compute', values: [40, 60, 50] },
      { id: 'storage', label: 'Storage', values: [20, 30, null] },
    ];

    const groupedGeom = computeBarChartGeometry(categories, series, plotBox, {
      mode: 'grouped',
      orientation: 'vertical',
    });
    const stackedGeom = computeBarChartGeometry(categories, series, plotBox, {
      mode: 'stacked',
      orientation: 'vertical',
    });
    const horizontalGeom = computeBarChartGeometry(categories, series, plotBox, {
      mode: 'grouped',
      orientation: 'horizontal',
    });

    // Grouped vertical bars sit side by side; stacked vertical bars share x and stack vertically.
    const g0 = groupedGeom.bars[0];
    const g1 = groupedGeom.bars[1];
    const s0 = stackedGeom.bars[0];
    const s1 = stackedGeom.bars[1];
    expect(g0 !== undefined && g1 !== undefined && g0.x < g1.x).toBe(true);
    expect(s0 !== undefined && s1 !== undefined && s0.x === s1.x && s1.y < s0.y).toBe(true);

    // Horizontal bars extend rightward from plotBox.x and distribute categories along y.
    const h0 = horizontalGeom.bars[0];
    const h2 = horizontalGeom.bars[2];
    expect(h0 !== undefined && h0.x === plotBox.x && h0.width > 0).toBe(true);
    expect(h0 !== undefined && h2 !== undefined && h2.y > h0.y).toBe(true);

    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-stacked',
        title: 'Cluster Capacity',
        unit: 'TB',
        mode: 'stacked',
        orientation: 'vertical',
        showValues: true,
        categories,
        series,
        defaultActiveCategoryIndex: 1,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(attrOfNode(root, 'data-mode')).toBe('stacked');

      // Stacked tooltip displays cumulative total subtitle alongside series rows.
      const subtitleNode = findNodeById(root, 'bc-stacked-tooltip-subtitle');
      expect(subtitleNode).not.toBeNull();
      expect(subtitleNode !== null ? collectNodeText(subtitleNode) : []).toEqual(['Total 90 TB']);

      // Direct stacked total labels render for small category count (<= 10).
      const totalLabel = findNodeById(root, 'bc-stacked-val-total-1');
      expect(totalLabel).not.toBeNull();
      expect(totalLabel !== null ? collectNodeText(totalLabel) : []).toEqual(['90']);

      // Inspecting Q3 with null storage reports '-' without unit in tooltip.
      view.focus('bc-stacked-plotFrame');
      view.pressKey('ArrowRight');
      const missingVal = findNodeById(view.root(), 'bc-stacked-tooltip-value-storage');
      expect(missingVal !== null ? collectNodeText(missingVal) : []).toEqual(['-']);
      expect(findNodeById(view.root(), 'bc-stacked-tooltip-unit-storage')).toBeNull();
      expect(
        collectNodeText(findNodeById(view.root(), 'bc-stacked-tooltip-subtitle') as never),
      ).toEqual(['Total 50 TB']);
    } finally {
      view.dispose();
    }
  });

  test('supports horizontal orientation with ArrowDown, ArrowUp, localY pointer inspection, and direct value labels', () => {
    const categories = ['Gateway', 'Planner', 'Indexer', 'Archive'];
    const width = 440;
    const height = 200;
    const plotBox = { x: 76, y: 12, width: width - 112, height: height - 36 };
    const expectedGeom = computeBarChartGeometry(categories, [], plotBox, {
      mode: 'grouped',
      orientation: 'horizontal',
    });

    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-horiz',
        title: 'Latency Ranking',
        unit: 'ms',
        orientation: 'horizontal',
        width,
        height,
        showValues: true,
        categories,
        series: [{ id: 'p95', label: 'P95', values: [180, 140, 110, 75] }],
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(attrOfNode(root, 'data-orientation')).toBe('horizontal');

      // Direct bar value labels render when showValues is true and categories.length <= 10.
      const valNode = findNodeById(root, 'bc-horiz-val-p95-0');
      expect(valNode).not.toBeNull();
      expect(valNode !== null ? collectNodeText(valNode) : []).toEqual(['180']);

      // Keyboard ArrowDown and ArrowUp navigate horizontal bar categories.
      view.focus('bc-horiz-plotFrame');
      view.pressKey('ArrowDown');
      expect(collectNodeText(findNodeById(view.root(), 'bc-horiz-tooltip-title') as never)).toEqual(
        ['Gateway'],
      );

      view.pressKey('ArrowDown');
      expect(collectNodeText(findNodeById(view.root(), 'bc-horiz-tooltip-title') as never)).toEqual(
        ['Planner'],
      );

      view.pressKey('ArrowUp');
      expect(collectNodeText(findNodeById(view.root(), 'bc-horiz-tooltip-title') as never)).toEqual(
        ['Gateway'],
      );

      // Pointer move and pointer down resolve localY against horizontal categoryAnchors.
      const plotFrame = findNodeById(
        view.root(),
        'bc-horiz-plotFrame',
      ) as unknown as RecordedNode | null;
      const moveHandler = plotFrame?.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      expect(typeof moveHandler).toBe('function');

      const indexerY = expectedGeom.categoryAnchors[2]?.center ?? 120;
      const cx = makeFakeContext();
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: 140, y: indexerY },
            local_position: { x: 140, y: indexerY },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cx,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'bc-horiz-tooltip-title') as never)).toEqual(
        ['Indexer'],
      );

      const plotFrame2 = findNodeById(
        view.root(),
        'bc-horiz-plotFrame',
      ) as unknown as RecordedNode | null;
      const downHandler = plotFrame2?.mouseDown.get('left');
      expect(typeof downHandler).toBe('function');
      const archiveY = expectedGeom.categoryAnchors[3]?.center ?? 160;
      downHandler?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: 140, y: archiveY },
          local_position: { x: 140, y: archiveY },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cx,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'bc-horiz-tooltip-title') as never)).toEqual(
        ['Archive'],
      );
    } finally {
      view.dispose();
    }
  });

  test('supports vertical keyboard ArrowRight, ArrowLeft, Home, and End, plus Escape, localX pointer, controller, and controlled mode', () => {
    const events: Array<{ index: number | null; reason: BarChartChangeReason; source: string }> =
      [];
    const controller: BarChartController = createBarChartController();
    const categories = ['A', 'B', 'C', 'D'];
    const width = 440;
    const height = 200;
    const plotBox = { x: 44, y: 18, width: width - 56, height: height - 42 };
    const expectedGeom = computeBarChartGeometry(categories, [], plotBox, {
      mode: 'grouped',
      orientation: 'vertical',
    });

    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-keys',
        title: 'Stage Throughput',
        width,
        height,
        categories,
        series: [{ id: 'ops', label: 'Ops', values: [12, 24, 36, 48] }],
        controller,
        onActiveCategoryChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'bc-keys-tooltip')).toBeNull();
      view.focus('bc-keys-plotFrame');

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'A',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'D',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'C',
      ]);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'A',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'bc-keys-tooltip')).toBeNull();
      expect(findNodeById(view.root(), 'bc-keys-highlight')).toBeNull();

      expect(events.map((e) => [e.index, e.reason, e.source])).toEqual([
        [0, 'arrow-key', 'keyboard'],
        [3, 'end-key', 'keyboard'],
        [2, 'arrow-key', 'keyboard'],
        [0, 'home-key', 'keyboard'],
        [null, 'escape-key', 'keyboard'],
      ]);

      // Pointer localX snaps to nearest vertical category anchor.
      const plotFrame = findNodeById(
        view.root(),
        'bc-keys-plotFrame',
      ) as unknown as RecordedNode | null;
      const moveHandler = plotFrame?.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      const cx = makeFakeContext();
      const catBX = expectedGeom.categoryAnchors[1]?.center ?? 160;
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: catBX, y: 80 },
            local_position: { x: catBX, y: 80 },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cx,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'B',
      ]);

      controller.call((api) => api.setActiveCategoryIndex(3));
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'bc-keys-tooltip-title') as never)).toEqual([
        'D',
      ]);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'bc-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }

    // Controlled activeCategoryIndex, cancelable callback, custom formatValue, and visibility flags.
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const ctrlView = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-ctrl',
        categories: ['X', 'Y', 'Z'],
        series: [{ id: 's1', label: 'Rate', values: [10, 20, 30] }],
        activeCategoryIndex: controlledIdx,
        formatValue: (v) => `${v.toFixed(1)}x`,
        onActiveCategoryChange: (next, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          controlledIdx = next;
        },
      }),
    );

    try {
      expect(
        collectNodeText(findNodeById(ctrlView.root(), 'bc-ctrl-tooltip-value-s1') as never),
      ).toEqual(['20.0x']);
      ctrlView.focus('bc-ctrl-plotFrame');
      ctrlView.pressKey('ArrowRight');
      expect(controlledIdx).toBe(2);
      ctrlView.rerender();
      expect(
        collectNodeText(findNodeById(ctrlView.root(), 'bc-ctrl-tooltip-title') as never),
      ).toEqual(['Z']);

      cancelNext = true;
      ctrlView.pressKey('Escape');
      expect(controlledIdx).toBe(2);
    } finally {
      ctrlView.dispose();
    }

    const minimal = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-min',
        categories: ['X', 'Y', 'Z'],
        series: [{ id: 's1', label: 'Rate', values: [10, 20, 30] }],
        showLegend: false,
        showTooltip: false,
        defaultActiveCategoryIndex: 1,
      }),
    );
    try {
      expect(findNodeById(minimal.root(), 'bc-min-legend')).toBeNull();
      expect(findNodeById(minimal.root(), 'bc-min-tooltip')).toBeNull();
      expect(findNodeById(minimal.root(), 'bc-min-highlight')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders polite empty state when dataset is empty or all-null', () => {
    const emptyView = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-empty',
        title: 'Offline Metrics',
        categories: [],
        series: [],
      }),
    );

    try {
      const root = emptyView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'bc-empty-empty')).not.toBeNull();
      expect(findNodeById(root, 'bc-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'bc-empty-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('No series data');
    } finally {
      emptyView.dispose();
    }

    const allNullView = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-nulls',
        emptyLabel: 'Awaiting bucket totals',
        categories: ['A', 'B'],
        series: [{ id: 's1', label: 'Bucket', values: [null, null] }],
      }),
    );
    try {
      expect(findNodeById(allNullView.root(), 'bc-nulls-empty')).not.toBeNull();
      expect(collectNodeText(allNullView.root()).join(' ')).toContain('Awaiting bucket totals');
    } finally {
      allNullView.dispose();
    }
  });

  test('keeps realistic 24-category x 3-series (72-bar) dataset with open tooltip within element <= 150 and skinParts <= 40 budgets', () => {
    const categories = Array.from(
      { length: 24 },
      (_unused, idx) => `${String(idx).padStart(2, '0')}h`,
    );
    const series = [
      {
        id: 'freight',
        label: 'Freight',
        values: categories.map((_c, i) => 55 + Math.round(Math.sin(i * 0.4) * 18)),
      },
      {
        id: 'express',
        label: 'Express',
        values: categories.map((_c, i) => 38 + Math.round(Math.cos(i * 0.35) * 12)),
      },
      {
        id: 'cold',
        label: 'Cold chain',
        values: categories.map((_c, i) => 24 + Math.round(Math.sin(i * 0.3 + 1) * 8)),
      },
    ];

    const view = mountKit((ctx) =>
      renderBarChart(ctx, {
        id: 'bc-72',
        title: '24-Hour Dispatch Load',
        subtitle: 'Three-lane hourly bar breakdown',
        unit: 'jobs',
        mode: 'grouped',
        orientation: 'vertical',
        showValues: true,
        categories,
        series,
        defaultActiveCategoryIndex: 12,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);

      // Tooltip is open with all 3 series values present.
      expect(findNodeById(root, 'bc-72-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'bc-72-tooltip-row-cold')).not.toBeNull();

      // Decimated category labels stay <= 8.
      const catLabels = allNodes.filter((n) => n.idName?.startsWith('bc-72-catlabel-'));
      expect(catLabels.length).toBeLessThanOrEqual(8);

      // Direct value labels are suppressed when categories.length > 10.
      const valueLabels = allNodes.filter((n) => n.idName?.startsWith('bc-72-val-'));
      expect(valueLabels.length).toBe(0);

      // Hard QuickJS speed & DOM budgets.
      expect(allNodes.length).toBeLessThanOrEqual(150);
      expect(skinParts.length).toBeLessThanOrEqual(40);
      expect(allNodes.length).toBe(85);
      expect(skinParts.length).toBe(32);
    } finally {
      view.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(BAR_CHART_CATALOGUE_ENTRY.id).toBe('bar-chart');
    expect(BAR_CHART_CATALOGUE_ENTRY.title).toBe('Bar Chart');
    expect(BAR_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(BAR_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of BAR_CHART_CATALOGUE_ENTRY.scenes) {
      for (const density of ['regular', 'compact'] as const) {
        const view = mountKit((ctx) => scene.render({ ...ctx, density }));
        try {
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });
});
