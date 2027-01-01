import { describe, expect, test } from 'bun:test';
import { makeFakeContext, mountKit, setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { KIT_CATALOGUE, KIT_CATALOGUE_BY_ID } = await import(
  '../../../src/lib/simian-herdr-ui/catalogue.ts'
);
const { defineSkin } = await import('../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { resolveKitTokens, simianSpaceTokens } = await import(
  '../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { renderKitchenSink } = await import('../../../src/lib/simian-herdr-ui/kitchen-sink.ts');
const { collectNodeText, findAllNodes, findDuplicateIds, findNodeById } = await import(
  '../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('catalogue & kitchen-sink', () => {
  test('KIT_CATALOGUE contains unique entries and unique scene IDs', () => {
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

  test.each([
    ['neutral', NEUTRAL_SKIN, resolveKitTokens()],
    ['simian-space', SIMIAN_SPACE_SKIN, simianSpaceTokens()],
  ] as const)(
    'every scene of every entry draws something, with no element ID twice, in each density and without one (%s)',
    (_skinName, skin, tokens) => {
      const empty: string[] = [];
      const doubled: string[] = [];
      for (const entry of KIT_CATALOGUE) {
        for (const scene of entry.scenes) {
          for (const density of ['regular', 'compact', undefined] as const) {
            const view = mountKit((ctx) => scene.render(ctx), { skin, tokens, density });
            try {
              const root = view.root();
              const place = `${entry.id}/${scene.id} ${density ?? 'no density'}`;
              if (root.childNodes.length === 0) empty.push(place);
              const ids = findDuplicateIds(root);
              if (ids.length > 0) doubled.push(`${place}: ${ids.join(', ')}`);
            } finally {
              view.dispose();
            }
          }
        }
      }

      expect(empty).toEqual([]);
      expect(doubled).toEqual([]);
    },
    30_000,
  );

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

  test('every hosted text field across KIT_CATALOGUE survives focus, render, mid-text typing, render, and blur under strict host render checks', () => {
    const cx = makeFakeContext();
    const exercisedComponents = new Set<string>();
    let totalFieldsExercised = 0;

    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const view = mountKit((ctx) => {
          ctx.host?.beginTabOrderPass();
          return scene.render(ctx);
        });
        try {
          let moved = view.host.focusBoundary('first', cx as never);
          let guard = 0;
          const seenStates = new Set<object>();

          while (moved && guard < 120) {
            guard += 1;
            const addr = view.host.focusedPartAddress();
            const activeState =
              addr !== null
                ? ((view.host.getInputState(addr) ?? view.host.getTextareaState(addr)) as
                    | {
                        value: () => string;
                        selected_range: () => { start: number; end: number };
                        set_selected_range: (range: { start: number; end: number }) => void;
                        replace: (text: string) => void;
                        blur: () => void;
                        emit: (event: string, payload?: unknown, cx?: unknown) => void;
                      }
                    | undefined)
                : undefined;

            if (activeState !== undefined && !seenStates.has(activeState)) {
              seenStates.add(activeState);
              exercisedComponents.add(entry.id);
              totalFieldsExercised += 1;

              // 1. Render while focused (strict stand-in throws on any render-forbidden host call).
              view.rerender();

              // 2. Move caret to middle, type a character, and emit native change.
              const prevValue = activeState.value();
              const mid = Math.floor(prevValue.length / 2);
              activeState.set_selected_range({ start: mid, end: mid });
              activeState.replace('z');
              const valueAfterType = activeState.value();
              const caretAfterType = activeState.selected_range();
              activeState.emit('change', {}, cx);

              // 3. Render after typing; if the edit was accepted (not readOnly), caret stays intact.
              view.rerender();
              if (activeState.value() === valueAfterType) {
                expect(activeState.selected_range()).toEqual(caretAfterType);
              }

              // 4. Leave the field (blur) and render again.
              activeState.blur();
              activeState.emit('blur', {}, cx);
              view.rerender();
            }

            const step = view.host.moveFocus('next', cx as never);
            moved = step === 'moved';
          }
        } finally {
          view.dispose();
        }
      }
    }

    expect(totalFieldsExercised).toBeGreaterThanOrEqual(20);
    for (const required of [
      'input',
      'textarea',
      'search',
      'password-input',
      'combobox',
      'command',
      'autocomplete',
    ]) {
      expect(exercisedComponents.has(required)).toBe(true);
    }
  });

  // Draws every entry again at each focus stop, about 1,500 drawings a skin: on a busy machine
  // both together can take longer than the 5 s Bun allows, so each skin has a test and its own limit.
  test.each([
    ['neutral', undefined],
    ['simian-space', SIMIAN_SPACE_SKIN],
  ] as const)(
    'after focus moves across any entry in KIT_CATALOGUE, exactly one part shows a focus outline (%s)',
    (skinName, skin) => {
      const cx = makeFakeContext();
      const multiViolations: string[] = [];
      const zeroOnTextFields: string[] = [];
      const textFieldEntryIds = new Set([
        'input',
        'textarea',
        'search',
        'password-input',
        'combobox',
        'command',
        'autocomplete',
      ]);
      for (const entry of KIT_CATALOGUE) {
        const view = mountKit(
          (ctx) => {
            ctx.host?.beginTabOrderPass();
            return div()
              .id(`entry-wrap-${entry.id}`)
              .children(entry.scenes.map((scene) => scene.render(ctx)));
          },
          skin !== undefined ? { skin } : undefined,
        );
        try {
          let moved = view.host.focusBoundary('first', cx as never);
          let steps = 0;
          while (moved && steps < 60) {
            steps += 1;
            const tree = view.rerender();
            const rings = findAllNodes(tree)
              .filter((n) => n.idName?.endsWith('-focus-ring') === true)
              .map((n) => n.idName as string);
            if (rings.length > 1) {
              multiViolations.push(
                `${skinName}/${entry.id}@${view.host.focusedPartAddress()}: [${rings.join(', ')}]`,
              );
              break;
            }
            if (rings.length === 0 && textFieldEntryIds.has(entry.id)) {
              const addr = view.host.focusedPartAddress();
              const isDisabledStop = addr?.includes('disabled') === true;
              if (!isDisabledStop) {
                zeroOnTextFields.push(`${skinName}/${entry.id}@${addr}`);
              }
            }
            moved = view.host.moveFocus('next', cx as never) === 'moved';
          }
        } finally {
          view.dispose();
        }
      }

      expect(multiViolations).toEqual([]);
      expect(zeroOnTextFields).toEqual([]);
    },
    30_000,
  );
});
