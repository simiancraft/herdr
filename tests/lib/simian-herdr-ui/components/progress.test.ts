import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { PROGRESS_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/progress/scene.ts'
);
const { progressPrimitive, renderProgress } = await import(
  '../../../../src/lib/simian-herdr-ui/components/progress/progress.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/progress', () => {
  test('renders 0% determinate progress with zero fill element (no false 1px fill)', () => {
    const view = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-zero',
        label: 'Upload',
        value: 0,
      }),
    );

    try {
      const root = view.root();
      expect(roleOfNode(root)).toBe('progressbar');
      expect(gpuiRoleOfNode(root)).toBe('progress_indicator');
      expect(attrOfNode(root, 'aria-valuemin')).toBe('0');
      expect(attrOfNode(root, 'aria-valuemax')).toBe('100');
      expect(attrOfNode(root, 'aria-valuenow')).toBe('0');
      expect(attrOfNode(root, 'aria-valuetext')).toBe('0%');
      expect(findNodesBySlot(root, 'progress-track').length).toBe(1);
      expect(findNodesBySlot(root, 'progress-fill').length).toBe(0);
      expect(collectNodeText(root)).toContain('0%');
    } finally {
      view.dispose();
    }
  });

  test('clamps out-of-range determinate values, computes custom min/max fraction, and renders full 100%', () => {
    const low = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-low',
        ariaLabel: 'Clamped low',
        value: -25,
        min: 0,
        max: 100,
      }),
    );
    try {
      expect(attrOfNode(low.root(), 'aria-valuenow')).toBe('0');
      expect(attrOfNode(low.root(), 'aria-valuetext')).toBe('0%');
      expect(attrOfNode(low.root(), 'aria-label')).toBe('Clamped low');
      expect(findNodesBySlot(low.root(), 'progress-fill').length).toBe(0);
    } finally {
      low.dispose();
    }

    const mid = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-mid',
        label: 'Transfer',
        min: 20,
        max: 60,
        value: 40,
      }),
    );
    try {
      expect(attrOfNode(mid.root(), 'aria-valuemin')).toBe('20');
      expect(attrOfNode(mid.root(), 'aria-valuemax')).toBe('60');
      expect(attrOfNode(mid.root(), 'aria-valuenow')).toBe('40');
      expect(attrOfNode(mid.root(), 'aria-valuetext')).toBe('50%');
      const fills = findNodesBySlot(mid.root(), 'progress-fill');
      expect(fills.length).toBe(1);
      const fill = fills[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(readLastCallArg(fill, 'flex_grow')).toBe(0.5);
      }
    } finally {
      mid.dispose();
    }

    const full = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-full',
        label: 'Completed',
        value: 140,
        min: 0,
        max: 100,
      }),
    );
    try {
      expect(attrOfNode(full.root(), 'aria-valuenow')).toBe('100');
      expect(attrOfNode(full.root(), 'aria-valuetext')).toBe('100%');
      const fills = findNodesBySlot(full.root(), 'progress-fill');
      expect(fills.length).toBe(1);
      const fill = fills[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(fill.calls.some((call) => call.method === 'w_full')).toBe(true);
      }
    } finally {
      full.dispose();
    }
  });

  test('renders indeterminate mode without aria-valuenow, with explicit word and reducedMotion-safe loop', () => {
    const animated = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-indet',
        label: 'Scanning',
        indeterminate: true,
      }),
    );

    try {
      const root = animated.root();
      expect(attrOfNode(root, 'aria-valuenow')).toBeUndefined();
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      expect(attrOfNode(root, 'aria-valuetext')).toBe('Working...');
      expect(collectNodeText(root)).toContain('Working...');
      const fills = findNodesBySlot(root, 'progress-fill');
      expect(fills.length).toBe(1);
      const fill = fills[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(readLastCallArg(fill, 'loop')).toBe('left');
      }
    } finally {
      animated.dispose();
    }

    const reduced = mountKit(
      (ctx) =>
        renderProgress(ctx, {
          id: 'prog-indet-rm',
          label: 'Scanning',
          indeterminate: true,
          reducedMotion: false,
          valueText: 'Syncing...',
        }),
      { reducedMotion: true },
    );

    try {
      const root = reduced.root();
      expect(attrOfNode(root, 'aria-valuenow')).toBeUndefined();
      expect(attrOfNode(root, 'aria-valuetext')).toBe('Syncing...');
      expect(collectNodeText(root)).toContain('Syncing...');
      const fills = findNodesBySlot(root, 'progress-fill');
      expect(fills.length).toBe(1);
      const fill = fills[0];
      expect(fill).toBeDefined();
      if (fill !== undefined) {
        expect(readLastCallArg(fill, 'loop')).toBeUndefined();
        expect(typeof readLastCallArg(fill, 'w')).toBe('number');
      }
    } finally {
      reduced.dispose();
    }
  });

  test('renders unavailable mode without aria-valuenow, with Unavailable word and empty track', () => {
    const view = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-unavail',
        label: 'Telemetry',
        value: 75,
        unavailable: true,
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'aria-valuenow')).toBeUndefined();
      expect(attrOfNode(root, 'aria-valuetext')).toBe('Unavailable');
      expect(collectNodeText(root)).toContain('Unavailable');
      expect(findNodesBySlot(root, 'progress-track').length).toBe(1);
      expect(findNodesBySlot(root, 'progress-fill').length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('applies compact (4px) vs regular (6px) track heights, disabled state, and primitive API', () => {
    const compact = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-compact',
        label: 'Compact',
        value: 50,
        density: 'compact',
      }),
    );
    const regular = mountKit((ctx) =>
      renderProgress(ctx, {
        id: 'prog-regular',
        label: 'Regular',
        value: 50,
        density: 'regular',
        disabled: true,
      }),
    );

    try {
      const compactTrack = findNodesBySlot(compact.root(), 'progress-track')[0];
      const regularTrack = findNodesBySlot(regular.root(), 'progress-track')[0];
      expect(compactTrack).toBeDefined();
      expect(regularTrack).toBeDefined();
      if (compactTrack !== undefined && regularTrack !== undefined) {
        expect(readLastCallArg(compactTrack, 'h')).toBe(4);
        expect(readLastCallArg(regularTrack, 'h')).toBe(6);
      }
      expect(attrOfNode(regular.root(), 'aria-disabled')).toBe('true');
      expect(collectNodeText(regular.root())).toContain('50%');
      expect(findNodesBySlot(regular.root(), 'progress-fill').length).toBe(1);
    } finally {
      compact.dispose();
      regular.dispose();
    }

    const inst = progressPrimitive.create({ id: 'prog-api', defaultValue: 10 });
    expect(progressPrimitive.definitionName).toBe('progress');
    expect(inst.api.getMode()).toBe('determinate');
    expect(inst.api.getValue()).toBe(10);
    expect(inst.api.getFraction()).toBe(0.1);
    inst.api.setValue(150);
    expect(inst.api.getValue()).toBe(100);
    expect(inst.api.getFraction()).toBe(1);
    inst.destroy();
  });

  test('renders every scene in PROGRESS_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    for (const scene of PROGRESS_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
