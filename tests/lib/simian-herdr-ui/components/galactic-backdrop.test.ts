import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { galacticBackdropPrimitive, renderGalacticBackdrop } = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts'
);
const { GALACTIC_BACKDROP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/scene.ts'
);
const { KIT_CATALOGUE_BY_ID } = await import('../../../../src/lib/simian-herdr-ui/catalogue.ts');
const { attrOfNode, findDuplicateIds } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/galactic-backdrop', () => {
  test('mounts hollow root part and registers blank scene in KIT_CATALOGUE without skin assumptions', () => {
    expect(galacticBackdropPrimitive.definitionName).toBe('galactic-backdrop');
    expect(KIT_CATALOGUE_BY_ID.get('galactic-backdrop')).toBe(GALACTIC_BACKDROP_CATALOGUE_ENTRY);
    expect(GALACTIC_BACKDROP_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');

    const view = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-hollow',
      }),
    );
    try {
      expect(view.root().idName).toBe('gb-hollow');
      expect(attrOfNode(view.root(), 'data-slot')).toBe('galactic-backdrop');
      expect(view.root().childNodes).toEqual([]);
      expect(view.root().texts).toEqual([]);
    } finally {
      view.dispose();
    }

    for (const scene of GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes) {
      const sceneView = mountKit((ctx) => scene.render(ctx));
      try {
        expect(sceneView.root().idName).toBe('sink-galactic-backdrop-blank');
        expect(findDuplicateIds(sceneView.root())).toEqual([]);
      } finally {
        sceneView.dispose();
      }
    }
  });
});
