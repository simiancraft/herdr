import { describe, expect, test } from 'bun:test';
import {
  inputMock,
  makeFakeContext,
  type makeFakeInputState,
  mountKit,
  setupKitTestEnv,
} from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { renderSearch, searchPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/search/search.ts'
);
const { SEARCH_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/search/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

describe('components/search', () => {
  test('supports headless typing, Enter submit, Escape clear with reason, and keyboard-hint shortcut toggling', () => {
    const changes: Array<{ value: string; reason: string; source: string }> = [];
    const submitted: string[] = [];

    const view = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'roster-search',
        placeholder: 'Filter roster...',
        shortcutKeys: ['/'],
        onValueChange: (value, details) => {
          changes.push({ value, reason: details.reason, source: details.source });
        },
        onSubmit: (query) => {
          submitted.push(query);
        },
      }),
    );

    try {
      expect(searchPrimitive.definitionName).toBe('search');
      expect(roleOfNode(view.root())).toBe('search');

      const inputNode = findNodeById(view.root(), 'roster-search-input');
      expect(inputNode).not.toBeNull();
      if (inputNode === null) return;
      expect(roleOfNode(inputNode)).toBe('searchbox');
      expect(attrOfNode(inputNode, 'aria-label')).toBe('Search');
      expect(attrOfNode(inputNode, 'aria-placeholder')).toBe('Filter roster...');

      // Empty query renders shortcut hint via renderKeyboardHint and hides clear button.
      expect(findNodesBySlot(view.root(), 'search-shortcut').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'keyboard-hint-keycap').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'search-clear').length).toBe(0);
      expect(collectNodeText(view.root())).toContain('/');

      view.focus('roster-search-input');
      view.pressKey('a');
      view.pressKey('p');
      view.pressKey('i');

      expect(collectNodeText(view.root())).toContain('api');
      expect(findNodesBySlot(view.root(), 'search-clear').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'search-shortcut').length).toBe(0);

      view.pressKey('Enter');
      expect(submitted).toEqual(['api']);

      view.pressKey('Escape');
      expect(changes[changes.length - 1]).toEqual({
        value: '',
        reason: 'clear',
        source: 'keyboard',
      });
      expect(findNodesBySlot(view.root(), 'search-clear').length).toBe(0);
      expect(findNodesBySlot(view.root(), 'search-shortcut').length).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('clears query on clear button click and keyboard activation, and hides clear when disabled or readOnly', () => {
    const reasons: string[] = [];
    const view = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'lane-search',
        defaultValue: 'active',
        shortcutKeys: ['Ctrl', 'K'],
        shortcutJoiner: '+',
        onValueChange: (_val, details) => {
          reasons.push(`${details.reason}:${details.source}`);
        },
      }),
    );

    try {
      const clearBtn = findNodeById(view.root(), 'lane-search-clear');
      expect(clearBtn).not.toBeNull();
      if (clearBtn === null) return;
      expect(roleOfNode(clearBtn)).toBe('button');
      expect(attrOfNode(clearBtn, 'aria-label')).toBe('Clear search');

      view.click('lane-search-clear');
      expect(reasons).toEqual(['clear:pointer']);
      expect(findNodeById(view.root(), 'lane-search-clear')).toBeNull();
      expect(findNodesBySlot(view.root(), 'keyboard-hint-keycap').length).toBe(2);

      // Re-type and activate clear button via keyboard Space.
      view.focus('lane-search-input');
      view.pressKey('z');
      expect(findNodeById(view.root(), 'lane-search-clear')).not.toBeNull();
      view.focus('lane-search-clear');
      view.pressKey('Space');
      expect(reasons[reasons.length - 1]).toBe('clear:keyboard');
      expect(findNodeById(view.root(), 'lane-search-clear')).toBeNull();
    } finally {
      view.dispose();
    }

    const disabledView = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'dis-search',
        defaultValue: 'locked',
        disabled: true,
      }),
    );
    expect(findNodesBySlot(disabledView.root(), 'search-clear').length).toBe(0);
    expect(disabledView.tabStops().length).toBe(0);
    disabledView.dispose();

    const roView = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'ro-search',
        defaultValue: 'readonly',
        readOnly: true,
      }),
    );
    expect(findNodesBySlot(roView.root(), 'search-clear').length).toBe(0);
    const roInput = findNodeById(roView.root(), 'ro-search-input');
    expect(roInput !== null && attrOfNode(roInput, 'aria-readonly')).toBe('true');
    roView.dispose();
  });

  test('renders resultCount readouts, pending spinner with aria-busy, accent icon tint, and density heights', () => {
    const tokens = resolveKitTokens();

    const activeView = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'count-search',
        defaultValue: 'node',
        resultCount: 12,
        pending: true,
        density: 'compact',
      }),
    );

    try {
      const countNode = findNodeById(activeView.root(), 'count-search-count');
      expect(countNode).not.toBeNull();
      expect(countNode !== null ? collectNodeText(countNode) : []).toEqual(['12 matches']);

      const spinnerNode = findNodeById(activeView.root(), 'count-search-spinner');
      expect(spinnerNode).not.toBeNull();
      const inputNode = findNodeById(activeView.root(), 'count-search-input');
      expect(inputNode !== null && attrOfNode(inputNode, 'aria-busy')).toBe('true');
      expect(attrOfNode(activeView.root(), 'aria-busy')).toBe('true');

      const iconNode = findNodeById(activeView.root(), 'count-search-icon');
      expect(iconNode !== null && readLastCallArg(iconNode, 'text_color')).toBe(
        tokens.colors.accent,
      );
      expect(readLastCallArg(activeView.root(), 'h')).toBe(tokens.density.compact.hitH);
    } finally {
      activeView.dispose();
    }

    const zeroView = mountKit(
      (ctx) =>
        renderSearch(ctx, {
          id: 'zero-search',
          defaultValue: 'none',
          resultCount: 0,
          pending: true,
          density: 'regular',
        }),
      { reducedMotion: true },
    );

    try {
      const zeroCount = findNodeById(zeroView.root(), 'zero-search-count');
      expect(zeroCount !== null ? collectNodeText(zeroCount) : []).toEqual(['0 matches']);
      expect(zeroCount !== null && attrOfNode(zeroCount, 'data-zero-matches')).toBe('');
      const spinner = findNodeById(zeroView.root(), 'zero-search-spinner');
      expect(spinner !== null ? collectNodeText(spinner) : []).toEqual(['…']);
      expect(readLastCallArg(zeroView.root(), 'h')).toBe(tokens.density.regular.hitH);
    } finally {
      zeroView.dispose();
    }
  });

  test('never calls InputState.new during render and upgrades lazily on editor click', () => {
    const beforeInputs = inputMock.created.length;
    const submitted: string[] = [];

    const view = mountKit((ctx) =>
      renderSearch(ctx, {
        id: 'lazy-search',
        defaultValue: 'alpha',
        placeholder: 'Find...',
        onSubmit: (q) => {
          submitted.push(q);
        },
      }),
    );

    try {
      // Initial render uses token-styled preview without allocating native InputState.
      expect(inputMock.created.length).toBe(beforeInputs);
      const inputAddress = formatPartAddress('lazy-search', 'input', '');
      expect(view.host.getInputState(inputAddress)).toBeUndefined();

      const editor = findNodeById(view.root(), 'lazy-search-editor');
      expect(editor).not.toBeNull();
      if (editor === null) return;

      const cx = makeFakeContext();
      (editor as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      expect(inputMock.created.length).toBe(beforeInputs + 1);
      const created = view.host.getInputState(inputAddress) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();
      expect(created.value()).toBe('alpha');
      expect(created.focusCalls).toBe(1);

      const rerendered = view.rerender();
      expect(findAllNodes(rerendered).some((n) => n.kind === 'Input')).toBe(true);

      created.set_value('beta');
      created.emit('change', {}, cx);
      created.emit('submit', {}, cx);
      expect(submitted).toEqual(['beta']);
      expect(findNodesByRole(view.rerender(), ['searchbox']).length).toBe(1);
    } finally {
      const addr = formatPartAddress('lazy-search', 'input', '');
      const created = view.host.getInputState(addr) as unknown as
        | ReturnType<typeof makeFakeInputState>
        | undefined;
      view.dispose();
      expect(created?.isReleased()).toBe(true);
    }
  });

  test('renders every scene in SEARCH_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    expect(SEARCH_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(SEARCH_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of SEARCH_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
