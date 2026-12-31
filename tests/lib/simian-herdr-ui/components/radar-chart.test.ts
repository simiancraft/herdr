import { describe, expect, test } from 'bun:test';
import type {
  RadarChartApi,
  RadarChartChangeReason,
  RadarChartController,
  RadarChartOptions,
  RadarChartPrimitiveInstance,
  RadarChartRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/radar-chart/radar-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createRadarChartController, radarChartPrimitive, renderRadarChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radar-chart/radar-chart.ts'
);
const { RADAR_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radar-chart/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/radar-chart', () => {
  test('renders polar web rings, spokes, dashed closed series polygons, perimeter axis labels, and vertex markers', () => {
    const primOpts: RadarChartOptions = {
      id: 'rc-prim',
      title: 'Capability Profile',
      axes: ['Range', 'Payload', 'Endurance', 'Telemetry', 'Resilience', 'Efficiency'],
      series: [
        { id: 'alpha', label: 'Alpha', values: [80, 72, 68, 86, 75, 70] },
        { id: 'beta', label: 'Beta', values: [92, 60, 88, 74, 82, 84] },
        { id: 'gamma', label: 'Gamma', values: [64, 82, 74, 68, 90, 66] },
      ],
      maxValue: 100,
      levels: 4,
    };
    const instance: RadarChartPrimitiveInstance = radarChartPrimitive.create(primOpts);
    const api: RadarChartApi = instance.api;
    expect(api.getAxisCount()).toBe(6);
    expect(api.getActiveAxisIndex()).toBeNull();

    const renderOpts: RadarChartRenderOptions = {
      ...primOpts,
      id: 'rc-web',
      subtitle: 'Six-axis comparison',
      unit: 'pts',
      defaultActiveAxisIndex: 1,
    };

    let accentColor: unknown;
    let ruleColor: unknown;
    const view = mountKit((ctx) => {
      accentColor = ctx.tokens?.colors.accent;
      ruleColor = ctx.tokens?.colors.rule;
      return renderRadarChart(ctx, renderOpts);
    });
    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(accentColor).toBeDefined();
      expect(ruleColor).toBeDefined();

      // 4 concentric polar web rings painted via vector surface.
      for (let lvl = 0; lvl < 4; lvl += 1) {
        const ring = findNodeById(root, `rc-web-ring-${lvl}`) as unknown as RecordedNode | null;
        expect(ring).not.toBeNull();
        expect(ring?.childNodes.length).toBe(1);
        expect(ring?.childNodes[0]?.kind).toBe('paint_path');
        expect(ring?.childNodes[0]?.paintColor).toBe(ruleColor);
      }

      // 6 radial spokes with active spoke 1 highlighted in accent color.
      const spoke0 = findNodeById(root, 'rc-web-spoke-0') as unknown as RecordedNode | null;
      const spoke1 = findNodeById(root, 'rc-web-spoke-1') as unknown as RecordedNode | null;
      expect(spoke0).not.toBeNull();
      expect(spoke1).not.toBeNull();
      expect(spoke1?.childNodes[0]?.paintColor).toBe(accentColor);
      expect(spoke0?.childNodes[0]?.paintColor).toBe(ruleColor);

      // Closed series polygons with translucent fill + monochrome-distinct stroke dash patterns.
      const polyAlpha = findNodeById(root, 'rc-web-series-alpha') as unknown as RecordedNode | null;
      const polyBeta = findNodeById(root, 'rc-web-series-beta') as unknown as RecordedNode | null;
      const polyGamma = findNodeById(root, 'rc-web-series-gamma') as unknown as RecordedNode | null;
      expect(polyAlpha).not.toBeNull();
      expect(polyBeta).not.toBeNull();
      expect(polyGamma).not.toBeNull();

      // Child 0 is fill path (closed), child 1 is stroke path (closed + dashed).
      expect(polyAlpha?.childNodes.length).toBe(2);
      expect(polyAlpha?.childNodes[0]?.kind).toBe('paint_path');
      expect(polyAlpha?.childNodes[1]?.kind).toBe('paint_path');
      expect(polyAlpha?.childNodes[1]?.paintPathArg?.dashed).toEqual([]);
      expect(polyBeta?.childNodes[1]?.paintPathArg?.dashed).toEqual([6, 3]);
      expect(polyGamma?.childNodes[1]?.paintPathArg?.dashed).toEqual([2, 2]);

      // Perimeter axis labels and vertex markers rendered as plain overlays (zero per-vertex skin parts).
      for (let a = 0; a < 6; a += 1) {
        const axisLabel = findNodeById(root, `rc-web-axis-${a}`);
        expect(axisLabel).not.toBeNull();
        expect(axisLabel !== null ? getPartMeta(axisLabel) : undefined).toBeUndefined();
      }
      const alphaMarker0 = findNodeById(root, 'rc-web-marker-alpha-0');
      expect(alphaMarker0).not.toBeNull();
      expect(alphaMarker0 !== null ? getPartMeta(alphaMarker0) : undefined).toBeUndefined();

      expect(findNodesBySlot(root, 'radar-chart-legendItem').length).toBe(3);

      const text = collectNodeText(root).join(' ');
      expect(text).toContain('Capability Profile');
      expect(text).toContain('Six-axis comparison');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('Payload');
      expect(text).toContain('72');
      expect(text).toContain('pts');

      const plotFrame = findNodeById(root, 'rc-web-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Capability Profile');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('6 axes');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('3 series');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Payload');
      }
    } finally {
      view.dispose();
    }
  });

  test('supports keyboard ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, End, and Escape spoke inspection and controller API', () => {
    const events: Array<{ index: number | null; reason: RadarChartChangeReason; source: string }> =
      [];
    const controller: RadarChartController = createRadarChartController();

    const view = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-keys',
        title: 'Subsystem Benchmark',
        unit: '%',
        axes: ['Compute', 'Storage', 'Network', 'Thermal', 'Power'],
        series: [
          { id: 'nom', label: 'Nominal', values: [84, 90, 78, 82, 88] },
          { id: 'peak', label: 'Peak', values: [96, 74, 92, 60, 70] },
        ],
        controller,
        onActiveAxisChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();
      view.focus('rc-keys-plotFrame');

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Compute',
      ]);
      expect(
        collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-value-nom') as never),
      ).toEqual(['84']);
      expect(
        collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-value-peak') as never),
      ).toEqual(['96']);

      view.pressKey('ArrowDown');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Storage',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Power',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Thermal',
      ]);

      view.pressKey('ArrowUp');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Network',
      ]);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Compute',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();

      expect(events.map((e) => [e.index, e.reason, e.source])).toEqual([
        [0, 'arrow-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [4, 'end-key', 'keyboard'],
        [3, 'arrow-key', 'keyboard'],
        [2, 'arrow-key', 'keyboard'],
        [0, 'home-key', 'keyboard'],
        [null, 'escape-key', 'keyboard'],
      ]);

      controller.call((api) => api.setActiveAxisIndex(2));
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Network',
      ]);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('resolves nearest spoke angle on pointer move and pointer down over plotFrame', () => {
    const size = 240;
    const cx = size / 2;
    const cy = size / 2;
    const axes = ['North', 'East', 'South', 'West'];

    const view = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-ptr',
        title: 'Compass Profile',
        size,
        axes,
        series: [{ id: 's1', label: 'Signal', values: [90, 60, 75, 45] }],
      }),
    );

    try {
      const plotFrame = findNodeById(
        view.root(),
        'rc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      expect(plotFrame).not.toBeNull();

      const moveHandler = plotFrame?.calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      expect(typeof moveHandler).toBe('function');

      const cxHost = makeFakeContext();
      // Point directly east of center (spoke 1: East).
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: cx + 60, y: cy },
            local_position: { x: cx + 60, y: cy },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cxHost,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ptr-tooltip-title') as never)).toEqual([
        'East',
      ]);

      // Point directly south of center via mouse down (spoke 2: South).
      const plotFrame2 = findNodeById(
        view.root(),
        'rc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      const downHandler = plotFrame2?.mouseDown.get('left');
      expect(typeof downHandler).toBe('function');
      downHandler?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: cx, y: cy + 60 },
          local_position: { x: cx, y: cy + 60 },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cxHost,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ptr-tooltip-title') as never)).toEqual([
        'South',
      ]);

      // Point west of center via mouse down (spoke 3: West).
      const plotFrame3 = findNodeById(
        view.root(),
        'rc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      plotFrame3?.mouseDown.get('left')?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: cx - 55, y: cy + 4 },
          local_position: { x: cx - 55, y: cy + 4 },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cxHost,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ptr-tooltip-title') as never)).toEqual([
        'West',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders polite empty fallback when fewer than 3 axes or zero series are provided', () => {
    const tooFewAxes = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-two-axes',
        title: 'Incomplete Metrics',
        axes: ['Compute', 'Storage'],
        series: [{ id: 's1', label: 'Node', values: [50, 70] }],
      }),
    );

    try {
      const root = tooFewAxes.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'rc-two-axes-empty')).not.toBeNull();
      expect(findNodeById(root, 'rc-two-axes-plotFrame')).toBeNull();
      expect(findNodeById(root, 'rc-two-axes-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('At least 3 axes and 1 series required');
    } finally {
      tooFewAxes.dispose();
    }

    const noSeries = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-no-series',
        emptyLabel: 'Awaiting radar profiles',
        axes: ['A', 'B', 'C', 'D'],
        series: [],
      }),
    );
    try {
      expect(findNodeById(noSeries.root(), 'rc-no-series-empty')).not.toBeNull();
      expect(collectNodeText(noSeries.root()).join(' ')).toContain('Awaiting radar profiles');
    } finally {
      noSeries.dispose();
    }
  });

  test('keeps realistic 8-axis x 3-series (24-vertex) radar chart with open tooltip within element and skin-part budgets', () => {
    const axes = [
      'Throughput',
      'Latency',
      'Reliability',
      'Capacity',
      'Efficiency',
      'Resilience',
      'Security',
      'Recovery',
    ];
    const series = [
      { id: 's1', label: 'Cluster alpha', values: [88, 76, 92, 84, 79, 86, 90, 82] },
      { id: 's2', label: 'Cluster beta', values: [74, 88, 80, 92, 85, 72, 84, 78] },
      { id: 's3', label: 'Cluster gamma', values: [68, 64, 86, 70, 92, 88, 76, 94] },
    ];

    const view = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-24',
        title: 'Eight-Axis Cluster Benchmark',
        subtitle: 'Three-cluster polar profile',
        unit: 'pts',
        maxValue: 100,
        axes,
        series,
        defaultActiveAxisIndex: 3,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);

      // Verify tooltip is open and compares all 3 series on active axis 3 (Capacity).
      expect(findNodeById(root, 'rc-24-tooltip')).not.toBeNull();
      expect(collectNodeText(findNodeById(root, 'rc-24-tooltip-title') as never)).toEqual([
        'Capacity',
      ]);
      expect(findNodeById(root, 'rc-24-tooltip-row-s3')).not.toBeNull();

      // Verify all 8 perimeter axis labels and all 24 vertex markers exist as plain overlays.
      const axisLabels = allNodes.filter((n) => n.idName?.startsWith('rc-24-axis-'));
      const markers = allNodes.filter((n) => n.idName?.startsWith('rc-24-marker-'));
      expect(axisLabels.length).toBe(8);
      expect(markers.length).toBe(24);

      // Hard QuickJS speed and DOM budgets (exact counts: elements=107, skinParts=32).
      expect(allNodes.length).toBeLessThanOrEqual(130);
      expect(skinParts.length).toBeLessThanOrEqual(36);
      expect(allNodes.length).toBe(107);
      expect(skinParts.length).toBe(32);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled activeAxisIndex, cancelable changes, formatValue, and visibility flags', () => {
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const seenReasons: RadarChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-ctrl',
        title: 'Controlled Polar Feed',
        axes: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        series: [{ id: 's1', label: 'Score', values: [25, 50, 75, 100] }],
        activeAxisIndex: controlledIdx,
        formatValue: (v) => `${v.toFixed(1)}x`,
        onActiveAxisChange: (next, details) => {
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
        collectNodeText(findNodeById(view.root(), 'rc-ctrl-tooltip-value-s1') as never),
      ).toEqual(['50.0x']);
      view.focus('rc-ctrl-plotFrame');
      view.pressKey('ArrowRight');
      expect(controlledIdx).toBe(2);
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ctrl-tooltip-title') as never)).toEqual([
        'Gamma',
      ]);

      cancelNext = true;
      view.pressKey('Escape');
      expect(controlledIdx).toBe(2);
      expect(seenReasons).toEqual(['arrow-key', 'escape-key']);
    } finally {
      view.dispose();
    }

    const minimal = mountKit((ctx) =>
      renderRadarChart(ctx, {
        id: 'rc-min',
        axes: ['A', 'B', 'C'],
        series: [{ id: 's1', label: 'Rate', values: [40, 60, 80] }],
        showLegend: false,
        showTooltip: false,
        defaultActiveAxisIndex: 1,
      }),
    );
    try {
      const root = minimal.root();
      expect(findNodeById(root, 'rc-min-legend')).toBeNull();
      expect(findNodeById(root, 'rc-min-tooltip')).toBeNull();
      expect(findNodeById(root, 'rc-min-spoke-1')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(RADAR_CHART_CATALOGUE_ENTRY.id).toBe('radar-chart');
    expect(RADAR_CHART_CATALOGUE_ENTRY.title).toBe('Radar Chart');
    expect(RADAR_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(RADAR_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of RADAR_CHART_CATALOGUE_ENTRY.scenes) {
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
