import { describe, expect, test } from 'bun:test';
import type {
  AreaChartApi,
  AreaChartChangeReason,
  AreaChartController,
  AreaChartMode,
  AreaChartOptions,
  AreaChartPrimitiveInstance,
  AreaChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/area-chart/area-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { computeCartesianAreaGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts'
);
const { areaChartPrimitive, createAreaChartController, renderAreaChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/area-chart/area-chart.ts'
);
const { AREA_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/area-chart/scene.ts'
);
const { attrOfNode, collectNodeText, findAllNodes, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/area-chart', () => {
  test('renders stacked translucent polygons, dashed top strokes, markers, legend, and stacked total subtitle in chart-tooltip', () => {
    const mode: AreaChartMode = 'stacked';
    const primOpts: AreaChartOptions = {
      id: 'ac-prim',
      mode,
      title: 'Cluster Power Budget',
      categories: ['00:00', '04:00', '08:00', '12:00'],
      series: [
        { id: 'compute', label: 'Compute', values: [100, 120, 140, 160] },
        { id: 'storage', label: 'Storage', values: [40, 50, 60, 65] },
        { id: 'cooling', label: 'Cooling', values: [20, 25, 30, 35] },
      ],
    };
    const instance: AreaChartPrimitiveInstance = areaChartPrimitive.create(primOpts);
    const api: AreaChartApi = instance.api;
    expect(api.getCategoryCount()).toBe(4);
    expect(api.getMode()).toBe('stacked');
    expect(api.getActiveCategoryIndex()).toBeNull();

    const renderOpts: AreaChartRenderOptions = {
      ...primOpts,
      id: 'ac-stacked',
      subtitle: 'Cumulative subsystem load',
      unit: 'kW',
      defaultActiveCategoryIndex: 2,
    };

    const view = mountKit((ctx) => renderAreaChart(ctx, renderOpts));
    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const areaCompute = findNodeById(root, 'ac-stacked-area-compute') as unknown as RecordedNode;
      const areaStorage = findNodeById(root, 'ac-stacked-area-storage') as unknown as RecordedNode;
      const areaCooling = findNodeById(root, 'ac-stacked-area-cooling') as unknown as RecordedNode;
      expect(areaCompute).not.toBeNull();
      expect(areaStorage).not.toBeNull();
      expect(areaCooling).not.toBeNull();

      // Closed area polygons paint translucent Background.solid fills (distinct from raw stroke Color).
      expect(areaCompute.childNodes[0]?.kind).toBe('paint_path');
      expect((areaCompute.childNodes[0]?.paintColor as { kind?: string } | null)?.kind).toBe(
        'solid',
      );
      expect(areaStorage.childNodes[0]?.kind).toBe('paint_path');
      expect((areaStorage.childNodes[0]?.paintColor as { kind?: string } | null)?.kind).toBe(
        'solid',
      );
      expect(areaCooling.childNodes[0]?.kind).toBe('paint_path');
      expect((areaCooling.childNodes[0]?.paintColor as { kind?: string } | null)?.kind).toBe(
        'solid',
      );

      // Top stroke polylines preserve monochrome distinction with series dash patterns.
      const strokeCompute = findNodeById(
        root,
        'ac-stacked-stroke-compute',
      ) as unknown as RecordedNode;
      const strokeStorage = findNodeById(
        root,
        'ac-stacked-stroke-storage',
      ) as unknown as RecordedNode;
      const strokeCooling = findNodeById(
        root,
        'ac-stacked-stroke-cooling',
      ) as unknown as RecordedNode;
      expect(strokeCompute.childNodes[0]?.paintPathArg?.dashed).toEqual([]);
      expect(strokeStorage.childNodes[0]?.paintPathArg?.dashed).toEqual([6, 3]);
      expect(strokeCooling.childNodes[0]?.paintPathArg?.dashed).toEqual([2, 2]);

      expect(findNodeById(root, 'ac-stacked-crosshair')).not.toBeNull();
      expect(findNodeById(root, 'ac-stacked-legend-item-compute')).not.toBeNull();
      expect(findNodeById(root, 'ac-stacked-legend-item-storage')).not.toBeNull();
      expect(findNodeById(root, 'ac-stacked-legend-item-cooling')).not.toBeNull();

      // Composed chart-tooltip includes the stacked total subtitle (140 + 60 + 30 = 230 kW).
      const tooltipSubtitle = findNodeById(root, 'ac-stacked-tooltip-subtitle');
      expect(tooltipSubtitle).not.toBeNull();
      expect(tooltipSubtitle !== null ? collectNodeText(tooltipSubtitle) : []).toEqual([
        'Total: 230 kW',
      ]);

      const text = collectNodeText(root).join(' ');
      expect(text).toContain('Cluster Power Budget');
      expect(text).toContain('Cumulative subsystem load');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('08:00');
      expect(text).toContain('140');
      expect(text).toContain('kW');

      const plotFrame = findNodeById(root, 'ac-stacked-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'data-mode')).toBe('stacked');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Cluster Power Budget');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('stacked');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('3 series');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('08:00');
      }
    } finally {
      view.dispose();
    }
  });

  test('renders layered mode with 0.18 translucent fills, dashed top strokes, and no stacked total subtitle', () => {
    const view = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-layered',
        mode: 'layered',
        title: 'Regional Throughput',
        unit: 'req/s',
        categories: ['Mon', 'Tue', 'Wed', 'Thu'],
        series: [
          { id: 'east', label: 'East', values: [120, 150, 130, 170] },
          { id: 'west', label: 'West', values: [90, 110, 125, 140] },
        ],
        defaultActiveCategoryIndex: 1,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const areaEast = findNodeById(root, 'ac-layered-area-east') as unknown as RecordedNode;
      const areaWest = findNodeById(root, 'ac-layered-area-west') as unknown as RecordedNode;
      expect(areaEast).not.toBeNull();
      expect(areaWest).not.toBeNull();
      expect(areaEast.childNodes[0]?.kind).toBe('paint_path');
      expect((areaEast.childNodes[0]?.paintColor as { kind?: string } | null)?.kind).toBe('solid');
      expect(areaWest.childNodes[0]?.kind).toBe('paint_path');
      expect((areaWest.childNodes[0]?.paintColor as { kind?: string } | null)?.kind).toBe('solid');

      const strokeEast = findNodeById(root, 'ac-layered-stroke-east') as unknown as RecordedNode;
      const strokeWest = findNodeById(root, 'ac-layered-stroke-west') as unknown as RecordedNode;
      expect(strokeEast.childNodes[0]?.paintPathArg?.dashed).toEqual([]);
      expect(strokeWest.childNodes[0]?.paintPathArg?.dashed).toEqual([6, 3]);

      // Layered mode does not render a stacked Total subtitle in chart-tooltip.
      expect(findNodeById(root, 'ac-layered-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'ac-layered-tooltip-subtitle')).toBeNull();
      expect(collectNodeText(findNodeById(root, 'ac-layered-tooltip-title') as never)).toEqual([
        'Tue',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports keyboard ArrowRight, ArrowLeft, Home, and End, plus Escape inspection and controller API', () => {
    const events: Array<{ index: number | null; reason: AreaChartChangeReason; source: string }> =
      [];
    const controller: AreaChartController = createAreaChartController();

    const view = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-keys',
        title: 'Thermal Envelope',
        unit: 'W',
        categories: ['00m', '15m', '30m', '45m'],
        series: [
          { id: 'core', label: 'Core', values: [30, 42, 51, 39] },
          { id: 'aux', label: 'Aux', values: [10, 12, 15, 11] },
        ],
        controller,
        onActiveCategoryChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'ac-keys-tooltip')).toBeNull();
      view.focus('ac-keys-plotFrame');

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '00m',
      ]);
      expect(
        collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-subtitle') as never),
      ).toEqual(['Total: 40 W']);

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '15m',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '45m',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '30m',
      ]);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '00m',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'ac-keys-tooltip')).toBeNull();
      expect(findNodeById(view.root(), 'ac-keys-crosshair')).toBeNull();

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
      expect(collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-title') as never)).toEqual([
        '30m',
      ]);
      expect(
        collectNodeText(findNodeById(view.root(), 'ac-keys-tooltip-subtitle') as never),
      ).toEqual(['Total: 66 W']);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'ac-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('resolves nearest category on pointer move and pointer down over plotFrame', () => {
    const categories = ['Q1', 'Q2', 'Q3', 'Q4'];
    const width = 440;
    const height = 200;
    const plotBox = { x: 44, y: 12, width: width - 56, height: height - 36 };
    const expectedGeom = computeCartesianAreaGeometry(categories, [], plotBox, { stacked: true });

    const view = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-ptr',
        title: 'Quarterly Reserve',
        width,
        height,
        categories,
        series: [{ id: 'load', label: 'Load', values: [12, 24, 36, 48] }],
      }),
    );

    try {
      const plotFrame = findNodeById(
        view.root(),
        'ac-ptr-plotFrame',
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
      expect(collectNodeText(findNodeById(view.root(), 'ac-ptr-tooltip-title') as never)).toEqual([
        'Q3',
      ]);

      const plotFrame2 = findNodeById(
        view.root(),
        'ac-ptr-plotFrame',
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
      expect(collectNodeText(findNodeById(view.root(), 'ac-ptr-tooltip-title') as never)).toEqual([
        'Q1',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders polite empty state when dataset is empty or all-null', () => {
    const emptyView = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-empty',
        title: 'Offline Power Bus',
        categories: [],
        series: [],
      }),
    );

    try {
      const root = emptyView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'ac-empty-empty')).not.toBeNull();
      expect(findNodeById(root, 'ac-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'ac-empty-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('No series data');
    } finally {
      emptyView.dispose();
    }

    const allNullView = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-nulls',
        emptyLabel: 'Awaiting power readings',
        categories: ['A', 'B', 'C'],
        series: [{ id: 's1', label: 'Sensor', values: [null, null, null] }],
      }),
    );
    try {
      expect(findNodeById(allNullView.root(), 'ac-nulls-empty')).not.toBeNull();
      expect(collectNodeText(allNullView.root()).join(' ')).toContain('Awaiting power readings');
    } finally {
      allNullView.dispose();
    }
  });

  test('keeps realistic 48-bucket x 4-series (192-datum) stacked chart with open tooltip strictly within element and skin-part budgets', () => {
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
      renderAreaChart(ctx, {
        id: 'ac-192',
        mode: 'stacked',
        title: '48-Bucket Cluster Power',
        subtitle: 'Four-node half-hour cadence',
        unit: 'kW',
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

      // Verify tooltip is open with stacked total subtitle and all 4 series values.
      expect(findNodeById(root, 'ac-192-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'ac-192-tooltip-subtitle')).not.toBeNull();
      expect(findNodeById(root, 'ac-192-tooltip-row-s4')).not.toBeNull();

      // Decimated X labels stay compact and bounded (<= 7).
      const xLabels = allNodes.filter((n) => n.idName?.startsWith('ac-192-xlabel-'));
      expect(xLabels.length).toBeLessThanOrEqual(7);

      // High-density markers render only endpoints and active category (<= 12 across 4 series).
      const markers = allNodes.filter((n) => n.idName?.startsWith('ac-192-marker-'));
      expect(markers.length).toBeLessThanOrEqual(12);

      // Hard QuickJS speed and DOM budgets.
      expect(allNodes.length).toBeLessThanOrEqual(140);
      expect(skinParts.length).toBeLessThanOrEqual(40);
      expect(allNodes.length).toBe(102);
      expect(skinParts.length).toBe(37);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled activeCategoryIndex, cancelable changes, formatValue, and visibility flags', () => {
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const seenReasons: AreaChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderAreaChart(ctx, {
        id: 'ac-ctrl',
        title: 'Controlled Load',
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
        collectNodeText(findNodeById(view.root(), 'ac-ctrl-tooltip-value-s1') as never),
      ).toEqual(['20.0x']);
      expect(
        collectNodeText(findNodeById(view.root(), 'ac-ctrl-tooltip-subtitle') as never),
      ).toEqual(['Total: 20.0x']);
      view.focus('ac-ctrl-plotFrame');
      view.pressKey('ArrowRight');
      expect(controlledIdx).toBe(2);
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'ac-ctrl-tooltip-title') as never)).toEqual([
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
      renderAreaChart(ctx, {
        id: 'ac-min',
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
      expect(findNodeById(root, 'ac-min-legend')).toBeNull();
      expect(findNodeById(root, 'ac-min-tooltip')).toBeNull();
      expect(findNodeById(root, 'ac-min-marker-s1-1')).toBeNull();
      expect(findNodeById(root, 'ac-min-crosshair')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(AREA_CHART_CATALOGUE_ENTRY.id).toBe('area-chart');
    expect(AREA_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(AREA_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of AREA_CHART_CATALOGUE_ENTRY.scenes) {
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
