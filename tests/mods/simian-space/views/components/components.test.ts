import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  inputMock,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  measureRender,
  type RecordedNode,
  resetHerdrMock,
  scrollMock,
} from '../../kit-standin.ts';
import { drawnComponents } from '../../settle.ts';

await installKitStandin();

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { div } = await import('gpui-kit');
const { getPartMeta } = await import('../../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createKitHost } = await import('../../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { KIT_CATALOGUE } = await import('../../../../../src/lib/simian-herdr-ui/catalogue.ts');
const {
  DEFAULT_KITCHEN_SINK_PAGE_SIZE,
  getCatalogueIndex,
  kitchenSinkBrowserPrimitive,
  searchCatalogueIndex,
} = await import('../../../../../src/lib/simian-herdr-ui/kitchen-sink.ts');
const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);
const { defineSkin } = await import('../../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import(
  '../../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { renderComponentsTab } = await import(
  '../../../../../src/mods/simian-space/views/components/index.ts'
);

function clickNode(root: RecordedNode, id: string): void {
  const node = findById(root, id);
  expect(node).not.toBeNull();
  if (node?.onClick) {
    node.onClick({ click_count: 1 }, makeFakeContext());
  }
}

function countRenderedSkinParts(node: RecordedNode): number {
  let count = getPartMeta(node) !== undefined ? 1 : 0;
  for (const child of node.childNodes) {
    count += countRenderedSkinParts(child);
  }
  return count;
}

describe('views/components screen', () => {
  test('renders diagnostics, density switch, headless badges, and empty state branch', () => {
    const emptyTree = renderComponentsTab({
      entries: [],
      platformLabel: 'windows',
    }) as unknown as RecordedNode;
    expect(findById(emptyTree, 'components-empty-state')).not.toBeNull();

    const host = createKitHost();
    try {
      const tree = renderComponentsTab({
        host,
        platformLabel: 'windows',
        reducedMotion: false,
      }) as unknown as RecordedNode;

      expect(findById(tree, 'components-screen-root')).not.toBeNull();
      const status = findById(tree, 'components-screen-host-status');
      expect(status).not.toBeNull();
      expect(status?.tooltipText).toContain('host: windows');
      expect(status?.tooltipText).toContain('hex ok');
      expect(status?.tooltipText).toContain('vector-paint: ok');

      const btnBadge = findById(tree, 'components-skin-badge-button');
      expect(btnBadge ? collectText(btnBadge).join(' ') : '').toContain('headless · neutral skin');

      clickNode(tree, 'components-density-compact');
      const compactTree = renderComponentsTab({
        host,
        platformLabel: 'windows',
      }) as unknown as RecordedNode;
      const header = findById(compactTree, 'components-screen-header');
      expect(header ? collectText(header).join(' ') : '').toContain('density: compact');

      clickNode(compactTree, 'components-jump-toggleButton');
      clickNode(
        renderComponentsTab({ host }) as unknown as RecordedNode,
        'components-jump-option-switch',
      );
      const jumpedTree = renderComponentsTab({
        host,
        platformLabel: 'windows',
      }) as unknown as RecordedNode;
      expect(findById(jumpedTree, 'components-entry-switch')).not.toBeNull();
      expect(findById(jumpedTree, 'components-entry-button')).toBeNull();
    } finally {
      host.dispose();
    }
  });

  test('pages large catalogues without mounting every scene at once and marks skinned entries', () => {
    const entries = Array.from({ length: 9 }, (_unused, idx) => ({
      id: `comp-${idx + 1}`,
      title: `Component ${idx + 1}`,
      category: idx < 6 ? ('basics' as const) : ('text-entry' as const),
      summary: `Summary ${idx + 1}`,
      parts: ['root'],
      scenes: [
        {
          id: `sc-${idx + 1}`,
          title: `Scene ${idx + 1}`,
          description: 'Desc',
          render: () =>
            div()
              .id(`live-scene-${idx + 1}`)
              .child(`Rendered ${idx + 1}`),
        },
      ],
    }));

    const skin = defineSkin({
      name: 'simian-01',
      components: {
        'comp-1': () => ({ root: { base: {} } }),
      },
    });

    const host = createKitHost();
    try {
      const page1 = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;

      expect(findById(page1, 'live-scene-1')).not.toBeNull();
      expect(findById(page1, 'live-scene-4')).not.toBeNull();
      expect(findById(page1, 'live-scene-5')).toBeNull();

      const badge1 = findById(page1, 'components-skin-badge-comp-1');
      const badge2 = findById(page1, 'components-skin-badge-comp-2');
      expect(badge1 ? collectText(badge1).join(' ') : '').toBe('skinned · simian-01');
      expect(badge2 ? collectText(badge2).join(' ') : '').toBe('headless · neutral skin');

      clickNode(page1, 'components-page-page-3');
      const last = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(last, 'live-scene-9')).not.toBeNull();
      expect(findById(last, 'live-scene-8')).toBeNull();
      clickNode(last, 'components-page-page-1');
      const first = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(first, 'live-scene-1')).not.toBeNull();
      clickNode(first, 'components-page-next');
      const page2 = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(page2, 'live-scene-1')).toBeNull();
      expect(findById(page2, 'live-scene-5')).not.toBeNull();
      expect(findById(page2, 'live-scene-8')).not.toBeNull();
      expect(findById(page2, 'live-scene-9')).toBeNull();

      clickNode(page2, 'components-cat-text-entry');
      const textOnly = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(textOnly, 'live-scene-7')).not.toBeNull();
      expect(findById(textOnly, 'live-scene-1')).toBeNull();
    } finally {
      host.dispose();
    }
  });

  test('enforces whole-tab element, host-call, wall-clock, and skin-memoization ceilings across the full catalogue', () => {
    const tokens = simianSpaceTokens();
    const host = createKitHost();
    const totalPages = Math.ceil(KIT_CATALOGUE.length / DEFAULT_KITCHEN_SINK_PAGE_SIZE);
    const viewport = { height: 240, overscan: 2 };

    // Whole-tab budgets per page across the full live catalogue (including picker, pager, and 4 entry cards).
    // Peak elements (page 19: image-cropper, line-chart, area-chart, bar-chart) measured 495 -> ceil(495 * 1.1).
    const WHOLE_TAB_ELEMENT_CEILING = 545;
    // Peak host calls (page 15: trigger-menu, menubar, date-picker, tree) measured 5,548 -> ceil(5548 * 1.1).
    const WHOLE_TAB_HOST_CALL_CEILING = 6_103;
    // Peak skin parts (page 15: trigger-menu, menubar, date-picker, tree) measured 276, retaining the existing limit.
    const WHOLE_TAB_SKIN_PART_CEILING = 300;
    const WHOLE_TAB_PAGE_WALL_CLOCK_CEILING_MS = 45;
    const WHOLE_TAB_MEAN_WALL_CLOCK_CEILING_MS = 16;
    const MAX_WALL_CLOCK_RETRIES = 2;

    try {
      const browser = host.use(kitchenSinkBrowserPrimitive, { id: 'components-screen-browser' });

      // Warm skin caches and retained primitives across all pages once, while verifying bounded per-page cost.
      for (let page = 0; page < totalPages; page += 1) {
        browser.api.setPage(page);
        const cold = measureRender(
          () =>
            renderComponentsTab({
              canvasWidth: 1280,
              host,
              skin: SIMIAN_SPACE_SKIN,
              tokens,
              reducedMotion: false,
            }),
          { virtualViewport: viewport },
        );
        expect(cold.elements).toBeLessThanOrEqual(WHOLE_TAB_ELEMENT_CEILING);
        expect(cold.hostCalls).toBeLessThanOrEqual(WHOLE_TAB_HOST_CALL_CEILING);
      }

      // Picker options must never allocate retained button PrimitiveInstances per catalogue entry.
      expect(host.getInstance('button', 'components-jump-paged')).toBeUndefined();
      expect(host.getInstance('button', 'components-jump-button')).toBeUndefined();

      let totalWarmMs = 0;
      for (let page = 0; page < totalPages; page += 1) {
        browser.api.setPage(page);
        const measurePage = () => {
          const t0 = performance.now();
          const measured = measureRender(
            () =>
              renderComponentsTab({
                canvasWidth: 1280,
                host,
                skin: SIMIAN_SPACE_SKIN,
                tokens,
                reducedMotion: false,
              }),
            { virtualViewport: viewport },
          );
          return { measured, elapsedMs: performance.now() - t0 };
        };

        const first = measurePage();

        // Exact structural counts are asserted on the first warm pass and never retried.
        expect(first.measured.elements).toBeLessThanOrEqual(WHOLE_TAB_ELEMENT_CEILING);
        expect(first.measured.hostCalls).toBeLessThanOrEqual(WHOLE_TAB_HOST_CALL_CEILING);
        expect(
          countRenderedSkinParts(first.measured.result as unknown as RecordedNode),
        ).toBeLessThanOrEqual(WHOLE_TAB_SKIN_PART_CEILING);

        // Retry only wall-clock time (at most twice) when a shared runner hiccups; report fastest.
        const attempts = [first.elapsedMs];
        let fastestMs = first.elapsedMs;
        while (
          fastestMs > WHOLE_TAB_PAGE_WALL_CLOCK_CEILING_MS &&
          attempts.length <= MAX_WALL_CLOCK_RETRIES
        ) {
          const retryMs = measurePage().elapsedMs;
          attempts.push(retryMs);
          if (retryMs < fastestMs) {
            fastestMs = retryMs;
          }
        }

        totalWarmMs += fastestMs;
        expect(
          fastestMs,
          `Components page ${page + 1}/${totalPages} fastest warm render (${fastestMs.toFixed(2)} ms; attempts: ${attempts.map((ms) => `${ms.toFixed(2)} ms`).join(', ')}) exceeded ${WHOLE_TAB_PAGE_WALL_CLOCK_CEILING_MS} ms ceiling`,
        ).toBeLessThanOrEqual(WHOLE_TAB_PAGE_WALL_CLOCK_CEILING_MS);
      }

      const meanWarmMs = totalWarmMs / totalPages;
      expect(
        meanWarmMs,
        `Components mean warm render (${meanWarmMs.toFixed(2)} ms across ${totalPages} pages) exceeded ${WHOLE_TAB_MEAN_WALL_CLOCK_CEILING_MS} ms ceiling`,
      ).toBeLessThanOrEqual(WHOLE_TAB_MEAN_WALL_CLOCK_CEILING_MS);

      // Keyboard activation on the picker works alongside pointer click.
      browser.api.setPage(0);
      const page1Tree = renderComponentsTab({
        canvasWidth: 1280,
        host,
        skin: SIMIAN_SPACE_SKIN,
        tokens,
      }) as unknown as RecordedNode;
      expect(findById(page1Tree, 'components-jump-option-switch')).toBeNull();
      clickNode(page1Tree, 'components-jump-toggleButton');
      const opened = renderComponentsTab({
        host,
        skin: SIMIAN_SPACE_SKIN,
        tokens,
      }) as unknown as RecordedNode;
      expect(findById(opened, 'components-jump-option-paged')).not.toBeNull();
      for (const entry of KIT_CATALOGUE)
        expect(findById(opened, `components-jump-option-${entry.id}`)).not.toBeNull();
      const entriesList = findById(page1Tree, 'components-entries-list');
      const mountedPage1Ids = (entriesList?.childNodes ?? []).map((node) => node.idName);
      expect(mountedPage1Ids).toEqual([
        'components-entry-button',
        'components-entry-switch',
        'components-entry-accordion',
        'components-entry-meter',
      ]);

      const jumpSwitch = findById(opened, 'components-jump-option-switch');
      expect(jumpSwitch).not.toBeNull();
      const cx = makeFakeContext();
      findById(opened, 'components-jump-input')?.mouseDown.get('left')?.({}, cx);
      renderComponentsTab({ host, skin: SIMIAN_SPACE_SKIN, tokens });
      const input = inputMock.created.at(-1);
      input?.set_value('switch');
      input?.emit('change', {}, cx);
      renderComponentsTab({ host, skin: SIMIAN_SPACE_SKIN, tokens });
      input?.emit('submit', {}, cx);
      expect(browser.api.getState().selectedId).toBe('switch');
      const picked = renderComponentsTab({
        host,
        skin: SIMIAN_SPACE_SKIN,
        tokens,
      }) as unknown as RecordedNode;
      expect(
        collectText(findById(picked, 'components-jump-input') as RecordedNode).join(' '),
      ).toContain('Switch');
      clickNode(picked, 'components-all');
      expect(host.focusedPartAddress()).toBe('components-search:input');
      expect(browser.api.getState().selectedId).toBeNull();
      expect(browser.api.getState().category).toBe('all');
    } finally {
      host.dispose();
    }

    // Skin part factory memoization: component skin factory runs once per (skin, tokens), not once per button or frame.
    let buttonFactoryCalls = 0;
    const countedSkin = defineSkin({
      name: 'counted-skin',
      components: {
        button: (t) => {
          buttonFactoryCalls += 1;
          return {
            root: {
              base: { bg: t.colors.plate, textColor: t.colors.foreground },
              states: { selected: { bg: t.colors.selected } },
            },
          };
        },
      },
    });

    const scaleEntries = Array.from({ length: 100 }, (_unused, idx) => ({
      id: `scale-comp-${idx + 1}`,
      title: `Scale Component ${idx + 1}`,
      category: 'basics' as const,
      summary: `Synthetic scale entry ${idx + 1}`,
      parts: ['root'],
      scenes: [
        {
          id: `scale-scene-${idx + 1}`,
          title: `Scene ${idx + 1}`,
          description: 'Scale check',
          render: () =>
            div()
              .id(`scale-mounted-${idx + 1}`)
              .child(`Item ${idx + 1}`),
        },
      ],
    }));

    const scaleHost = createKitHost();
    try {
      for (const density of ['regular', 'compact', 'regular'] as const) {
        const res = measureRender(() =>
          renderComponentsTab({
            host: scaleHost,
            skin: countedSkin,
            tokens,
            entries: scaleEntries,
            density,
          }),
        );
        expect(res.elements).toBeLessThanOrEqual(WHOLE_TAB_ELEMENT_CEILING);
        expect(res.hostCalls).toBeLessThanOrEqual(WHOLE_TAB_HOST_CALL_CEILING);
        expect(findById(res.result as unknown as RecordedNode, 'scale-mounted-5')).toBeNull();
      }
      expect(buttonFactoryCalls).toBe(1);
    } finally {
      scaleHost.dispose();
    }
  });
});

test('multi-card pages preview the first example, expand in place until page change, and show all examples on jump or search', () => {
  const host = createKitHost();
  const cx = makeFakeContext();
  try {
    const render = () =>
      renderComponentsTab({
        host,
        skin: SIMIAN_SPACE_SKIN,
        tokens: simianSpaceTokens(),
      }) as unknown as RecordedNode;
    const browser = host.use(kitchenSinkBrowserPrimitive, { id: 'components-screen-browser' });

    // Page 1 (button, switch, accordion, meter): every multi-example card shows only scene 0 + the expansion button.
    const page1 = render();
    const page1Entries = KIT_CATALOGUE.slice(0, DEFAULT_KITCHEN_SINK_PAGE_SIZE);
    for (const entry of page1Entries) {
      expect(entry.scenes.length).toBeGreaterThan(1);
      for (const [index, scene] of entry.scenes.entries()) {
        expect(Boolean(findById(page1, `components-scene-${scene.id}`))).toBe(index === 0);
      }
      const expandBtn = findById(page1, `components-examples-${entry.id}`);
      expect(expandBtn).not.toBeNull();
      expect(collectText(expandBtn as RecordedNode).join(' ')).toContain(
        `Show ${entry.scenes.length - 1} more ${entry.scenes.length === 2 ? 'example' : 'examples'}`,
      );
      expect(expandBtn?.onKeyDown).toBeDefined();
    }

    // Clicking the expansion button expands that card in place while keeping siblings collapsed.
    const firstEntry = page1Entries[0];
    const secondEntry = page1Entries[1];
    if (!(firstEntry && secondEntry)) throw new Error('Missing page 1 entries');
    clickNode(page1, `components-examples-${firstEntry.id}`);
    const afterClick = render();
    expect(browser.api.getState().selectedId).toBeNull();
    for (const scene of firstEntry.scenes) {
      expect(findById(afterClick, `components-scene-${scene.id}`)).not.toBeNull();
    }
    expect(findById(afterClick, `components-examples-${firstEntry.id}`)).toBeNull();
    expect(findById(afterClick, `components-scene-${secondEntry.scenes[0]?.id}`)).not.toBeNull();
    expect(findById(afterClick, `components-scene-${secondEntry.scenes[1]?.id}`)).toBeNull();

    // Keyboard Enter on the expansion button expands the second card in place too, and both stay open on density change.
    const secondExpand = findById(afterClick, `components-examples-${secondEntry.id}`);
    secondExpand?.onKeyDown?.({ key: 'Enter', is_held: false }, cx);
    const afterKey = render();
    for (const scene of secondEntry.scenes) {
      expect(findById(afterKey, `components-scene-${scene.id}`)).not.toBeNull();
    }
    clickNode(afterKey, 'components-density-compact');
    const afterDensity = render();
    for (const scene of firstEntry.scenes) {
      expect(findById(afterDensity, `components-scene-${scene.id}`)).not.toBeNull();
    }
    for (const scene of secondEntry.scenes) {
      expect(findById(afterDensity, `components-scene-${scene.id}`)).not.toBeNull();
    }

    // Changing page resets expanded cards so returning to page 1 previews scene 0 again.
    clickNode(afterDensity, 'components-page-next');
    const page2 = render();
    expect(browser.api.getState().expandedEntryIds).toEqual([]);
    clickNode(page2, 'components-page-previous');
    const backOnPage1 = render();
    expect(findById(backOnPage1, `components-scene-${firstEntry.scenes[1]?.id}`)).toBeNull();
    expect(findById(backOnPage1, `components-examples-${firstEntry.id}`)).not.toBeNull();

    // A direct selection shows every example of the opened component without an expansion button.
    clickNode(backOnPage1, 'components-jump-toggleButton');
    clickNode(render(), `components-jump-option-${firstEntry.id}`);
    const jumped = render();
    for (const scene of firstEntry.scenes) {
      expect(findById(jumped, `components-scene-${scene.id}`)).not.toBeNull();
    }
    expect(findById(jumped, `components-examples-${firstEntry.id}`)).toBeNull();

    // Search results (even multi-card results) show every example of every matching card.
    browser.api.setQuery('input');
    const searched = render();
    const matchedInput = KIT_CATALOGUE.find((e) => e.id === 'input');
    const matchedNumberInput = KIT_CATALOGUE.find((e) => e.id === 'number-input');
    if (!(matchedInput && matchedNumberInput)) throw new Error('Missing input entries');
    expect(findById(searched, 'components-entry-input')).not.toBeNull();
    expect(findById(searched, 'components-entry-number-input')).not.toBeNull();
    for (const scene of matchedInput.scenes) {
      expect(findById(searched, `components-scene-${scene.id}`)).not.toBeNull();
    }
    for (const scene of matchedNumberInput.scenes) {
      expect(findById(searched, `components-scene-${scene.id}`)).not.toBeNull();
    }
    expect(findById(searched, 'components-examples-input')).toBeNull();
    expect(findById(searched, 'components-examples-number-input')).toBeNull();
  } finally {
    host.dispose();
  }
});

describe('views/components search filter', () => {
  test('browse without reading descriptions and index them once on demand', () => {
    const entry = KIT_CATALOGUE[0];
    if (!entry) throw new Error('Missing catalogue entry');
    let reads = 0;
    const index = getCatalogueIndex([
      {
        ...entry,
        get summary() {
          reads += 1;
          return 'lighthouse';
        },
      },
    ]);
    searchCatalogueIndex(index, ' ', 'all');
    expect(reads).toBe(0);
    expect(searchCatalogueIndex(index, 'lighthouse', 'all').activeMatches).toHaveLength(1);
    searchCatalogueIndex(index, 'other', 'all');
    expect(reads).toBe(1);
  });
  test('matches name, kind, parts, descriptions, and example titles with normalization, multi-word AND, and ranked ordering', () => {
    const index = getCatalogueIndex(KIT_CATALOGUE);

    // Space, hyphen, case, and collapsed-compound normalization all find Flow Graph first.
    for (const q of ['flowgraph', 'flow graph', 'flow-graph', 'FLOW-GRAPH']) {
      const res = searchCatalogueIndex(index, q, 'all');
      expect(res.activeMatches.length).toBeGreaterThanOrEqual(1);
      expect(res.activeMatches[0]?.id).toBe('flow-graph');
    }

    // Ranking: name starts with query -> name contains query -> rest, alphabetical within each group.
    const inputRes = searchCatalogueIndex(index, 'input', 'all');
    expect(inputRes.activeMatches[0]?.id).toBe('input');
    const nameContainsIds = inputRes.activeMatches
      .filter((e) => e.id !== 'input' && e.title.toLowerCase().includes('input'))
      .map((e) => e.title);
    expect(nameContainsIds).toEqual(
      [...nameContainsIds].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })),
    );
    const firstNonNameIdx = inputRes.activeMatches.findIndex(
      (e) => !e.title.toLowerCase().includes('input'),
    );
    expect(firstNonNameIdx).toBeGreaterThan(nameContainsIds.length);

    // Multi-word AND: every word must match.
    const multi = searchCatalogueIndex(index, 'date input', 'all');
    expect(multi.activeMatches[0]?.id).toBe('date-input');
    expect(multi.activeMatches.some((e) => e.id === 'input')).toBe(false);
    const multiFlow = searchCatalogueIndex(index, 'flow graph', 'all');
    expect(multiFlow.activeMatches.map((e) => e.id)).toEqual(['flow-graph']);

    // Description-only and part-name matches ("prose" is only in Textarea's description; "grid" matches Calendar's grid part).
    const prose = searchCatalogueIndex(index, 'prose', 'all');
    expect(prose.activeMatches.some((e) => e.id === 'textarea')).toBe(true);
    const grid = searchCatalogueIndex(index, 'grid', 'all');
    expect(grid.activeMatches.some((e) => e.id === 'calendar')).toBe(true);

    // Part-name match (camelCase split + compact match).
    const partMatch = searchCatalogueIndex(index, 'toggle button', 'all');
    expect(partMatch.activeMatches.some((e) => e.id === 'combobox')).toBe(true);

    // Kind match.
    const kindMatch = searchCatalogueIndex(index, 'canvas charts', 'all');
    expect(kindMatch.activeMatches.length).toBeGreaterThanOrEqual(8);
  });

  test('filters the picker and pages, updates and dims kind counts, leaves single view on type, and handles narrow layout', () => {
    const host = createKitHost();
    const cx = makeFakeContext();
    let fakeScrollY = 0;
    const restoredScrollIndices: number[] = [];
    const scrollHandle = {
      offset: () => ({ x: 0, y: fakeScrollY }),
      scroll_to_item: (index: number) => {
        restoredScrollIndices.push(index);
      },
      content_size: () => ({ width: 960, height: 1800 }),
      viewport_size: () => ({ width: 960, height: 600 }),
      release: () => true,
    } as unknown as import('gpui-base').ScrollHandle;
    const render = (canvasWidth = 1040) =>
      renderComponentsTab({
        canvasWidth,
        scrollHandle,
        host,
        skin: SIMIAN_SPACE_SKIN,
        tokens: simianSpaceTokens(),
      }) as unknown as RecordedNode;

    try {
      // Wide layout: search and the picker share a row.
      const wide = render(1040);
      expect(findById(wide, 'components-toolbar')?.kind).toBe('v_flex');
      const wideSearchWrap = findById(wide, 'components-search-wrap');
      expect(wideSearchWrap?.kind).toBe('h_flex');
      expect(findById(render(420), 'components-search-wrap')?.kind).toBe('v_flex');
      expect(collectText(findById(wide, 'components-search') as RecordedNode).join(' ')).toContain(
        'Find a component',
      );

      // Narrow layout (~900 px window -> canvasWidth ~660): search moves to its own full-width row.
      const narrow = render(660);
      expect(findById(narrow, 'components-toolbar')?.kind).toBe('v_flex');
      const narrowSearchWrap = findById(narrow, 'components-search-wrap');
      expect(narrowSearchWrap?.calls.some((c) => c.method === 'w_full')).toBe(true);

      // Start on Basics page 2 with a single component open and scrolled down.
      clickNode(wide, 'components-cat-basics');
      let tree = render();
      clickNode(tree, 'components-page-page-2');
      tree = render();
      clickNode(tree, 'components-jump-toggleButton');
      clickNode(render(), 'components-jump-option-button');
      tree = render();
      expect(findById(tree, 'components-entry-button')).not.toBeNull();
      fakeScrollY = 320;
      restoredScrollIndices.length = 0;

      // Activate the Search field and type "flow graph" -> chosen kind (Basics) stays and yields 0 matches,
      // while Canvas & charts shows 1 match and "Show all kinds (1)" is offered.
      const editorSurface = findById(tree, 'components-search-editor');
      expect(editorSurface).not.toBeNull();
      editorSurface?.mouseDown.get('left')?.({}, cx);
      tree = render();
      const searchState = inputMock.created.at(-1);
      expect(searchState).toBeDefined();

      searchState?.set_value('flow graph');
      searchState?.emit('change', {}, cx);
      tree = render();

      // Single-component view was exited; Basics has 0 matches so no-match state + Show all kinds appear.
      const emptyBox = findById(tree, 'components-search-empty');
      expect(emptyBox).not.toBeNull();
      expect(collectText(emptyBox as RecordedNode).join(' ')).toContain(
        'No component matches "flow graph".',
      );
      expect(findById(tree, 'components-search-empty-clear')).not.toBeNull();
      const showAll = findById(tree, 'components-search-show-all');
      expect(showAll).not.toBeNull();
      expect(collectText(showAll as RecordedNode).join(' ')).toContain('Show all kinds (1)');

      // Zero-match kinds are dimmed; Canvas & charts is not dimmed.
      expect(
        lastCallArg(findById(tree, 'components-cat-wrap-basics') as RecordedNode, 'opacity'),
      ).toBe(0.45);
      expect(
        lastCallArg(
          findById(tree, 'components-cat-wrap-canvas-and-charts') as RecordedNode,
          'opacity',
        ),
      ).toBeUndefined();
      expect(collectText(findById(tree, 'components-cat-all') as RecordedNode).join(' ')).toContain(
        'All kinds (1)',
      );

      // "Clear" goes away with its press, so the field gets the keys and one can type on.
      const callsBefore = searchState?.focusCalls ?? 0;
      clickNode(tree, 'components-search-empty-clear');
      tree = render();
      expect(findById(tree, 'components-search-empty-clear')).toBeNull();
      expect(searchState?.focusCalls).toBe(callsBefore + 1);
      expect(searchState?.value()).toBe('');
      searchState?.set_value('flow graph');
      searchState?.emit('change', {}, cx);
      tree = render();

      // Clicking "Show all kinds (1)" reveals Flow Graph in picker and entry list.
      clickNode(tree, 'components-search-show-all');
      expect(host.focusedPartAddress()).toBe('components-search:input');
      tree = render();
      expect(findById(tree, 'components-entry-flow-graph')).not.toBeNull();
      clickNode(tree, 'components-jump-toggleButton');
      expect(findById(render(), 'components-jump-option-flow-graph')).not.toBeNull();
      clickNode(render(), 'components-jump-toggleButton');

      // Re-focus the Search field, then press Escape -> clears the filter and restores
      // pre-search kind (Basics), page (2), selected component (button), and scroll position.
      findById(tree, 'components-search-editor')?.mouseDown.get('left')?.({}, cx);
      tree = render();
      expect(host.handleEscape(cx as never)).toBe(true);
      tree = render();
      const browserState = host
        .use(kitchenSinkBrowserPrimitive, { id: 'components-screen-browser' })
        .api.getState();
      expect(browserState.query).toBe('');
      expect(browserState.category).toBe('basics');
      expect(browserState.selectedId).toBe('button');
      expect(restoredScrollIndices.length).toBeGreaterThanOrEqual(1);

      // Pressing Escape when the Search field is already empty does NOT consume Escape.
      expect(host.handleEscape(cx as never)).toBe(false);

      // Type a no-match query, then clear via the field's own x button.
      searchState?.set_value('zzzz-none');
      searchState?.emit('change', {}, cx);
      tree = render();
      expect(findById(tree, 'components-search-empty')).not.toBeNull();
      expect(findById(tree, 'components-search-show-all')).toBeNull();
      clickNode(tree, 'components-search-clear');
      tree = render();
      expect(findById(tree, 'components-search-empty')).toBeNull();
    } finally {
      host.dispose();
    }
  });

  test('keeps search text when leaving Components for another tab and coming back', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = await drawnComponents(view);
      const searchEditor = findById(root, 'components-search-editor');
      expect(searchEditor).not.toBeNull();
      searchEditor?.mouseDown.get('left')?.({}, cx);
      root = view.render();
      const searchState = inputMock.created.at(-1);
      searchState?.set_value('flow');
      searchState?.emit('change', {}, cx);
      root = view.render();
      expect(findById(root, 'components-entry-flow-graph')).not.toBeNull();

      // Return through Settings and reopen Components.
      clickNode(root, 'nav-universe');
      root = view.render();
      expect(findById(root, 'components-screen-root')).toBeNull();

      clickNode(root, 'nav-settings');
      root = view.render();
      expect(findById(root, 'registered-factories')).not.toBeNull();
      clickNode(root, 'settings-sec-components');
      root = view.render();
      expect(findById(root, 'components-entry-flow-graph')).not.toBeNull();
      expect(searchState?.value()).toBe('flow');
    } finally {
      view.close(cx);
      resetHerdrMock();
    }
  });

  test('Escape empties the search before it closes an example dialog', async () => {
    herdrMock.props = () => ({ demo: true, tab: 'components' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const editor = findById(await drawnComponents(view), 'components-search-editor');
      editor?.mouseDown.get('left')?.({}, cx);
      view.render();
      const field = inputMock.created.at(-1);
      field?.set_value('focused task');
      field?.emit('change', {}, cx);
      view.render().onActions.get('simian-space:escape')?.({}, cx);
      view.render();
      expect(field?.value()).toBe('');

      field?.set_value('focused task');
      field?.emit('change', {}, cx);
      const page = view.render();
      expect(findById(page, 'sink-dialog-config-panel')).not.toBeNull();
      // With the keys elsewhere on the page, the dialog takes Escape as before.
      clickNode(page, 'components-density-regular');
      view.render().onActions.get('simian-space:escape')?.({}, cx);
      expect(findById(view.render(), 'sink-dialog-config-panel')).toBeNull();
      expect(field?.value()).toBe('focused task');
    } finally {
      view.close(cx);
      resetHerdrMock();
    }
  });
});

test('does not draw open anchored popups whose triggers are scrolled out of view on Layers & collections page 1', async () => {
  const { ComponentsController } = await import(
    '../../../../../src/mods/simian-space/runtime/components-controller.ts'
  );
  resetHerdrMock();
  const controller = new ComponentsController();
  controller.init();

  const simulateLayout = (root: RecordedNode, cx: ReturnType<typeof makeFakeContext>): void => {
    findById(root, 'components-screen-root')?.onSizeChange?.({ width: 1120, height: 860 }, cx);
    findById(root, 'components-screen-header')?.onSizeChange?.({ width: 1090, height: 68 }, cx);
    findById(root, 'components-toolbar')?.onSizeChange?.({ width: 1090, height: 32 }, cx);
    findById(root, 'components-pagination')?.onSizeChange?.({ width: 1090, height: 32 }, cx);

    const cardSpecs: ReadonlyArray<{
      readonly id: string;
      readonly headH: number;
      readonly sceneH: number;
    }> = [
      { id: 'table', headH: 64, sceneH: 720 },
      { id: 'popover', headH: 64, sceneH: 150 },
      { id: 'hover-card', headH: 64, sceneH: 160 },
      { id: 'dialog', headH: 64, sceneH: 240 },
    ];
    for (const card of cardSpecs) {
      findById(root, `components-entry-header-${card.id}`)?.onSizeChange?.(
        { width: 1090, height: card.headH },
        cx,
      );
      findById(root, `components-footer-${card.id}`)?.onSizeChange?.(
        { width: 1090, height: 52 },
        cx,
      );
      const entry = KIT_CATALOGUE.find((item) => item.id === card.id);
      for (const scene of entry?.scenes ?? []) {
        findById(root, `components-scene-head-${scene.id}`)?.onSizeChange?.(
          { width: 1058, height: 42 },
          cx,
        );
        findById(root, `components-scene-${scene.id}`)?.onSizeChange?.(
          { width: 1090, height: card.sceneH },
          cx,
        );
      }
    }
  };

  try {
    scrollMock.offsetY = 0;
    scrollMock.viewportHeight = 860;
    scrollMock.contentHeight = 3100;

    // Switch to Layers & collections (page 1: Table, Popover, Hover Card, Dialog) and expand Popover in place.
    const initialTree = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    clickNode(initialTree, 'components-cat-layers-and-collections');
    const afterCategory = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    clickNode(afterCategory, 'components-examples-popover');

    let notified = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notified += 1;
      },
    };
    const frame0 = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    simulateLayout(frame0, cx);
    expect(notified).toBeGreaterThan(0);

    // At scroll top (offsetY = 0), Table fills the viewport; Popover and Hover Card anchors are below 860px.
    const atTop = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    expect(findById(atTop, 'sink-popover-summary-trigger')).not.toBeNull();
    expect(findById(atTop, 'sink-popover-guarded-trigger')).not.toBeNull();
    expect(findById(atTop, 'sink-hover-card-subject-trigger')).not.toBeNull();
    expect(findById(atTop, 'sink-popover-summary-surface')).toBeNull();
    expect(findById(atTop, 'sink-popover-guarded-surface')).toBeNull();
    expect(findById(atTop, 'sink-hover-card-subject-surface')).toBeNull();

    // Scroll down so Popover and Hover Card enter the viewport -> notify fires and surfaces draw.
    notified = 0;
    scrollMock.offsetY = 1040;
    expect(controller.syncScroll(cx as never)).toBe(true);
    expect(notified).toBe(1);

    const inMiddle = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    simulateLayout(inMiddle, cx);
    expect(findById(inMiddle, 'sink-popover-summary-surface')).not.toBeNull();
    expect(findById(inMiddle, 'sink-popover-guarded-surface')).not.toBeNull();
    expect(findById(inMiddle, 'sink-hover-card-subject-surface')).not.toBeNull();

    // Scroll past Popover and Hover Card to Dialog at the bottom -> surfaces hide again.
    notified = 0;
    scrollMock.offsetY = 2300;
    expect(controller.syncScroll(cx as never)).toBe(true);
    expect(notified).toBe(1);

    const atBottom = controller.renderCanvas(false, 1280) as unknown as RecordedNode;
    expect(findById(atBottom, 'sink-popover-summary-surface')).toBeNull();
    expect(findById(atBottom, 'sink-popover-guarded-surface')).toBeNull();
    expect(findById(atBottom, 'sink-hover-card-subject-surface')).toBeNull();
  } finally {
    controller.close();
    resetHerdrMock();
  }
});

test('Space extends only this catalogue, re-homes galactic-backdrop into Space, and honors motion and visibility', async () => {
  const { spaceEntries, withSpaceCatalogue } = await import(
    '../../../../../src/mods/simian-space/views/components/space.ts'
  );
  let meter = false;
  const turns: number[] = [];
  const worlds = {
    lookup: (_body: unknown, visible: boolean, size: number) => {
      if (visible) turns.push(size);
      return { path: 'test.svg' };
    },
  };
  const meterApi = {
    isFpsHudEnabled: () => meter,
    setFpsHudEnabled: (value: boolean) => {
      meter = value;
    },
  };
  const entries = spaceEntries(worlds, meterApi);
  const fullSpaceCatalogue = withSpaceCatalogue(KIT_CATALOGUE, worlds, meterApi);
  const spaceIndex = getCatalogueIndex(fullSpaceCatalogue);
  expect(spaceIndex.categoryCounts['custom:Space']).toBe(4);
  expect(spaceIndex.entriesByCategory['custom:Space']?.map((e) => e.id)).toContain(
    'galactic-backdrop',
  );
  expect(spaceIndex.entriesByCategory['canvas-and-charts'].map((e) => e.id)).not.toContain(
    'galactic-backdrop',
  );
  const index = getCatalogueIndex([...KIT_CATALOGUE, ...entries]);
  expect(index.categoryCounts['custom:Space']).toBe(3);
  expect(
    searchCatalogueIndex(index, 'cloud cover', 'custom:Space').activeMatches.map((e) => e.id),
  ).toContain('planet');
  expect(getCatalogueIndex(KIT_CATALOGUE).populatedCategories).not.toContain('custom:Space');
  const host = createKitHost();
  try {
    const draw = (reducedMotion = false, anchorVisible = true) =>
      entries[0]?.scenes[0]?.render({
        host,
        reducedMotion,
        anchorVisible,
      }) as unknown as RecordedNode;
    clickNode(draw(), 'space-times');
    expect(meter).toBe(true);
    clickNode(draw(), 'space-turn');
    draw(true);
    draw(false, false);
    expect(turns).toEqual([]);
    draw();
    expect(turns).toEqual([256]);
    const orbits = entries
      .find((e) => e.id === 'moons')
      ?.scenes[0]?.render({
        host,
        canvasWidth: 360,
        reducedMotion: true,
      }) as unknown as RecordedNode;
    expect(collectText(orbits)).toEqual(
      expect.arrayContaining(['1 helper', '2 helpers', '4 helpers']),
    );
  } finally {
    host.dispose();
  }
});
