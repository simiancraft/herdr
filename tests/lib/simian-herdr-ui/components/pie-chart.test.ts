import { describe, expect, test } from 'bun:test';
import type {
  PieChartApi,
  PieChartChangeReason,
  PieChartController,
  PieChartOptions,
  PieChartPrimitiveInstance,
  PieChartRenderOptions,
  PieChartVariant,
} from '../../../../src/lib/simian-herdr-ui/components/pie-chart/pie-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { computePieChartGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts'
);
const { createPieChartController, pieChartPrimitive, renderPieChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/pie-chart/pie-chart.ts'
);
const { PIE_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/pie-chart/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/pie-chart', () => {
  test('renders donut and solid pie vector polygons, center summary readout, markers >= 8%, and direct legend', () => {
    const donutVariant: PieChartVariant = 'donut';
    const primOpts: PieChartOptions = {
      id: 'pc-prim',
      variant: donutVariant,
      title: 'Storage Allocation',
      slices: [
        { id: 'snap', label: 'Snapshots', value: 425 },
        { id: 'data', label: 'Datasets', value: 275 },
        { id: 'idx', label: 'Indexes', value: 180 },
        { id: 'logs', label: 'Logs', value: 80 },
        { id: 'tiny', label: 'Tiny', value: 40 },
      ],
    };
    const instance: PieChartPrimitiveInstance = pieChartPrimitive.create(primOpts);
    const api: PieChartApi = instance.api;
    expect(api.getSliceCount()).toBe(5);
    expect(api.getTotal()).toBe(1000);
    expect(api.getActiveSliceIndex()).toBeNull();

    const tokens = resolveKitTokens();
    const renderOpts: PieChartRenderOptions = {
      ...primOpts,
      id: 'pc-donut',
      subtitle: 'Cluster breakdown',
      centerLabel: 'Allocated',
      unit: 'GB',
      defaultActiveSliceIndex: 0,
    };

    const donutView = mountKit((ctx) => renderPieChart(ctx, renderOpts), { tokens });
    try {
      const root = donutView.root();
      expect(findDuplicateIds(root)).toEqual([]);

      // All 5 non-zero slices painted in ONE vector surface with fill + stroke paths.
      const surface = findNodeById(root, 'pc-donut-surface');
      expect(surface).not.toBeNull();
      const activeSliceNode = findNodeById(root, 'pc-donut-slice-snap') as unknown as RecordedNode;
      const dimmedSliceNode = findNodeById(root, 'pc-donut-slice-data') as unknown as RecordedNode;
      expect(activeSliceNode).not.toBeNull();
      expect(dimmedSliceNode).not.toBeNull();
      expect(activeSliceNode.childNodes.length).toBe(2);
      expect(dimmedSliceNode.childNodes.length).toBe(2);

      const activeFill = activeSliceNode.childNodes[0]?.paintColor as
        | { kind?: string; color?: string }
        | undefined;
      const dimmedFill = dimmedSliceNode.childNodes[0]?.paintColor as
        | { kind?: string; color?: string }
        | undefined;
      expect(activeFill?.kind).toBe('solid');
      expect(activeFill?.color).toBe(tokens.colors.series1);
      expect(dimmedFill?.kind).toBe('solid');
      expect(dimmedFill?.color).toBe(tokens.colors.series2);
      expect(activeSliceNode.childNodes[1]?.paintColor).toBe(tokens.colors.foreground);
      expect(dimmedSliceNode.childNodes[1]?.paintColor).toBe(tokens.colors.surface);

      // Donut center summary readout shows total + unit and centerLabel.
      const centerTotal = findNodeById(root, 'pc-donut-center-total');
      const centerLabel = findNodeById(root, 'pc-donut-center-label');
      expect(centerTotal !== null ? collectNodeText(centerTotal) : []).toEqual(['1000 GB']);
      expect(centerLabel !== null ? collectNodeText(centerLabel) : []).toEqual(['Allocated']);

      // Slice marker glyphs render for slices >= 8% (snap 42.5%, data 27.5%, idx 18.0%, logs 8.0%)
      // and omit tiny slices < 8% (tiny 4.0%).
      expect(findNodeById(root, 'pc-donut-marker-snap')).not.toBeNull();
      expect(findNodeById(root, 'pc-donut-marker-data')).not.toBeNull();
      expect(findNodeById(root, 'pc-donut-marker-idx')).not.toBeNull();
      expect(findNodeById(root, 'pc-donut-marker-logs')).not.toBeNull();
      expect(findNodeById(root, 'pc-donut-marker-tiny')).toBeNull();

      // Direct legend rows include marker glyphs, values, and formatted percentages.
      expect(findNodesBySlot(root, 'pie-chart-legendItem').length).toBe(5);
      const snapPct = findNodeById(root, 'pc-donut-legend-percent-snap');
      expect(snapPct !== null ? collectNodeText(snapPct) : []).toEqual(['42.5%']);

      // Shared chart-tooltip renders value, unit, and percentage share subtitle.
      const tooltipTitle = findNodeById(root, 'pc-donut-tooltip-title');
      const tooltipSubtitle = findNodeById(root, 'pc-donut-tooltip-subtitle');
      const tooltipValue = findNodeById(root, 'pc-donut-tooltip-value-snap');
      const tooltipUnit = findNodeById(root, 'pc-donut-tooltip-unit-snap');
      expect(tooltipTitle !== null ? collectNodeText(tooltipTitle) : []).toEqual(['Snapshots']);
      expect(tooltipSubtitle !== null ? collectNodeText(tooltipSubtitle) : []).toEqual([
        '42.5% of 1000 GB',
      ]);
      expect(tooltipValue !== null ? collectNodeText(tooltipValue) : []).toEqual(['425']);
      expect(tooltipUnit !== null ? collectNodeText(tooltipUnit) : []).toEqual(['GB']);

      const plotFrame = findNodeById(root, 'pc-donut-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'data-variant')).toBe('donut');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Storage Allocation');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('5 slices');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Snapshots');
      }
    } finally {
      donutView.dispose();
    }

    // Solid pie mode omits center overlay and renders solid pie polygons.
    const pieView = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-solid',
        variant: 'pie',
        title: 'Workload Classes',
        slices: [
          { id: 'batch', label: 'Batch', value: 50 },
          { id: 'serve', label: 'Serving', value: 30 },
          { id: 'ingest', label: 'Ingest', value: 20 },
        ],
      }),
    );
    try {
      const root = pieView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'pc-solid-center')).toBeNull();
      expect(findNodeById(root, 'pc-solid-slice-batch')).not.toBeNull();
      expect(findNodeById(root, 'pc-solid-slice-serve')).not.toBeNull();
      expect(findNodeById(root, 'pc-solid-slice-ingest')).not.toBeNull();
      const batchNode = findNodeById(root, 'pc-solid-slice-batch') as unknown as RecordedNode;
      const batchFill = batchNode.childNodes[0]?.paintColor as
        | { kind?: string; color?: string }
        | undefined;
      expect(batchFill?.kind).toBe('solid');
      expect(batchFill?.color).toBe(tokens.colors.series1);
      const plotFrame = findNodeById(root, 'pc-solid-plotFrame');
      expect(plotFrame !== null ? attrOfNode(plotFrame, 'data-variant') : '').toBe('pie');

      // Verify donut polygons trace inner + outer arcs while solid pie sectors meet at center.
      const donutGeom = computePieChartGeometry(
        [
          { id: 'a', label: 'A', value: 60 },
          { id: 'b', label: 'B', value: 40 },
        ],
        { cx: 92, cy: 92, outerRadius: 84, innerRadius: 84 * 0.58 },
      );
      const solidGeom = computePieChartGeometry(
        [
          { id: 'a', label: 'A', value: 60 },
          { id: 'b', label: 'B', value: 40 },
        ],
        { cx: 92, cy: 92, outerRadius: 84, innerRadius: 0 },
      );
      expect(donutGeom.slices[0]?.polygon.length).toBeGreaterThan(
        solidGeom.slices[0]?.polygon.length ?? 0,
      );
      expect(solidGeom.slices[0]?.polygon.at(-1)).toEqual([92, 92]);
    } finally {
      pieView.dispose();
    }
  });

  test('supports keyboard ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, End, and Escape navigation and controller API', () => {
    const events: Array<{ index: number | null; reason: PieChartChangeReason; source: string }> =
      [];
    const controller: PieChartController = createPieChartController();

    const view = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-keys',
        title: 'Queue Split',
        unit: 'jobs',
        slices: [
          { id: 'a', label: 'Alpha', value: 40 },
          { id: 'b', label: 'Beta', value: 30 },
          { id: 'c', label: 'Gamma', value: 20 },
          { id: 'd', label: 'Delta', value: 10 },
        ],
        controller,
        onActiveSliceChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'pc-keys-tooltip')).toBeNull();
      view.focus('pc-keys-plotFrame');

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Alpha',
      ]);

      view.pressKey('ArrowDown');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Beta',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Delta',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Gamma',
      ]);

      view.pressKey('ArrowUp');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Beta',
      ]);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Alpha',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'pc-keys-tooltip')).toBeNull();

      expect(events.map((e) => [e.index, e.reason, e.source])).toEqual([
        [0, 'arrow-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [3, 'end-key', 'keyboard'],
        [2, 'arrow-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [0, 'home-key', 'keyboard'],
        [null, 'escape-key', 'keyboard'],
      ]);

      controller.call((api) => api.setActiveSliceIndex(2));
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'pc-keys-tooltip-title') as never)).toEqual([
        'Gamma',
      ]);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'pc-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('hit-tests polar angles on plotFrame and updates shared tooltip on legend item click', () => {
    const size = 200;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = size / 2 - 8;
    const innerRadius = outerRadius * 0.58;
    const slices = [
      { id: 'q1', label: 'Top Right', value: 25 },
      { id: 'q2', label: 'Bottom Right', value: 25 },
      { id: 'q3', label: 'Bottom Left', value: 25 },
      { id: 'q4', label: 'Top Left', value: 25 },
    ];
    const expectedGeom = computePieChartGeometry(slices, {
      cx,
      cy,
      outerRadius,
      innerRadius,
    });
    const reasons: PieChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-ptr',
        title: 'Quadrant Share',
        unit: 'pts',
        size,
        slices,
        onActiveSliceChange: (_idx, details) => {
          reasons.push(details.reason);
        },
      }),
    );

    try {
      const plotFrame = findNodeById(
        view.root(),
        'pc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      expect(plotFrame).not.toBeNull();

      const moveHandler = plotFrame?.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      expect(typeof moveHandler).toBe('function');
      const cxFake = makeFakeContext();

      // Pointer inside the donut center hole should not select any slice.
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: cx, y: cy },
            local_position: { x: cx, y: cy },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cxFake,
        );
      }
      view.rerender();
      expect(findNodeById(view.root(), 'pc-ptr-tooltip')).toBeNull();

      // Pointer over top-left quadrant (q4, where atan2 < -Math.PI / 2) selects slice 3.
      const q4Anchor = expectedGeom.slices[3]?.labelAnchor ?? { x: cx - 48, y: cy - 48 };
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: q4Anchor.x, y: q4Anchor.y },
            local_position: { x: q4Anchor.x, y: q4Anchor.y },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cxFake,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'pc-ptr-tooltip-title') as never)).toEqual([
        'Top Left',
      ]);
      expect(
        collectNodeText(findNodeById(view.root(), 'pc-ptr-tooltip-subtitle') as never),
      ).toEqual(['25.0% of 100 pts']);

      // Pointer down over bottom-right quadrant (q2) selects slice 1.
      const plotFrame2 = findNodeById(
        view.root(),
        'pc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      const downHandler = plotFrame2?.mouseDown.get('left');
      expect(typeof downHandler).toBe('function');
      const q2Anchor = expectedGeom.slices[1]?.labelAnchor ?? { x: cx + 48, y: cy + 48 };
      downHandler?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: q2Anchor.x, y: q2Anchor.y },
          local_position: { x: q2Anchor.x, y: q2Anchor.y },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cxFake,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'pc-ptr-tooltip-title') as never)).toEqual([
        'Bottom Right',
      ]);

      // Clicking a direct legend row inspects that slice and updates the shared tooltip.
      view.click('pc-ptr-legendItem-q3');
      expect(collectNodeText(findNodeById(view.root(), 'pc-ptr-tooltip-title') as never)).toEqual([
        'Bottom Left',
      ]);
      const activeLegendItem = findNodeById(view.root(), 'pc-ptr-legendItem-q3');
      expect(activeLegendItem !== null ? attrOfNode(activeLegendItem, 'aria-pressed') : '').toBe(
        'true',
      );
      expect(reasons).toEqual(['pointer-move', 'pointer-press', 'legend-press']);
    } finally {
      view.dispose();
    }
  });

  test('renders polite empty state when slices are empty or total is zero', () => {
    const emptyView = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-empty',
        title: 'Offline Pool',
        slices: [],
      }),
    );
    try {
      const root = emptyView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'pc-empty-empty')).not.toBeNull();
      expect(findNodeById(root, 'pc-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'pc-empty-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('No slice data');
    } finally {
      emptyView.dispose();
    }

    const zeroView = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-zero',
        emptyLabel: 'All slices are zero',
        slices: [
          { id: 'z1', label: 'Pool A', value: 0 },
          { id: 'z2', label: 'Pool B', value: -5 },
        ],
      }),
    );
    try {
      expect(findNodeById(zeroView.root(), 'pc-zero-empty')).not.toBeNull();
      expect(findNodeById(zeroView.root(), 'pc-zero-plotFrame')).toBeNull();
      expect(collectNodeText(zeroView.root()).join(' ')).toContain('All slices are zero');
    } finally {
      zeroView.dispose();
    }
  });

  test('keeps realistic 8-slice donut chart with open shared tooltip strictly within element and skin-part budgets', () => {
    const slices = [
      { id: 's1', label: 'Snapshots', value: 240 },
      { id: 's2', label: 'Checkpoints', value: 180 },
      { id: 's3', label: 'Datasets', value: 150 },
      { id: 's4', label: 'Embeddings', value: 120 },
      { id: 's5', label: 'Indexes', value: 100 },
      { id: 's6', label: 'Audit logs', value: 90 },
      { id: 's7', label: 'Artifacts', value: 70 },
      { id: 's8', label: 'Scratch', value: 50 },
    ];

    const view = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-8',
        variant: 'donut',
        title: 'Cluster Storage Pools',
        subtitle: 'Eight active storage partitions',
        centerLabel: 'Total',
        unit: 'GB',
        slices,
        defaultActiveSliceIndex: 0,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);

      // Verify tooltip is open and all 8 legend rows are rendered.
      expect(findNodeById(root, 'pc-8-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'pc-8-tooltip-row-s1')).not.toBeNull();
      expect(findNodesBySlot(root, 'pie-chart-legendItem').length).toBe(8);

      // Hard QuickJS speed & DOM budgets: elements <= 120 and skinParts <= 36.
      expect(allNodes.length).toBeLessThanOrEqual(120);
      expect(skinParts.length).toBeLessThanOrEqual(36);
      expect(allNodes.length).toBe(104);
      expect(skinParts.length).toBe(24);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled activeSliceIndex, cancelable changes, formatValue, and visibility flags', () => {
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const seenReasons: PieChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-ctrl',
        title: 'Controlled Share',
        slices: [
          { id: 'a', label: 'Tier A', value: 50 },
          { id: 'b', label: 'Tier B', value: 30 },
          { id: 'c', label: 'Tier C', value: 20 },
        ],
        activeSliceIndex: controlledIdx,
        formatValue: (v) => `${v.toFixed(1)}u`,
        onActiveSliceChange: (next, details) => {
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
        collectNodeText(findNodeById(view.root(), 'pc-ctrl-tooltip-value-b') as never),
      ).toEqual(['30.0u']);
      expect(collectNodeText(findNodeById(view.root(), 'pc-ctrl-center-total') as never)).toEqual([
        '100.0u',
      ]);

      view.focus('pc-ctrl-plotFrame');
      view.pressKey('ArrowRight');
      expect(controlledIdx).toBe(2);
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'pc-ctrl-tooltip-title') as never)).toEqual([
        'Tier C',
      ]);

      cancelNext = true;
      view.pressKey('Escape');
      expect(controlledIdx).toBe(2);
      expect(seenReasons).toEqual(['arrow-key', 'escape-key']);
    } finally {
      view.dispose();
    }

    const minimal = mountKit((ctx) =>
      renderPieChart(ctx, {
        id: 'pc-min',
        slices: [
          { id: 'a', label: 'One', value: 60 },
          { id: 'b', label: 'Two', value: 40 },
        ],
        showLegend: false,
        showTooltip: false,
        defaultActiveSliceIndex: 0,
      }),
    );
    try {
      const root = minimal.root();
      expect(findNodeById(root, 'pc-min-legend')).toBeNull();
      expect(findNodeById(root, 'pc-min-tooltip')).toBeNull();
      expect(findNodeById(root, 'pc-min-plotFrame')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(PIE_CHART_CATALOGUE_ENTRY.id).toBe('pie-chart');
    expect(PIE_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(PIE_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of PIE_CHART_CATALOGUE_ENTRY.scenes) {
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
