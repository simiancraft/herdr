import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { SPINNER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/spinner/scene.ts'
);
const { renderSpinner, spinnerPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/spinner/spinner.ts'
);
const { attrOfNode, collectNodeText, findAllNodes, findDuplicateIds, findNodesBySlot, roleOfNode } =
  await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/spinner', () => {
  test('uses animated frames when motion is allowed, static arc when reducedMotion is true, and never implies a percentage', () => {
    const animated = mountKit((ctx) =>
      renderSpinner(ctx, { id: 'sp-anim', label: 'Syncing state' }),
    );
    try {
      expect(roleOfNode(animated.root())).toBe('status');
      expect(attrOfNode(animated.root(), 'aria-busy')).toBe('true');
      expect(attrOfNode(animated.root(), 'aria-valuenow')).toBeUndefined();
      expect(attrOfNode(animated.root(), 'aria-valuemin')).toBeUndefined();
      expect(attrOfNode(animated.root(), 'aria-valuemax')).toBeUndefined();
      expect(collectNodeText(animated.root()).join(' ')).not.toContain('%');
      expect(collectNodeText(animated.root())).toContain('Syncing state');

      const hasFrames = findAllNodes(animated.root()).some((n) =>
        n.calls.some((c) => c.method === 'frames'),
      );
      expect(hasFrames).toBe(true);
      expect(spinnerPrimitive.definitionName).toBe('spinner');
    } finally {
      animated.dispose();
    }

    const reduced = mountKit((ctx) =>
      renderSpinner(ctx, { id: 'sp-reduced', label: 'Syncing state', reducedMotion: true }),
    );
    try {
      const hasFrames = findAllNodes(reduced.root()).some((n) =>
        n.calls.some((c) => c.method === 'frames' || c.method === 'spin'),
      );
      expect(hasFrames).toBe(false);
      expect(collectNodeText(reduced.root())).toContain('◠');
      expect(collectNodeText(reduced.root())).toContain('Syncing state');
    } finally {
      reduced.dispose();
    }
  });

  test('omits arc when inactive and preserves label in disabled state', () => {
    const idle = mountKit((ctx) =>
      renderSpinner(ctx, { id: 'sp-idle', active: false, label: 'Ready' }),
    );
    expect(attrOfNode(idle.root(), 'data-state')).toBe('idle');
    expect(attrOfNode(idle.root(), 'aria-busy')).toBeUndefined();
    expect(findNodesBySlot(idle.root(), 'spinner-arc').length).toBe(0);
    expect(collectNodeText(idle.root())).toContain('Ready');
    idle.dispose();

    const disabled = mountKit((ctx) =>
      renderSpinner(ctx, { id: 'sp-dis', label: 'Waiting', disabled: true }),
    );
    expect(attrOfNode(disabled.root(), 'aria-disabled')).toBe('true');
    expect(collectNodeText(disabled.root())).toContain('Waiting');
    disabled.dispose();
  });

  test('renders every scene in SPINNER_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of SPINNER_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
