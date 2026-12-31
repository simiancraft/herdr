import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { METER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/meter/scene.ts'
);
const { meterPrimitive, renderMeter } = await import(
  '../../../../src/lib/simian-herdr-ui/components/meter/meter.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/meter', () => {
  test('clamps out-of-range values and exposes accurate ARIA meter attributes', () => {
    const lowView = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-low',
        label: 'Load',
        value: -25,
        min: 0,
        max: 100,
        unit: '%',
      }),
    );
    try {
      const meters = findNodesByRole(lowView.root(), ['meter']);
      expect(meters.length).toBe(1);
      const track = meters[0];
      expect(track).toBeDefined();
      if (track !== undefined) {
        expect(gpuiRoleOfNode(track)).toBe('meter');
        expect(attrOfNode(track, 'aria-valuenow')).toBe('0');
        expect(attrOfNode(track, 'aria-valuemin')).toBe('0');
        expect(attrOfNode(track, 'aria-valuemax')).toBe('100');
        expect(attrOfNode(track, 'aria-valuetext')).toBe('0%');
      }
      expect(collectNodeText(lowView.root())).toContain('0%');
    } finally {
      lowView.dispose();
    }

    const highView = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-high',
        label: 'Capacity',
        value: 140,
        min: 0,
        max: 100,
        unit: '%',
      }),
    );
    try {
      const track = findNodesByRole(highView.root(), ['meter'])[0];
      expect(track).toBeDefined();
      if (track !== undefined) {
        expect(attrOfNode(track, 'aria-valuenow')).toBe('100');
        expect(attrOfNode(track, 'aria-valuetext')).toBe('100%');
      }
      const fill = findNodesBySlot(highView.root(), 'meter-fill')[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(readLastCallArg(fill, 'w')).toBe('100%');
      }
      expect(meterPrimitive.definitionName).toBe('meter');
    } finally {
      highView.dispose();
    }
  });

  test('distinguishes known 0% from missing ("Not reported") state', () => {
    const zeroView = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-zero',
        label: 'Reserve',
        value: 0,
        unit: '%',
      }),
    );
    try {
      expect(findNodesByRole(zeroView.root(), ['meter']).length).toBe(1);
      expect(findNodesBySlot(zeroView.root(), 'meter-track').length).toBe(1);
      expect(findNodesBySlot(zeroView.root(), 'meter-missing').length).toBe(0);
      expect(collectNodeText(zeroView.root())).toContain('0%');
      const fill = findNodesBySlot(zeroView.root(), 'meter-fill')[0];
      expect(fill !== undefined ? readLastCallArg(fill, 'w') : undefined).toBe('0%');
    } finally {
      zeroView.dispose();
    }

    const missingView = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-missing',
        label: 'Sensor',
        value: null,
      }),
    );
    try {
      expect(findNodesByRole(missingView.root(), ['meter']).length).toBe(0);
      expect(findNodesBySlot(missingView.root(), 'meter-track').length).toBe(0);
      const missingRule = findNodesBySlot(missingView.root(), 'meter-missing');
      expect(missingRule.length).toBe(1);
      expect(collectNodeText(missingView.root())).toContain('Not reported');
      expect(attrOfNode(missingView.root(), 'data-missing')).toBe('');
    } finally {
      missingView.dispose();
    }
  });

  test('renders 63% continuous fill width verbatim without inventing an ordinal rating', () => {
    const view = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-63',
        label: 'Context Left',
        value: 63,
        unit: '%',
        series: 1,
      }),
    );
    try {
      const track = findNodesByRole(view.root(), ['meter'])[0];
      expect(track).toBeDefined();
      if (track !== undefined) {
        expect(attrOfNode(track, 'aria-valuenow')).toBe('63');
        expect(attrOfNode(track, 'aria-valuetext')).toBe('63%');
        expect(attrOfNode(track, 'data-percent')).toBe('63%');
      }
      const fill = findNodesBySlot(view.root(), 'meter-fill')[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(readLastCallArg(fill, 'w')).toBe('63%');
        expect(attrOfNode(fill, 'data-percent')).toBe('63%');
      }
      expect(collectNodeText(view.root())).toContain('63%');
    } finally {
      view.dispose();
    }
  });

  test('renders five-segment ordinal scale with visible empty segments and unique keys', () => {
    const view = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-segmented',
        label: 'Signal',
        scale: 'segmented',
        segmentCount: 5,
        min: 0,
        max: 5,
        value: 3,
        valueLabel: 'Medium',
        series: 4,
      }),
    );
    try {
      expect(findDuplicateIds(view.root())).toEqual([]);
      expect(findNodesBySlot(view.root(), 'meter-fill').length).toBe(0);
      const segments = findNodesBySlot(view.root(), 'meter-segment');
      expect(segments.length).toBe(5);
      expect(segments.map((seg) => attrOfNode(seg, 'data-state'))).toEqual([
        'filled',
        'filled',
        'filled',
        'empty',
        'empty',
      ]);
      const track = findNodesByRole(view.root(), ['meter'])[0];
      expect(track !== undefined ? attrOfNode(track, 'aria-valuenow') : undefined).toBe('3');
      expect(track !== undefined ? attrOfNode(track, 'aria-valuetext') : undefined).toBe('Medium');
      expect(collectNodeText(view.root())).toContain('Medium');
    } finally {
      view.dispose();
    }
  });

  test('mounts threshold marker only when threshold is provided', () => {
    const withoutThreshold = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-no-thresh',
        label: 'Memory',
        value: 50,
        unit: '%',
      }),
    );
    try {
      expect(findNodesBySlot(withoutThreshold.root(), 'meter-threshold').length).toBe(0);
    } finally {
      withoutThreshold.dispose();
    }

    const withThreshold = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-with-thresh',
        label: 'Memory',
        value: 50,
        unit: '%',
        threshold: 80,
      }),
    );
    try {
      const markers = findNodesBySlot(withThreshold.root(), 'meter-threshold');
      expect(markers.length).toBe(1);
      const marker = markers[0];
      expect(marker).toBeDefined();
      if (marker !== undefined) {
        expect(attrOfNode(marker, 'data-threshold')).toBe('80');
        expect(readLastCallArg(marker, 'left')).toBe('80%');
      }
    } finally {
      withThreshold.dispose();
    }
  });

  test('a reference adds a mark, words in the tooltip, and words for assistive technology', () => {
    const show = (extra: Partial<Parameters<typeof renderMeter>[1]>) => {
      const view = mountKit((ctx) =>
        renderMeter(ctx, {
          id: 'meter-reference',
          label: 'Night',
          value: 3,
          min: 0,
          max: 8,
          tooltip: 'Finished at night',
          ...extra,
        }),
      );
      const root = view.root();
      view.dispose();
      const [mark] = findNodesBySlot(root, 'meter-reference');
      const [meter] = findNodesByRole(root, ['meter']);
      return {
        left: mark === undefined ? null : readLastCallArg(mark, 'left'),
        tooltip: root.tooltipText,
        spoken: meter === undefined ? undefined : attrOfNode(meter, 'aria-valuetext'),
        nodes: findAllNodes(root).length,
      };
    };
    const without = show({});
    expect(without).toEqual({
      left: null,
      tooltip: 'Finished at night',
      spoken: '3',
      nodes: without.nodes,
    });
    expect(show({ reference: { value: 2, label: 'Usually' } })).toEqual({
      left: '25%',
      tooltip: 'Finished at night · Usually 2',
      spoken: '3, Usually 2',
      nodes: without.nodes + 1,
    });
    // Outside the scale the mark has no honest place, but the words still tell the value.
    expect(show({ reference: { value: 9, label: 'Usually' } })).toEqual({
      left: null,
      tooltip: 'Finished at night · Usually 9',
      spoken: '3, Usually 9',
      nodes: without.nodes,
    });
    expect(show({ reference: { value: Number.NaN, label: 'Usually' } })).toEqual(without);
    expect(show({ value: null, reference: { value: 2, label: 'Usually' } }).left).toBeNull();
  });

  test('renders stale, urgency, pending, compact glyph ariaLabel, and standalone variants', () => {
    const view = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-status',
        variant: 'compact',
        glyphText: '◆',
        ariaLabel: 'Thermal headroom',
        value: 88,
        unit: '%',
        urgencyMark: '!',
        staleLabel: 'Last known',
        pending: true,
        tone: 'danger',
      }),
    );
    try {
      const glyph = findNodesBySlot(view.root(), 'meter-glyph')[0];
      expect(glyph !== undefined ? attrOfNode(glyph, 'aria-label') : undefined).toBe(
        'Thermal headroom',
      );
      const status = findNodesBySlot(view.root(), 'meter-status')[0];
      expect(status).toBeDefined();
      if (status !== undefined) {
        expect(attrOfNode(status, 'data-urgent')).toBe('');
        expect(attrOfNode(status, 'data-stale')).toBe('');
        expect(collectNodeText(status).join(' ')).toBe('! Last known');
      }
      expect(findNodesBySlot(view.root(), 'meter-spinner').length).toBe(1);
      const track = findNodesByRole(view.root(), ['meter'])[0];
      expect(track !== undefined ? attrOfNode(track, 'aria-valuetext') : undefined).toBe(
        '88%, Last known',
      );
    } finally {
      view.dispose();
    }

    const standalone = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-standalone',
        variant: 'standalone',
        label: 'Disk Quota',
        value: 45,
        unit: '%',
        minLabel: '0%',
        maxLabel: '100%',
      }),
    );
    try {
      const track = findNodesBySlot(standalone.root(), 'meter-track')[0];
      expect(track).toBeDefined();
      expect(collectNodeText(standalone.root())).toContain('Disk Quota');
      expect(collectNodeText(standalone.root())).toContain('45%');
      expect(collectNodeText(standalone.root())).toContain('0%');
      expect(collectNodeText(standalone.root())).toContain('100%');
    } finally {
      standalone.dispose();
    }
  });

  test('verifies neutral skin geometry for compact, inspector, standalone, fractional segments, and API', () => {
    const compact = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-compact-geo',
        variant: 'compact',
        glyphText: '◆',
        ariaLabel: 'CPU',
        value: 50,
        unit: '%',
      }),
    );
    try {
      expect(readLastCallArg(compact.root(), 'min_h')).toBe(20);
      const track = findNodesBySlot(compact.root(), 'meter-track')[0];
      expect(track !== undefined ? readLastCallArg(track, 'w') : undefined).toBe(72);
      expect(track !== undefined ? readLastCallArg(track, 'h') : undefined).toBe(4);
    } finally {
      compact.dispose();
    }

    const inspector = mountKit((ctx) =>
      renderMeter(ctx, {
        id: 'meter-inspector-geo',
        variant: 'inspector',
        label: 'Memory',
        value: 63,
        unit: '%',
        scale: 'segmented',
        segmentCount: 5,
        disabled: true,
      }),
    );
    try {
      expect(readLastCallArg(inspector.root(), 'min_h')).toBe(24);
      const track = findNodesBySlot(inspector.root(), 'meter-track')[0];
      expect(track !== undefined ? readLastCallArg(track, 'w') : undefined).toBe(96);
      expect(track !== undefined ? readLastCallArg(track, 'h') : undefined).toBe(6);
      const segments = findNodesBySlot(inspector.root(), 'meter-segment');
      expect(segments.map((seg) => attrOfNode(seg, 'data-state'))).toEqual([
        'filled',
        'filled',
        'filled',
        'partial',
        'empty',
      ]);
      expect(collectNodeText(inspector.root())).toContain('63%');
    } finally {
      inspector.dispose();
    }

    const inst = meterPrimitive.create({ id: 'meter-api', value: Number.NaN, min: 0, max: 100 });
    expect(inst.api.isMissing()).toBe(true);
    expect(inst.api.getValue()).toBeNull();
    inst.api.setValue(63);
    expect(inst.api.isMissing()).toBe(false);
    expect(inst.api.getValue()).toBe(63);
    expect(inst.api.getRatio()).toBeCloseTo(0.63, 5);
    inst.destroy();
  });

  test('renders every scene in METER_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    expect(METER_CATALOGUE_ENTRY.category).toBe('basics');
    for (const scene of METER_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
