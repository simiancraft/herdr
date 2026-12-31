import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { KIT_CATALOGUE, KIT_CATALOGUE_BY_ID } = await import(
  '../../../src/lib/simian-herdr-ui/catalogue.ts'
);
const { defineSkin } = await import('../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { renderKitchenSink } = await import('../../../src/lib/simian-herdr-ui/kitchen-sink.ts');
const { collectNodeText, findDuplicateIds, findNodeById } = await import(
  '../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('catalogue & kitchen-sink', () => {
  test('KIT_CATALOGUE contains unique entries, unique scene IDs, and zero duplicate element IDs', () => {
    expect(KIT_CATALOGUE.length).toBeGreaterThanOrEqual(3);
    expect(KIT_CATALOGUE_BY_ID.size).toBe(KIT_CATALOGUE.length);

    const seenSceneIds = new Set<string>();
    for (const entry of KIT_CATALOGUE) {
      expect(KIT_CATALOGUE_BY_ID.get(entry.id)).toBe(entry);
      expect(entry.parts.length).toBeGreaterThan(0);
      expect(entry.scenes.length).toBeGreaterThanOrEqual(entry.id === 'galactic-backdrop' ? 1 : 2);
      for (const scene of entry.scenes) {
        expect(seenSceneIds.has(scene.id)).toBe(false);
        seenSceneIds.add(scene.id);
      }
    }
  });

  test('renderKitchenSink renders host diagnostics, headless vs skinned badges, density switch, and jump filters', () => {
    const view = mountKit((ctx) =>
      renderKitchenSink({
        tokens: ctx.tokens,
        skin: ctx.skin,
        host: ctx.host,
        platformLabel: 'linux',
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const statusLine = findNodeById(root, 'simian-kit-host-status');
      expect(statusLine).not.toBeNull();
      if (statusLine === null) return;
      const statusText = collectNodeText(statusLine).join(' ');
      expect(statusText).toContain('host: linux');
      expect(statusText).toContain('hex ok');
      expect(statusText).toContain('vector-paint: ok');

      for (const entry of KIT_CATALOGUE.slice(0, 4)) {
        expect(findNodeById(root, `simian-kit-entry-${entry.id}`)).not.toBeNull();
        const badge = findNodeById(root, `simian-kit-skin-badge-${entry.id}`);
        expect(badge).not.toBeNull();
        if (badge !== null) {
          expect(collectNodeText(badge).join(' ')).toContain('headless · neutral skin');
        }
      }
      for (const entry of KIT_CATALOGUE.slice(4)) {
        expect(findNodeById(root, `simian-kit-entry-${entry.id}`)).toBeNull();
      }

      view.click('simian-kit-density-compact');
      const diagAfterCompact = findNodeById(view.root(), 'simian-kit-diagnostics');
      expect(diagAfterCompact).not.toBeNull();
      if (diagAfterCompact !== null) {
        expect(collectNodeText(diagAfterCompact).join(' ')).toContain('density: compact');
      }

      view.click('simian-kit-filter-switch');
      expect(findNodeById(view.root(), 'simian-kit-entry-switch')).not.toBeNull();
      expect(findNodeById(view.root(), 'simian-kit-entry-button')).toBeNull();

      view.click('simian-kit-filter-all');
      expect(findNodeById(view.root(), 'simian-kit-entry-button')).not.toBeNull();
      expect(findNodeById(view.root(), 'simian-kit-entry-accordion')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('pages large catalogues without mounting every component at once and marks custom-skinned components', () => {
    const syntheticEntries = Array.from({ length: 7 }, (_unused, idx) => ({
      id: `item-${idx + 1}`,
      title: `Item ${idx + 1}`,
      category: idx < 5 ? ('basics' as const) : ('layers-and-collections' as const),
      summary: `Synthetic entry ${idx + 1}`,
      parts: ['root'],
      scenes: [
        {
          id: `scene-item-${idx + 1}`,
          title: `Scene ${idx + 1}`,
          description: 'Synthetic scene',
          render: () =>
            div()
              .id(`mounted-scene-${idx + 1}`)
              .child(`Body ${idx + 1}`),
        },
      ],
    }));

    const partialCustomSkin = defineSkin({
      name: 'space-01',
      components: {
        'item-1': () => ({ root: { base: {} } }),
      },
    });

    const view = mountKit(
      (ctx) =>
        renderKitchenSink({
          tokens: ctx.tokens,
          skin: partialCustomSkin,
          host: ctx.host,
          entries: syntheticEntries,
          pageSize: 3,
        }),
      { skin: partialCustomSkin },
    );

    try {
      const page1 = view.root();
      expect(findNodeById(page1, 'mounted-scene-1')).not.toBeNull();
      expect(findNodeById(page1, 'mounted-scene-3')).not.toBeNull();
      expect(findNodeById(page1, 'mounted-scene-4')).toBeNull();

      const badge1 = findNodeById(page1, 'simian-kit-skin-badge-item-1');
      const badge2 = findNodeById(page1, 'simian-kit-skin-badge-item-2');
      expect(badge1 !== null ? collectNodeText(badge1).join(' ') : '').toBe('skinned · space-01');
      expect(badge2 !== null ? collectNodeText(badge2).join(' ') : '').toBe(
        'headless · neutral skin',
      );

      view.click('simian-kit-page-next');
      const page2 = view.root();
      expect(findNodeById(page2, 'mounted-scene-1')).toBeNull();
      expect(findNodeById(page2, 'mounted-scene-4')).not.toBeNull();
      expect(findNodeById(page2, 'mounted-scene-6')).not.toBeNull();

      view.click('simian-kit-cat-layers-and-collections');
      const filtered = view.root();
      expect(findNodeById(filtered, 'mounted-scene-6')).not.toBeNull();
      expect(findNodeById(filtered, 'mounted-scene-1')).toBeNull();
    } finally {
      view.dispose();
    }
  });
});
