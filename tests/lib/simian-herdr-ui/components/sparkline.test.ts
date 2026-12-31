import { describe, expect, test } from 'bun:test';
import type {
  SparklineApi,
  SparklineController,
  SparklineOptions,
  SparklinePrimitiveInstance,
  SparklineRenderOptions,
  SparklineSummary,
  SparklineTrend,
  SparklineTrendGlyph,
} from '../../../../src/lib/simian-herdr-ui/components/sparkline/sparkline.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createSparklineController, renderSparkline, sparklinePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/sparkline/sparkline.ts'
);
const { SPARKLINE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/sparkline/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const SAMPLES_12: readonly number[] = [18, 22, 19, 27, 31, 28, 35, 33, 41, 39, 44, 48];
const SAMPLES_120: readonly number[] = Array.from({ length: 120 }, (_unused, index) => {
  const wave = Math.sin(index / 7) * 14 + Math.cos(index / 19) * 6;
  return Math.round((40 + index * 0.25 + wave) * 10) / 10;
});

describe('components/sparkline', () => {
  test('renders vector surface, area fill, polyline stroke, extremes, and accessible aria-label summary', () => {
    const primOpts: SparklineOptions = {
      id: 'sp-prim',
      label: 'CPU load',
      values: [42, 38, 65, 58, 72],
      unit: '%',
      seriesIndex: 0,
      showArea: true,
      showExtremes: true,
    };
    const instance: SparklinePrimitiveInstance = sparklinePrimitive.create(primOpts);
    const summary: SparklineSummary = instance.api.getSummary();
    expect(summary).toEqual({
      count: 5,
      first: 42,
      last: 72,
      min: 38,
      max: 72,
      trend: 'up',
      trendGlyph: '▲',
    });

    const renderOpts: SparklineRenderOptions = {
      id: 'sp-basic',
      label: 'CPU load',
      values: [42, 38, 65, 58, 72],
      unit: '%',
      seriesIndex: 0,
      showArea: true,
      showExtremes: true,
    };
    const driver = mountKit((ctx) => renderSparkline(ctx, renderOpts));

    try {
      const root = driver.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(roleOfNode(root)).toBe('img');
      expect(attrOfNode(root, 'aria-label')).toBe(
        'CPU load: latest 72%, min 38%, max 72%, trend up',
      );

      const surface = findNodeById(root, 'sp-basic-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(readLastCallArg(surface, 'w')).toBe(128);
        expect(readLastCallArg(surface, 'h')).toBe(30);
      }

      expect(findNodeById(root, 'sp-basic-area')).not.toBeNull();
      expect(findNodeById(root, 'sp-basic-line')).not.toBeNull();
      expect(findNodeById(root, 'sp-basic-extreme-min')).not.toBeNull();
      expect(findNodeById(root, 'sp-basic-extreme-max')).not.toBeNull();
      expect(findNodeById(root, 'sp-basic-extreme-end')).not.toBeNull();

      const text = collectNodeText(root).join(' ');
      expect(text).toContain('CPU load');
      expect(text).toContain('▲');
      expect(text).toContain('72');
      expect(text).toContain('%');
    } finally {
      driver.dispose();
    }
  });

  test('renders rising, falling, and flat trend glyphs alongside custom formatValue and showValue toggle', () => {
    const cases: ReadonlyArray<{
      readonly id: string;
      readonly values: readonly number[];
      readonly expectedTrend: SparklineTrend;
      readonly expectedGlyph: SparklineTrendGlyph;
      readonly expectedLatest: string;
    }> = [
      {
        id: 'sp-up',
        values: [10, 14, 18],
        expectedTrend: 'up',
        expectedGlyph: '▲',
        expectedLatest: '18.0',
      },
      {
        id: 'sp-down',
        values: [40, 32, 24],
        expectedTrend: 'down',
        expectedGlyph: '▼',
        expectedLatest: '24.0',
      },
      {
        id: 'sp-flat',
        values: [50, 50, 50],
        expectedTrend: 'flat',
        expectedGlyph: '•',
        expectedLatest: '50.0',
      },
      {
        id: 'sp-zero',
        values: [0, 0, 0],
        expectedTrend: 'flat',
        expectedGlyph: '•',
        expectedLatest: '0.0',
      },
      {
        id: 'sp-single',
        values: [12],
        expectedTrend: 'flat',
        expectedGlyph: '•',
        expectedLatest: '12.0',
      },
    ];

    for (const item of cases) {
      const driver = mountKit((ctx) =>
        renderSparkline(ctx, {
          id: item.id,
          label: `Metric ${item.id}`,
          values: item.values,
          unit: 'ms',
          formatValue: (v) => v.toFixed(1),
        }),
      );
      try {
        const root = driver.root();
        expect(findDuplicateIds(root)).toEqual([]);
        expect(attrOfNode(root, 'data-trend')).toBe(item.expectedTrend);
        const glyphNode = findNodeById(root, `${item.id}-trendGlyph`);
        expect(glyphNode).not.toBeNull();
        expect(glyphNode !== null ? collectNodeText(glyphNode).join('') : '').toBe(
          item.expectedGlyph,
        );
        const valueNode = findNodeById(root, `${item.id}-value`);
        expect(valueNode !== null ? collectNodeText(valueNode).join('') : '').toBe(
          item.expectedLatest,
        );
        expect(attrOfNode(root, 'aria-label')).toContain(`trend ${item.expectedTrend}`);
      } finally {
        driver.dispose();
      }
    }

    const hiddenReadout = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-no-readout',
        label: 'Silent trend',
        values: [10, 20, 30],
        showValue: false,
        density: 'compact',
      }),
    );
    try {
      const root = hiddenReadout.root();
      expect(findNodeById(root, 'sp-no-readout-readoutGroup')).toBeNull();
      expect(findNodeById(root, 'sp-no-readout-trendGlyph')).toBeNull();
      expect(findNodeById(root, 'sp-no-readout-value')).toBeNull();
      const surface = findNodeById(root, 'sp-no-readout-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(readLastCallArg(surface, 'w')).toBe(104);
        expect(readLastCallArg(surface, 'h')).toBe(24);
      }
    } finally {
      hiddenReadout.dispose();
    }
  });

  test('renders empty fallback state for empty or non-finite sample streams', () => {
    const emptyDriver = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-empty',
        label: 'Standby probe',
        values: [],
      }),
    );
    try {
      const root = emptyDriver.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(roleOfNode(root)).toBe('img');
      expect(attrOfNode(root, 'aria-label')).toBe('Standby probe: No samples');
      expect(attrOfNode(root, 'data-empty')).toBe('true');
      expect(findNodeById(root, 'sp-empty-plotFrame')).toBeNull();
      expect(findNodeById(root, 'sp-empty-readoutGroup')).toBeNull();
      const emptySlot = findNodeById(root, 'sp-empty-empty');
      expect(emptySlot).not.toBeNull();
      expect(emptySlot !== null ? collectNodeText(emptySlot).join('') : '').toBe('No samples');
    } finally {
      emptyDriver.dispose();
    }

    const customEmpty = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-nan',
        label: 'Offline channel',
        values: [Number.NaN, Number.POSITIVE_INFINITY],
        emptyLabel: 'Awaiting telemetry',
      }),
    );
    try {
      const root = customEmpty.root();
      expect(attrOfNode(root, 'aria-label')).toBe('Offline channel: Awaiting telemetry');
      expect(collectNodeText(root).join(' ')).toContain('Awaiting telemetry');
    } finally {
      customEmpty.dispose();
    }
  });

  test('supports imperative controller updates and controlled prop synchronization', () => {
    const controller: SparklineController = createSparklineController();
    let propValues: readonly number[] = [10, 15, 20];

    const driver = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-ctrl',
        label: 'Dispatch rate',
        values: propValues,
        unit: 'req/s',
        controller,
      }),
    );

    try {
      const api: SparklineApi | null = controller.current();
      expect(api).not.toBeNull();
      expect(controller.call((a) => a.getTrend())).toBe('up');
      expect(controller.call((a) => a.getTrendGlyph())).toBe('▲');
      expect(controller.call((a) => a.isEmpty())).toBe(false);
      expect(controller.call((a) => a.getValues())).toEqual([10, 15, 20]);

      controller.call((a) => a.setValues([40, 35, 25]));
      driver.rerender();
      expect(controller.call((a) => a.getTrend())).toBe('down');
      expect(controller.call((a) => a.getTrendGlyph())).toBe('▼');
      expect(attrOfNode(driver.root(), 'aria-label')).toBe(
        'Dispatch rate: latest 25 req/s, min 25 req/s, max 40 req/s, trend down',
      );

      propValues = [30, 30, 30];
      driver.rerender();
      expect(controller.call((a) => a.getTrend())).toBe('flat');
      expect(controller.call((a) => a.getTrendGlyph())).toBe('•');
      expect(attrOfNode(driver.root(), 'aria-label')).toBe(
        'Dispatch rate: latest 30 req/s, min 30 req/s, max 30 req/s, trend flat',
      );

      propValues = [];
      driver.rerender();
      expect(controller.call((a) => a.isEmpty())).toBe(true);
      expect(findNodeById(driver.root(), 'sp-ctrl-empty')).not.toBeNull();
    } finally {
      driver.dispose();
    }
  });

  test('renders all catalogue scenes cleanly in regular and compact density with zero duplicate IDs', () => {
    expect(SPARKLINE_CATALOGUE_ENTRY.id).toBe('sparkline');
    expect(SPARKLINE_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(SPARKLINE_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of SPARKLINE_CATALOGUE_ENTRY.scenes) {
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

  test('keeps element count and skin parts strictly O(1) for a realistic 120-sample dataset', () => {
    const view12 = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-12',
        label: 'Telemetry 12',
        values: SAMPLES_12,
        unit: 'ms',
        seriesIndex: 0,
        showArea: true,
        showExtremes: true,
      }),
    );
    const view120 = mountKit((ctx) =>
      renderSparkline(ctx, {
        id: 'sp-120',
        label: 'Telemetry 120',
        values: SAMPLES_120,
        unit: 'ms',
        seriesIndex: 0,
        showArea: true,
        showExtremes: true,
      }),
    );

    try {
      const nodes12 = findAllNodes(view12.root());
      const parts12 = nodes12.filter((node) => getPartMeta(node) !== undefined);

      const root120 = view120.root();
      expect(findDuplicateIds(root120)).toEqual([]);
      const nodes120 = findAllNodes(root120);
      const parts120 = nodes120.filter((node) => getPartMeta(node) !== undefined);

      expect(nodes120.length).toBe(15);
      expect(parts120.length).toBe(7);
      expect(nodes120.length).toBeLessThanOrEqual(30);
      expect(parts120.length).toBeLessThanOrEqual(10);
      expect(nodes120.length).toBe(nodes12.length);
      expect(parts120.length).toBe(parts12.length);
    } finally {
      view12.dispose();
      view120.dispose();
    }
  });
});
