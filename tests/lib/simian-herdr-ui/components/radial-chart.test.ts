import { describe, expect, test } from 'bun:test';
import type {
  RadialChartApi,
  RadialChartChangeReason,
  RadialChartController,
  RadialChartOptions,
  RadialChartPrimitiveInstance,
  RadialChartRenderOptions,
  RadialChartSweep,
} from '../../../../src/lib/simian-herdr-ui/components/radial-chart/radial-chart.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { computeRadialChartGeometry } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/chart-geometry.ts'
);
const { createRadialChartController, radialChartPrimitive, renderRadialChart } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radial-chart/radial-chart.ts'
);
const { RADIAL_CHART_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radial-chart/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/radial-chart', () => {
  test('renders full 360-degree and 270-degree gauge track and fill polygons in one vector surface with center summary and legend rows', () => {
    const rings = [
      { id: 'compute', label: 'Compute', value: 80, max: 100 },
      { id: 'memory', label: 'Memory', value: 60, max: 100 },
      { id: 'storage', label: 'Storage', value: 40, max: 100 },
      { id: 'network', label: 'Network', value: 20, max: 100 },
    ];
    const primOpts: RadialChartOptions = {
      id: 'rc-prim',
      title: 'Subsystem Quotas',
      centerLabel: 'Cluster Mean',
      rings,
    };
    const instance: RadialChartPrimitiveInstance = radialChartPrimitive.create(primOpts);
    const api: RadialChartApi = instance.api;
    expect(api.getRingCount()).toBe(4);
    expect(api.getActiveRingIndex()).toBeNull();

    const fullSweep: RadialChartSweep = 'full';
    const renderOpts: RadialChartRenderOptions = {
      ...primOpts,
      id: 'rc-full',
      subtitle: 'Concentric rings',
      sweep: fullSweep,
      unit: 'GB',
    };

    const fullView = mountKit((ctx) => renderRadialChart(ctx, renderOpts));
    try {
      const root = fullView.root();
      expect(findDuplicateIds(root)).toEqual([]);

      // Single vector surface contains all 4 track + 4 fill polygons plus center overlay.
      const surface = findNodeById(root, 'rc-full-surface') as unknown as RecordedNode | null;
      expect(surface).not.toBeNull();
      expect(surface?.childNodes.length).toBe(9);

      const trackCompute = findNodeById(root, 'rc-full-track-compute') as unknown as RecordedNode;
      const fillCompute = findNodeById(root, 'rc-full-fill-compute') as unknown as RecordedNode;
      expect(trackCompute).not.toBeNull();
      expect(fillCompute).not.toBeNull();
      expect((trackCompute.childNodes[0]?.paintColor as { kind?: string })?.kind).toBe('solid');
      expect((fillCompute.childNodes[0]?.paintColor as { kind?: string })?.kind).toBe('solid');
      expect(fillCompute.childNodes.length).toBe(1);

      // Center readout shows overall mean percent (50%) and centerLabel when no ring is active.
      const centerVal = findNodeById(root, 'rc-full-center-value');
      const centerLbl = findNodeById(root, 'rc-full-center-label');
      expect(centerVal !== null ? collectNodeText(centerVal) : []).toEqual(['50%']);
      expect(centerLbl !== null ? collectNodeText(centerLbl) : []).toEqual(['Cluster Mean']);

      // Direct legend rows include marker glyphs, swatches, labels, and monospace value / max (percent%).
      expect(findNodesBySlot(root, 'radial-chart-legendItem').length).toBe(4);
      const text = collectNodeText(root).join(' ');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('◆');
      expect(text).toContain('80 / 100 GB (80%)');
      expect(text).toContain('20 / 100 GB (20%)');

      const plotFrame = findNodeById(root, 'rc-full-plotFrame');
      expect(plotFrame).not.toBeNull();
      if (plotFrame !== null) {
        expect(attrOfNode(plotFrame, 'data-sweep')).toBe('full');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('Subsystem Quotas');
        expect(attrOfNode(plotFrame, 'aria-label')).toContain('4 rings');
      }
    } finally {
      fullView.dispose();
    }

    // 270-degree open-bottom gauge mode with an active ring highlights that ring with stroke and dims others.
    const gaugeSweep: RadialChartSweep = 'gauge';
    const gaugeView = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-gauge',
        title: 'Thermal Dial',
        sweep: gaugeSweep,
        unit: 'C',
        rings: [
          { id: 'pkg', label: 'Package', value: 72, max: 100 },
          { id: 'vrm', label: 'VRM', value: 54, max: 100 },
        ],
        defaultActiveRingIndex: 0,
      }),
    );
    try {
      const root = gaugeView.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const plotFrame = findNodeById(root, 'rc-gauge-plotFrame');
      expect(plotFrame !== null ? attrOfNode(plotFrame, 'data-sweep') : null).toBe('gauge');
      expect(plotFrame !== null ? attrOfNode(plotFrame, 'aria-label') : '').toContain(
        'active ring Package',
      );

      // Active ring fill paints closed fill + foreground hairline stroke; inactive ring paints fill only.
      const activeFill = findNodeById(root, 'rc-gauge-fill-pkg') as unknown as RecordedNode;
      const mutedFill = findNodeById(root, 'rc-gauge-fill-vrm') as unknown as RecordedNode;
      expect(activeFill.childNodes.length).toBe(2);
      expect((activeFill.childNodes[0]?.paintColor as { kind?: string })?.kind).toBe('solid');
      expect(typeof activeFill.childNodes[1]?.paintColor).toBe('string');
      expect(mutedFill.childNodes.length).toBe(1);
      expect((mutedFill.childNodes[0]?.paintColor as { kind?: string })?.kind).toBe('solid');

      // Center summary switches to active ring readout.
      expect(collectNodeText(findNodeById(root, 'rc-gauge-center-value') as never)).toEqual([
        '72%',
      ]);
      expect(collectNodeText(findNodeById(root, 'rc-gauge-center-label') as never)).toEqual([
        'Package · 72 C',
      ]);

      // Confirm 270-degree gauge geometry leaves bottom 90 degrees open compared to 360-degree full sweep.
      const fullGeom = computeRadialChartGeometry(
        [{ id: 'pkg', label: 'Package', value: 100, max: 100 }],
        {
          cx: 94,
          cy: 94,
          outerRadius: 88,
          ringThickness: 12,
          ringGap: 5,
          startAngleRad: -Math.PI / 2,
          sweepAngleRad: Math.PI * 2,
        },
      );
      const gaugeGeom = computeRadialChartGeometry(
        [{ id: 'pkg', label: 'Package', value: 100, max: 100 }],
        {
          cx: 94,
          cy: 94,
          outerRadius: 88,
          ringThickness: 12,
          ringGap: 5,
          startAngleRad: -Math.PI * 1.25,
          sweepAngleRad: Math.PI * 1.5,
        },
      );
      const fullMaxY = Math.max(...(fullGeom[0]?.trackPolygon.map((pt) => pt[1]) ?? [0]));
      const gaugeMaxY = Math.max(...(gaugeGeom[0]?.trackPolygon.map((pt) => pt[1]) ?? [0]));
      expect(fullMaxY).toBeGreaterThan(gaugeMaxY + 20);
    } finally {
      gaugeView.dispose();
    }
  });

  test('supports keyboard ArrowDown, ArrowRight, ArrowUp, ArrowLeft, Home, End, and Escape plus legend click and controller API', () => {
    const events: Array<{ index: number | null; reason: RadialChartChangeReason; source: string }> =
      [];
    const controller: RadialChartController = createRadialChartController();

    const view = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-keys',
        title: 'Quota Rings',
        unit: '%',
        rings: [
          { id: 'r0', label: 'Outer Ring', value: 85, max: 100 },
          { id: 'r1', label: 'Middle Ring', value: 62, max: 100 },
          { id: 'r2', label: 'Inner Ring', value: 38, max: 100 },
        ],
        controller,
        onActiveRingChange: (index, details) => {
          events.push({ index, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();
      view.focus('rc-keys-plotFrame');

      view.pressKey('ArrowDown');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Outer Ring',
      ]);

      view.pressKey('ArrowRight');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Middle Ring',
      ]);

      view.pressKey('End');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Inner Ring',
      ]);

      view.pressKey('ArrowUp');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Middle Ring',
      ]);

      view.pressKey('ArrowLeft');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Outer Ring',
      ]);

      view.pressKey('Home');
      // Already at 0, so no new event should fire.
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Outer Ring',
      ]);

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();

      // Clicking a direct legend row inspects that ring and opens shared chart-tooltip.
      view.click('rc-keys-legendItem-r2');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Inner Ring',
      ]);
      expect(
        collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-value-r2') as never),
      ).toEqual(['38']);
      expect(
        collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-unit-r2') as never),
      ).toEqual(['%']);

      view.pressKey('Home');
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Outer Ring',
      ]);

      expect(events.map((e) => [e.index, e.reason, e.source])).toEqual([
        [0, 'arrow-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [2, 'end-key', 'keyboard'],
        [1, 'arrow-key', 'keyboard'],
        [0, 'arrow-key', 'keyboard'],
        [null, 'escape-key', 'keyboard'],
        [2, 'legend-click', 'pointer'],
        [0, 'home-key', 'keyboard'],
      ]);

      controller.call((api) => api.setActiveRingIndex(1));
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-keys-tooltip-title') as never)).toEqual([
        'Middle Ring',
      ]);

      controller.call((api) => api.reset());
      view.rerender();
      expect(findNodeById(view.root(), 'rc-keys-tooltip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('resolves active ring via radial-distance pointer hit-testing on move and press over plotFrame', () => {
    const size = 188;
    const ringThickness = 12;
    const ringGap = 5;
    const cx = size / 2;
    const cy = size / 2;
    const rings = [
      { id: 'outer', label: 'Outer Band', value: 84, max: 100 },
      { id: 'mid', label: 'Middle Band', value: 58, max: 100 },
      { id: 'inner', label: 'Inner Band', value: 32, max: 100 },
    ];
    const geom = computeRadialChartGeometry(rings, {
      cx,
      cy,
      outerRadius: size / 2 - 6,
      ringThickness,
      ringGap,
    });

    const view = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-ptr',
        title: 'Radial Hit Test',
        size,
        ringThickness,
        ringGap,
        rings,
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

      const cxFake = makeFakeContext();
      // Pointer directly in center hole does not match any ring.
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
      expect(findNodeById(view.root(), 'rc-ptr-tooltip')).toBeNull();

      // Move onto middle ring's midpoint radius along the +X axis.
      const midRing = geom[1];
      const midR = midRing !== undefined ? (midRing.innerRadius + midRing.outerRadius) / 2 : 65;
      if (typeof moveHandler === 'function') {
        moveHandler(
          {
            pressed_button: undefined,
            position: { x: cx + midR, y: cy },
            local_position: { x: cx + midR, y: cy },
            modifiers: { shift: false, control: false, alt: false, platform: false },
          },
          cxFake,
        );
      }
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ptr-tooltip-title') as never)).toEqual([
        'Middle Band',
      ]);

      // Press on inner ring's midpoint radius along a 45-degree diagonal.
      const plotFrame2 = findNodeById(
        view.root(),
        'rc-ptr-plotFrame',
      ) as unknown as RecordedNode | null;
      const downHandler = plotFrame2?.mouseDown.get('left');
      expect(typeof downHandler).toBe('function');

      const innerRing = geom[2];
      const innerR =
        innerRing !== undefined ? (innerRing.innerRadius + innerRing.outerRadius) / 2 : 48;
      const diag = innerR * Math.SQRT1_2;
      downHandler?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: cx + diag, y: cy - diag },
          local_position: { x: cx + diag, y: cy - diag },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        cxFake,
      );
      view.rerender();
      expect(collectNodeText(findNodeById(view.root(), 'rc-ptr-tooltip-title') as never)).toEqual([
        'Inner Band',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders polite empty state when rings array is empty or all values are non-finite', () => {
    const emptyView = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-empty',
        title: 'Offline Quotas',
        rings: [],
      }),
    );

    try {
      const root = emptyView.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodeById(root, 'rc-empty-empty')).not.toBeNull();
      expect(findNodeById(root, 'rc-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'rc-empty-legend')).toBeNull();
      expect(collectNodeText(root).join(' ')).toContain('No radial rings');
    } finally {
      emptyView.dispose();
    }

    const nanView = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-nan',
        emptyLabel: 'Awaiting ring telemetry',
        rings: [{ id: 'bad', label: 'Sensor', value: Number.NaN, max: 100 }],
      }),
    );
    try {
      expect(findNodeById(nanView.root(), 'rc-nan-empty')).not.toBeNull();
      expect(collectNodeText(nanView.root()).join(' ')).toContain('Awaiting ring telemetry');
    } finally {
      nanView.dispose();
    }
  });

  test('keeps realistic 6-ring concentric chart with open shared chart-tooltip strictly within element and skin-part budgets', () => {
    const sixRings = [
      { id: 'compute', label: 'Compute pool', value: 88, max: 100 },
      { id: 'memory', label: 'Memory pool', value: 76, max: 100 },
      { id: 'storage', label: 'Storage pool', value: 64, max: 100 },
      { id: 'cache', label: 'Cache tier', value: 52, max: 100 },
      { id: 'ingress', label: 'Ingress bus', value: 41, max: 100 },
      { id: 'egress', label: 'Egress bus', value: 29, max: 100 },
    ];

    const view = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-6ring',
        title: 'Six-Ring Cluster Envelope',
        subtitle: 'Concentric utilization across six pools',
        centerLabel: 'Cluster Avg',
        unit: '%',
        size: 224,
        ringThickness: 10,
        ringGap: 4,
        rings: sixRings,
        defaultActiveRingIndex: 2,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);

      expect(findNodeById(root, 'rc-6ring-tooltip')).not.toBeNull();
      expect(findNodeById(root, 'rc-6ring-tooltip-row-storage')).not.toBeNull();
      expect(findNodesBySlot(root, 'radial-chart-legendItem').length).toBe(6);

      // Hard QuickJS speed and DOM budgets.
      expect(allNodes.length).toBeLessThanOrEqual(120);
      expect(skinParts.length).toBeLessThanOrEqual(36);
      expect(allNodes.length).toBe(81);
      expect(skinParts.length).toBe(22);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled activeRingIndex, cancelable changes, formatValue, and visibility flags', () => {
    let controlledIdx: number | null = 1;
    let cancelNext = false;
    const seenReasons: RadialChartChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderRadialChart(ctx, {
        id: 'rc-ctrl',
        title: 'Controlled Rings',
        rings: [
          { id: 'r0', label: 'Alpha', value: 25, max: 100 },
          { id: 'r1', label: 'Beta', value: 50, max: 100 },
          { id: 'r2', label: 'Gamma', value: 75, max: 100 },
        ],
        activeRingIndex: controlledIdx,
        formatValue: (v) => `${v.toFixed(1)}u`,
        onActiveRingChange: (next, details) => {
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
        collectNodeText(findNodeById(view.root(), 'rc-ctrl-tooltip-value-r1') as never),
      ).toEqual(['50.0u']);

      view.focus('rc-ctrl-plotFrame');
      view.pressKey('ArrowDown');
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
      renderRadialChart(ctx, {
        id: 'rc-min',
        rings: [{ id: 'r0', label: 'Solo', value: 65, max: 100 }],
        showLegend: false,
        showTooltip: false,
        defaultActiveRingIndex: 0,
      }),
    );
    try {
      const root = minimal.root();
      expect(findNodeById(root, 'rc-min-legend')).toBeNull();
      expect(findNodeById(root, 'rc-min-tooltip')).toBeNull();
      expect(findNodeById(root, 'rc-min-fill-r0')).not.toBeNull();
    } finally {
      minimal.dispose();
    }
  });

  test('renders every catalogue scene in regular and compact density with zero duplicate IDs', () => {
    expect(RADIAL_CHART_CATALOGUE_ENTRY.id).toBe('radial-chart');
    expect(RADIAL_CHART_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(RADIAL_CHART_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of RADIAL_CHART_CATALOGUE_ENTRY.scenes) {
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
