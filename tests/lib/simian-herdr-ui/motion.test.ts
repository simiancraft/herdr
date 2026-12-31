import { expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { KIT_CATALOGUE } = await import('../../../src/lib/simian-herdr-ui/catalogue.ts');
const { NEUTRAL_SKIN } = await import('../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { findAllNodes } = await import('../../../src/lib/simian-herdr-ui/testing/tree.ts');

const motionMethods = new Set(['transition', 'spring', 'loop', 'frames', 'spin']);

for (const skin of [NEUTRAL_SKIN, SIMIAN_SPACE_SKIN]) {
  test(`${skin.name} disables native motion in every reduced-motion catalogue scene`, () => {
    const violations: string[] = [];
    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const view = mountKit(scene.render, { skin, reducedMotion: true });
        try {
          for (const node of findAllNodes(view.root())) {
            for (const { method } of node.calls) {
              if (motionMethods.has(method)) {
                violations.push(`${entry.id}/${scene.id}/${node.idName ?? node.kind}.${method}`);
              }
            }
          }
        } finally {
          view.dispose();
        }
      }
    }
    expect(violations).toEqual([]);
  });
}
