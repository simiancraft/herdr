import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { SKELETON_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/skeleton/scene.ts'
);
const { createSkeletonController, renderSkeleton, skeletonPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/skeleton/skeleton.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodesBySlot,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/skeleton', () => {
  test('renders static rule placeholders with zero shimmer loops or frame animations', () => {
    const view = mountKit((ctx) =>
      renderSkeleton(ctx, { id: 'sk-load', status: 'loading', ariaLabel: 'Loading row' }),
    );
    try {
      expect(attrOfNode(view.root(), 'aria-busy')).toBe('true');
      expect(attrOfNode(view.root(), 'data-state')).toBe('loading');
      expect(findNodesBySlot(view.root(), 'skeleton-image').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'skeleton-title').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'skeleton-value').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'skeleton-empty').length).toBe(0);

      for (const node of findAllNodes(view.root())) {
        const animated = node.calls.some(
          (c) => c.method === 'loop' || c.method === 'frames' || c.method === 'spin',
        );
        expect(animated).toBe(false);
      }
      expect(skeletonPrimitive.definitionName).toBe('skeleton');
    } finally {
      view.dispose();
    }
  });

  test('preserves identical reserved outer height when swapping loading to loaded and shows no skeleton when empty', () => {
    const controller = createSkeletonController();
    const view = mountKit((ctx) =>
      renderSkeleton(ctx, {
        id: 'sk-swap',
        defaultStatus: 'loading',
        loadedImage: '◈',
        loadedTitle: 'Node Ready',
        loadedValue: '42 ms',
        emptyLabel: 'No nodes available',
        controller,
      }),
    );

    try {
      const loadingHeight = readLastCallArg(view.root(), 'h');
      expect(typeof loadingHeight).toBe('number');
      expect(attrOfNode(view.root(), 'data-state')).toBe('loading');

      controller.call((api) => api.setStatus('loaded'));
      view.rerender();

      const loadedHeight = readLastCallArg(view.root(), 'h');
      expect(loadedHeight).toBe(loadingHeight);
      expect(attrOfNode(view.root(), 'data-state')).toBe('loaded');
      expect(attrOfNode(view.root(), 'aria-busy')).toBeUndefined();
      expect(collectNodeText(view.root())).toContain('Node Ready');
      expect(collectNodeText(view.root())).toContain('42 ms');

      controller.call((api) => api.setStatus('empty'));
      view.rerender();

      expect(attrOfNode(view.root(), 'data-state')).toBe('empty');
      expect(attrOfNode(view.root(), 'aria-busy')).toBeUndefined();
      expect(findNodesBySlot(view.root(), 'skeleton-image').length).toBe(0);
      expect(findNodesBySlot(view.root(), 'skeleton-title').length).toBe(0);
      expect(findNodesBySlot(view.root(), 'skeleton-value').length).toBe(0);
      expect(findNodesBySlot(view.root(), 'skeleton-empty').length).toBe(1);
      expect(collectNodeText(view.root())).toContain('No nodes available');
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in SKELETON_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of SKELETON_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
