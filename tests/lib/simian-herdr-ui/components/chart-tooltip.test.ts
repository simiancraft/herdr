import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { chartTooltipPrimitive, renderChartTooltip } = await import(
  '../../../../src/lib/simian-herdr-ui/components/chart-tooltip/chart-tooltip.ts'
);

import type {
  ChartTooltipOptions,
  ChartTooltipPrimitiveInstance,
  ChartTooltipSeriesRow,
} from '../../../../src/lib/simian-herdr-ui/components/chart-tooltip/chart-tooltip.ts';

const { CHART_TOOLTIP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/chart-tooltip/scene.ts'
);
const { collectNodeText, findDuplicateIds, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/chart-tooltip', () => {
  test('renders datum heading, grayscale-distinct series markers, swatches, and aligned values', () => {
    const sampleRows: readonly ChartTooltipSeriesRow[] = [
      { id: 's1', label: 'Core', value: 90, unit: 'MW', seriesIndex: 0, highlighted: true },
      { id: 's2', label: 'Zero load', value: 0, unit: 'MW', seriesIndex: 1 },
      { id: 's3', label: 'Offline probe', value: null, unit: 'MW', seriesIndex: 2 },
    ];
    const primOpts: ChartTooltipOptions = {
      id: 'ct-prim',
      title: 'Window 02',
      rows: sampleRows,
    };
    const instance: ChartTooltipPrimitiveInstance = chartTooltipPrimitive.create(primOpts);
    expect(instance.api.getRowCount()).toBe(3);

    const driver = mountKit((ctx) =>
      renderChartTooltip(ctx, {
        id: 'ct-basic',
        title: 'Window 02 · 08:00 UTC',
        subtitle: 'Total: 140 MW',
        rows: sampleRows,
        footer: '12 sensors online',
      }),
    );

    try {
      const root = driver.root();
      expect(findDuplicateIds(root)).toEqual([]);
      const text = collectNodeText(root).join(' ');
      expect(text).toContain('Window 02 · 08:00 UTC');
      expect(text).toContain('Total: 140 MW');
      expect(text).toContain('●');
      expect(text).toContain('■');
      expect(text).toContain('▲');
      expect(text).toContain('90');
      expect(text).toContain('0');
      expect(text).toContain('-');
      expect(text).toContain('12 sensors online');

      expect(findNodeById(root, 'ct-basic-unit-s1')).not.toBeNull();
      expect(findNodeById(root, 'ct-basic-unit-s2')).not.toBeNull();
      expect(findNodeById(root, 'ct-basic-unit-s3')).toBeNull();
    } finally {
      driver.dispose();
    }
  });

  test('a row may bring its own color, mark, and rank, and may be pressable', () => {
    const pressed: string[] = [];
    const mark = {
      id: 'own-mark',
      points: [
        [0, 0],
        [6, 6],
      ],
      strokeColor: '#00ff00',
      strokeWidth: 1,
    } as const;
    const driver = mountKit((ctx) =>
      renderChartTooltip(ctx, {
        id: 'ct-own',
        title: 'Day 3',
        note: 'Liters',
        width: 180,
        dense: true,
        onRowPress: (id) => pressed.push(id),
        rows: [
          { id: 'a', label: 'North', value: 4, color: '#00ff00', mark: [mark], rank: 1 },
          { id: 'b', label: 'South', value: 2 },
        ],
      }),
    );
    try {
      const root = driver.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(collectNodeText(root)).toEqual([
        'Day 3',
        'Liters',
        '1',
        'North',
        '4',
        '■',
        'South',
        '2',
      ]);
      expect(findNodeById(root, 'ct-own-mark-a')).not.toBeNull();
      expect(findNodeById(root, 'ct-own-swatch-a')).toBeNull();
      const value = findNodeById(root, 'ct-own-value-a');
      expect(value === null ? null : readLastCallArg(value, 'text_color')).toBe('#00ff00');
      expect(readLastCallArg(root, 'w')).toBe(180);
      driver.click('ct-own-row-b');
      expect(pressed).toEqual(['b']);
    } finally {
      driver.dispose();
    }
  });

  test('omits card contents when open is false and renders all catalogue scenes cleanly', () => {
    const closed = mountKit((ctx) =>
      renderChartTooltip(ctx, {
        id: 'ct-closed',
        title: 'Hidden',
        open: false,
        rows: [{ id: 's1', label: 'Core', value: 10 }],
      }),
    );
    try {
      expect(findNodeById(closed.root(), 'ct-closed-closed')).not.toBeNull();
      expect(findNodeById(closed.root(), 'ct-closed-title')).toBeNull();
    } finally {
      closed.dispose();
    }

    for (const scene of CHART_TOOLTIP_CATALOGUE_ENTRY.scenes) {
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
