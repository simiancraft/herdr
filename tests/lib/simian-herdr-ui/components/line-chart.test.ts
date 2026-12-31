import { describe, expect, test } from 'bun:test';
import type {
  LineChartApi,
  LineChartChangeReason,
  LineChartController,
  LineChartOptions,
  LineChartPrimitiveInstance,
  LineChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/line-chart/line-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { computeCartesianLineGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts'
);
const { createLineChartController, lineChartPrimitive, renderLineChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/line-chart/line-chart.ts'
);
const { LINE_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/line-chart/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/line-chart', () => {
  test('renders multi-series vector polylines with distinct dash patterns, markers, and legend items', () => {
    const primOpts: LineChartOptions = {
      id: 'lc-prim',
      title: 'Bus Throughput',
      categories: ['00:00', '04:00', '08:00', '12:00'],
      series: [
        { id: 'in', label: 'Ingress', values: [20, 40, 60, 80] },
        { id: 'out', label: 'Egress', values: [15, 30, 45, 55] },
        { id: 'buf', label: 'Buffer', values: [5, 10, 18, 22] },
      ],
    };
    const instance: LineChartPrimitiveInstance = lineChartPrimitive.create(primOpts);
    const api: LineChartApi = instance.api;
    expect(api.getCategoryCount()).toBe(4);
    expect(api.getActiveCategoryIndex()).toBeNull();

    const renderOpts: LineChartRenderOptions = {
      ...primOpts,
      id: 'lc-multi',
      subtitle: 'Rolling window',
      unit: 'MB/s',
      defaultActiveCategoryIndex: 2,
    };

    const view = mountKit((ctx) => renderLineChart(ctx, renderOpts));
    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const segIn = findNodeById(root, 'lc-multi-series-in-seg-0') as unknown as RecordedNode;
      const segOut = findNodeById(root, 'lc-multi-series-out-seg-0') as unknown as RecordedNode;
      const segBuf = findNodeById(root, 'lc-multi-series-buf-seg-0') as unknown as RecordedNode;
      expect(segIn).not.toBeNull();
      expect(segOut).not.toBeNull();
      expect(segBuf).not.toBeNull();

      // Solid first series, dashed second series, dotted third series for monochrome distinction.
      expect(segIn.childNodes[0]?.paintPathArg?.dashed).toEqual([]);
      expect(segOut.childNodes[0]?.paintPathArg?.dashed).toEqual([6, 3]);
      expect(segBuf.childNodes[0]?.paintPathArg?.dashed).toEqual([2, 2]);

      expect(findNodeById(root, 'lc-multi-crosshair')).not.toBeNull();
      expect(findNodesBySlot(root, 'line-chart-legendItem').length).toBe(3);

      const text = collectNodeText(root).join(' ');
      expect(text).toContain('Bus Throughput');
      expect(text).toContain('Rolling window');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('08:00');
      expect(text).toContain('60');
      expect(text).toContain('MB/s');

      const plotFrame = findNodeById(root, 'lc-multi-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Bus Throughput');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('3 series');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('08:00');
      }
    } finally {
      view.dispose();
    }
  });

  test('splits null gaps into disconnected segments and renders - without unit in composed chart-tooltip', () => {
    const view = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-gaps',
        title: 'Probe Continuity',
        unit: 'ms',
        categories: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'],
        series: [
          { id: 'p1', label: 'Primary', values: [40, 48, null, null, 52, 60] },
          { id: 'p2', label: 'Backup', values: [35, 39, 44, 46, 48, 50] },
        ],
        defaultActiveCategoryIndex: 2,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      // Primary series splits cleanly across the null gap into 2 disconnected segments.
      expect(findNodeById(root, 'lc-gaps-series-p1-seg-0')).not.toBeNull();
      expect(findNodeById(root, 'lc-gaps-series-p1-seg-1')).not.toBeNull();
      expect(findNodeById(root, 'lc-gaps-series-p1-seg-2')).toBeNull();
      expect(findNodeById(root, 'lc-gaps-series-p2-seg-0')).not.toBeNull();

      // Shared chart-tooltip renders '-' without unit for missing p1, and '44' with 'ms' for p2.
      const p1Value = findNodeById(root, 'lc-gaps-tooltip-value-p1');
      const p2Value = findNodeById(root, 'lc-gaps-tooltip-value-p2');
      expect(p1Value !== null ? collectNodeText(p1Value) : []).toEqual(['-']);
      expect(p2Value !== null ? collectNodeText(p2Value) : []).toEqual(['44']);
      expect(findNodeById(root, 'lc-gaps-tooltip-unit-p1')).toBeNull();
      expect(findNodeById(root, 'lc-gaps-tooltip-unit-p2')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports keyboard ArrowRight, ArrowLeft, Home, End, and Escape datum inspection and controller API', () => {
    const events: Array<{ index: number | null; reason: LineChartChangeReason; source: string }> =
      [];
    const controller: LineChartController = createLineChartController();

    const view = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-keys',
        title: 'Thermal Profile',
        unit: 'C',
        categories: ['00m', '15m', '30m', '45m'],
        series: [{ id: 'core', label: 'Core', values: [30, 42, 51, 39] }],
        controller,
        onActiveCategoryChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'lc-keys-tooltip')).toBeNull();
      view.focus('lc-keys-plotFrame');

      view.pressKey('ArrowRight');
      expect(findNodeById(view.root(), 'lc-keys-tooltip-title')).not.toBeNull();
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '00m',
      ]);

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '15m',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '45m',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '30m',
      ]);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '00m',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'lc-keys-tooltip')).toBeNull();
      expect(findNodeById(view.root(), 'lc-keys-crosshair')).toBeNull();

      expect(events.map((e) => [e.index, e.reason, e.source])).toEqual([
        [0, 'arrow-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [3, 'end-key', 'keyboard'],
        [2, 'arrow-key', 'keyboard'],
        [0, 'home-key', 'keyboard'],
        [null, 'escape-key', 'keyboard'],
      ]);

      controller.call((api) => api.setActiveCategoryIndex(2));
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'lc-keys-tooltip-title') as never)).toEqual([
        '30m',
      ]);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'lc-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('resolves nearest category on pointer move and pointer down over plotFrame', () => {
    const categories = ['Q1', 'Q2', 'Q3', 'Q4'];
    const width = 440;
    const height = 200;
    const plotBox = { x: 44, y: 12, width: width - 56, height: height - 36 };
    const expectedGeom = computeCartesianLineGeometry(categories, [], plotBox);

    const view = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-ptr',
        title: 'Quarterly Load',
        width,
        height,
        categories,
        series: [{ id: 'load', label: 'Load', values: [12, 24, 36, 48] }],
      }),
    );

    try {
      const plotFrame = findNodeById(
        view.root(),
        'lc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      expect(plotFrame).not.toBeNull();

      const moveHandler = plotFrame?.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      expect(typeof moveHandler).toBe('function');

      const q3X = expectedGeom.xAnchors[2]?.x ?? 280;
      const cx = makeFakeContext();
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: q3X, y: 60 },
            local_position: { x: q3X, y: 60 },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cx,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'lc-ptr-tooltip-title') as never)).toEqual([
        'Q3',
      ]);

      const plotFrame2 = findNodeById(
        view.root(),
        'lc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      const downHandler = plotFrame2?.mouseDown.get('left');
      expect(typeof downHandler).toBe('function');
      const q1X = expectedGeom.xAnchors[0]?.x ?? 44;
      downHandler?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: q1X, y: 80 },
          local_position: { x: q1X, y: 80 },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cx,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'lc-ptr-tooltip-title') as never)).toEqual([
        'Q1',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders polite empty state when dataset is empty or all-null', () => {
    const emptyView = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-empty',
        title: 'Offline Feed',
        categories: [],
        series: [],
      }),
    );

    try {
      const root = emptyView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'lc-empty-empty')).not.toBeNull();
      expect(findNodeById(root, 'lc-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'lc-empty-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('No series data');
    } finally {
      emptyView.dispose();
    }

    const allNullView = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-nulls',
        emptyLabel: 'Awaiting telemetry',
        categories: ['A', 'B', 'C'],
        series: [{ id: 's1', label: 'Sensor', values: [null, null, null] }],
      }),
    );
    try {
      expect(findNodeById(allNullView.root(), 'lc-nulls-empty')).not.toBeNull();
      expect(collectNodeText(allNullView.root()).join(' ')).toContain('Awaiting telemetry');
    } finally {
      allNullView.dispose();
    }
  });

  test('keeps realistic 48-bucket x 4-series (192-datum) chart with open tooltip strictly within element and skin-part budgets', () => {
    const categories = Array.from({ length: 48 }, (_unused, idx) => {
      const hh = String(Math.floor(idx / 2)).padStart(2, '0');
      const mm = idx % 2 === 0 ? '00' : '30';
      return `${hh}:${mm}`;
    });
    const series = [
      {
        id: 's1',
        label: 'Node alpha',
        values: categories.map((_c, i) => 60 + Math.round(Math.sin(i * 0.35) * 20)),
      },
      {
        id: 's2',
        label: 'Node beta',
        values: categories.map((_c, i) => 48 + Math.round(Math.cos(i * 0.28) * 16)),
      },
      {
        id: 's3',
        label: 'Node gamma',
        values: categories.map((_c, i) => 35 + Math.round(Math.sin(i * 0.22 + 1) * 12)),
      },
      {
        id: 's4',
        label: 'Node delta',
        values: categories.map((_c, i) => 22 + Math.round(Math.cos(i * 0.19 + 0.5) * 9)),
      },
    ];

    const view = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-192',
        title: '48-Bucket Cluster Telemetry',
        subtitle: 'Four-node half-hour cadence',
        unit: 'MB/s',
        categories,
        series,
        defaultActiveCategoryIndex: 24,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);

      // Verify tooltip is open and all 4 series values are present.
      expect(findNodeById(root, 'lc-192-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'lc-192-tooltip-row-s4')).not.toBeNull();

      // Decimated X labels stay compact and bounded (<= 7).
      const xLabels = allNodes.filter((n) => n.idName?.startsWith('lc-192-xlabel-'));
      expect(xLabels.length).toBeLessThanOrEqual(7);

      // High-density markers render only endpoints and active category (<= 12 across 4 series).
      const markers = allNodes.filter((n) => n.idName?.startsWith('lc-192-marker-'));
      expect(markers.length).toBeLessThanOrEqual(12);

      // Hard QuickJS speed & DOM budgets.
      expect(allNodes.length).toBeLessThanOrEqual(140);
      expect(skinParts.length).toBeLessThanOrEqual(40);
      expect(allNodes.length).toBe(96);
      expect(skinParts.length).toBe(40);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled activeCategoryIndex, cancelable changes, formatValue, and visibility flags', () => {
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const seenReasons: LineChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-ctrl',
        title: 'Controlled Stream',
        categories: ['A', 'B', 'C'],
        series: [{ id: 's1', label: 'Rate', values: [10, 20, 30] }],
        activeCategoryIndex: controlledIdx,
        formatValue: (v) => `${v.toFixed(1)}x`,
        onActiveCategoryChange: (next, details) => {
          seenReasons.push(details.reason);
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
        collectNodeText(findNodeById(view.root(), 'lc-ctrl-tooltip-value-s1') as never),
      ).toEqual(['20.0x']);
      view.focus('lc-ctrl-plotFrame');
      view.pressKey('ArrowRight');
      expect(controlledIdx).toBe(2);
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'lc-ctrl-tooltip-title') as never)).toEqual([
        'C',
      ]);

      cancelNext = true;
      view.pressKey('Escape');
      expect(controlledIdx).toBe(2);
      expect(seenReasons).toEqual(['arrow-key', 'escape-key']);
    } finally {
      view.dispose();
    }

    const minimal = mountKit((ctx) =>
      renderLineChart(ctx, {
        id: 'lc-min',
        categories: ['A', 'B', 'C'],
        series: [{ id: 's1', label: 'Rate', values: [10, 20, 30] }],
        showLegend: false,
        showTooltip: false,
        showMarkers: false,
        defaultActiveCategoryIndex: 1,
      }),
    );
    try {
      const root = minimal.root();
      expect(findNodeById(root, 'lc-min-legend')).toBeNull();
      expect(findNodeById(root, 'lc-min-tooltip')).toBeNull();
      expect(findNodeById(root, 'lc-min-marker-s1-1')).toBeNull();
      expect(findNodeById(root, 'lc-min-crosshair')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(LINE_CHART_CATALOGUE_ENTRY.id).toBe('line-chart');
    expect(LINE_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(LINE_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of LINE_CHART_CATALOGUE_ENTRY.scenes) {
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
