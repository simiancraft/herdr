import { describe, expect, test } from 'bun:test';
import {
  inputMock,
  makeFakeContext,
  makeFakeInputState,
  mountKit,
  setupKitTestEnv,
} from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { autocompletePrimitive, createAutocompleteController, renderAutocomplete } = await import(
  '../../../../src/lib/simian-herdr-ui/components/autocomplete/autocomplete.ts'
);

import type {
  AutocompleteController,
  AutocompleteSubmitDetails,
  AutocompleteSuggestion,
} from '../../../../src/lib/simian-herdr-ui/components/autocomplete/autocomplete.ts';

const { AUTOCOMPLETE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/autocomplete/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

const SAMPLE_SUGGESTIONS: readonly AutocompleteSuggestion[] = [
  { id: 'suborbital-link', value: 'suborbital-link', label: 'suborbital-link', meta: '41 ms' },
  { id: 'orbital-relay', value: 'orbital-relay', label: 'orbital-relay', meta: '12 ms' },
  {
    id: 'orbit-maintenance',
    value: 'orbit-maintenance',
    label: 'orbit-maintenance',
    meta: 'Offline',
    disabled: true,
  },
  { id: 'orbit-sync', value: 'orbit-sync', label: 'orbit-sync', meta: '18 ms' },
  { id: 'telemetry-hub', value: 'telemetry-hub', label: 'telemetry-hub', meta: '9 ms' },
];

describe('components/autocomplete', () => {
  test('typing updates free-text value, ranks matching suggestions, and exposes combobox ARIA', () => {
    const changes: string[] = [];
    const controller: AutocompleteController = createAutocompleteController();
    const view = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-type',
        ariaLabel: 'Relay endpoint',
        listAriaLabel: 'Relay suggestions',
        placeholder: 'Type relay...',
        suggestions: SAMPLE_SUGGESTIONS,
        controller,
        onValueChange: (next) => changes.push(next),
      }),
    );

    try {
      expect(autocompletePrimitive.definitionName).toBe('autocomplete');

      const editorClosed = findNodeById(view.root(), 'ac-type-editor');
      expect(editorClosed).not.toBeNull();
      if (editorClosed !== null) {
        expect(roleOfNode(editorClosed)).toBe('combobox');
        expect(gpuiRoleOfNode(editorClosed)).toBe('combo_box');
        expect(attrOfNode(editorClosed, 'aria-expanded')).toBe('false');
        expect(attrOfNode(editorClosed, 'aria-autocomplete')).toBe('list');
        expect(attrOfNode(editorClosed, 'aria-controls')).toBeUndefined();
        expect(attrOfNode(editorClosed, 'aria-activedescendant')).toBeUndefined();
      }
      expect(findNodeById(view.root(), 'ac-type-surface')).toBeNull();
      expect(findNodeById(view.root(), 'ac-type-list')).toBeNull();

      view.focus('ac-type-editor');
      view.pressKey('o');
      view.pressKey('r');
      view.pressKey('b');

      expect(changes).toEqual(['o', 'or', 'orb']);
      expect(controller.call((api) => api.getValue())).toBe('orb');

      const editorOpen = findNodeById(view.root(), 'ac-type-editor');
      expect(editorOpen).not.toBeNull();
      if (editorOpen !== null) {
        expect(attrOfNode(editorOpen, 'aria-expanded')).toBe('true');
        expect(attrOfNode(editorOpen, 'aria-controls')).toBe('ac-type-list');
        expect(attrOfNode(editorOpen, 'aria-activedescendant')).toBeUndefined();
      }

      const listNode = findNodeById(view.root(), 'ac-type-list');
      expect(listNode).not.toBeNull();
      if (listNode !== null) {
        expect(roleOfNode(listNode)).toBe('listbox');
        expect(attrOfNode(listNode, 'aria-label')).toBe('Relay suggestions');
      }

      // Prefix matches rank ahead of substring matches; non-matching items are excluded.
      const options = findNodesByRole(view.root(), ['option']);
      expect(options.map((node) => node.idName)).toEqual([
        'ac-type-suggestion-orbital-relay',
        'ac-type-suggestion-orbit-maintenance',
        'ac-type-suggestion-orbit-sync',
        'ac-type-suggestion-suborbital-link',
      ]);
      expect(options.every((node) => attrOfNode(node, 'aria-selected') === 'false')).toBe(true);
      expect(findNodeById(view.root(), 'ac-type-freeTextNotice')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('ArrowDown and ArrowUp skip disabled suggestions and Enter submits the highlighted suggestion', () => {
    const submissions: Array<{ value: string; details: AutocompleteSubmitDetails }> = [];
    const controller = createAutocompleteController();
    const view = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-nav',
        ariaLabel: 'Endpoint',
        defaultValue: 'orb',
        defaultOpen: true,
        suggestions: SAMPLE_SUGGESTIONS,
        controller,
        onSubmit: (value, details) => submissions.push({ value, details }),
      }),
    );

    try {
      view.focus('ac-nav-editor');
      view.pressKey('ArrowDown');

      let editor = findNodeById(view.root(), 'ac-nav-editor');
      expect(editor !== null ? attrOfNode(editor, 'aria-activedescendant') : null).toBe(
        'ac-nav-suggestion-orbital-relay',
      );
      const firstOpt = findNodeById(view.root(), 'ac-nav-suggestion-orbital-relay');
      expect(firstOpt !== null ? attrOfNode(firstOpt, 'aria-selected') : null).toBe('true');

      // Second ArrowDown skips disabled orbit-maintenance and highlights orbit-sync.
      view.pressKey('ArrowDown');
      editor = findNodeById(view.root(), 'ac-nav-editor');
      expect(editor !== null ? attrOfNode(editor, 'aria-activedescendant') : null).toBe(
        'ac-nav-suggestion-orbit-sync',
      );

      // ArrowUp returns to orbital-relay.
      view.pressKey('ArrowUp');
      editor = findNodeById(view.root(), 'ac-nav-editor');
      expect(editor !== null ? attrOfNode(editor, 'aria-activedescendant') : null).toBe(
        'ac-nav-suggestion-orbital-relay',
      );

      // Enter fills value with the highlighted suggestion, closes popup, and submits as suggestion.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('orbital-relay');
      expect(findNodeById(view.root(), 'ac-nav-surface')).toBeNull();
      expect(submissions).toEqual([
        {
          value: 'orbital-relay',
          details: {
            source: 'suggestion',
            suggestion: SAMPLE_SUGGESTIONS[1],
          },
        },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('Enter with zero matches or without a highlighted suggestion submits arbitrary free text intact', () => {
    const submissions: Array<{ value: string; details: AutocompleteSubmitDetails }> = [];
    const controller = createAutocompleteController();
    const view = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-free',
        ariaLabel: 'Probe ID',
        defaultValue: 'orb',
        defaultOpen: true,
        suggestions: SAMPLE_SUGGESTIONS,
        controller,
        onSubmit: (value, details) => submissions.push({ value, details }),
      }),
    );

    try {
      view.focus('ac-free-editor');

      // Pressing Enter while popup is open but NO suggestion is highlighted submits typed free text.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('orb');
      expect(findNodeById(view.root(), 'ac-free-surface')).toBeNull();

      // Replace with completely unmatched free text 'custom-probe-09'.
      view.pressKey('a', { control: true });
      for (const ch of 'custom-probe-09') {
        view.pressKey(ch);
      }

      expect(controller.call((api) => api.getValue())).toBe('custom-probe-09');
      expect(findNodesByRole(view.root(), ['option'])).toEqual([]);

      const notice = findNodeById(view.root(), 'ac-free-freeTextNotice');
      expect(notice).not.toBeNull();
      if (notice !== null) {
        expect(roleOfNode(notice)).toBe('status');
        expect(collectNodeText(notice)).toEqual([
          'Press Enter to use custom value "custom-probe-09"',
        ]);
      }

      const editor = findNodeById(view.root(), 'ac-free-editor');
      expect(editor !== null ? attrOfNode(editor, 'aria-expanded') : null).toBe('true');
      expect(editor !== null ? attrOfNode(editor, 'aria-controls') : null).toBe('ac-free-list');
      expect(editor !== null ? attrOfNode(editor, 'aria-activedescendant') : null).toBeUndefined();

      // Pressing Enter with 0 matches submits arbitrary free text without error or reversion.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('custom-probe-09');
      expect(findNodeById(view.root(), 'ac-free-surface')).toBeNull();
      expect(submissions).toEqual([
        { value: 'orb', details: { source: 'free-text' } },
        { value: 'custom-probe-09', details: { source: 'free-text' } },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('Escape closes popup without reverting free text, clicking a suggestion fills value, and outside press closes popup', () => {
    const selected: string[] = [];
    const controller = createAutocompleteController();
    const view = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-esc',
        ariaLabel: 'Route',
        defaultValue: 'orb',
        defaultOpen: true,
        suggestions: SAMPLE_SUGGESTIONS,
        controller,
        onSuggestionSelect: (item) => selected.push(item.value),
      }),
    );

    try {
      view.focus('ac-esc-editor');
      view.pressKey('x');
      expect(controller.call((api) => api.getValue())).toBe('orbx');
      expect(findNodeById(view.root(), 'ac-esc-surface')).not.toBeNull();

      // Escape closes popup while preserving 'orbx' intact.
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'ac-esc-surface')).toBeNull();
      expect(controller.call((api) => api.getValue())).toBe('orbx');
      expect(view.focusedId()).toBe('ac-esc-editor');

      // Backspace to 'orb' reopens popup; clicking a suggestion fills value and closes popup.
      view.pressKey('Backspace');
      expect(findNodeById(view.root(), 'ac-esc-surface')).not.toBeNull();
      view.click('ac-esc-suggestion-orbit-sync');
      expect(controller.call((api) => api.getValue())).toBe('orbit-sync');
      expect(findNodeById(view.root(), 'ac-esc-surface')).toBeNull();
      expect(selected).toEqual(['orbit-sync']);

      // Outside press closes an open popup while keeping typed value intact.
      controller.call((api) => api.openPopup('imperative'));
      view.rerender();
      const surface = findNodeById(view.root(), 'ac-esc-surface');
      expect(surface).not.toBeNull();
      const outHandler =
        surface !== null ? readLastCallArg(surface, 'on_mouse_down_out') : undefined;
      expect(typeof outHandler).toBe('function');
      (outHandler as (ev: unknown, cx: unknown) => void)({}, makeFakeContext());
      view.rerender();
      expect(findNodeById(view.root(), 'ac-esc-surface')).toBeNull();
      expect(controller.call((api) => api.getValue())).toBe('orbit-sync');
    } finally {
      view.dispose();
    }
  });

  test('clear button clears free text, respects cancelable onValueChange, and enforces disabled and readOnly guards', () => {
    let blockClear = true;
    const clearCtrl = createAutocompleteController();
    const clearView = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-clear',
        ariaLabel: 'Destination',
        defaultValue: 'orb',
        defaultOpen: true,
        clearable: true,
        clearLabel: 'Clear destination',
        suggestions: SAMPLE_SUGGESTIONS,
        controller: clearCtrl,
        onValueChange: (_next, details) => {
          if (blockClear) details.cancel();
        },
      }),
    );

    try {
      const btn = findNodeById(clearView.root(), 'ac-clear-clearButton');
      expect(btn).not.toBeNull();
      if (btn !== null) {
        expect(roleOfNode(btn)).toBe('button');
        expect(attrOfNode(btn, 'aria-label')).toBe('Clear destination');
      }

      clearView.click('ac-clear-clearButton');
      expect(clearCtrl.call((api) => api.getValue())).toBe('orb');

      blockClear = false;
      clearView.click('ac-clear-clearButton');
      expect(clearCtrl.call((api) => api.getValue())).toBe('');
      expect(findNodeById(clearView.root(), 'ac-clear-clearButton')).toBeNull();
      expect(findNodeById(clearView.root(), 'ac-clear-surface')).toBeNull();
    } finally {
      clearView.dispose();
    }

    const roCtrl = createAutocompleteController();
    const roView = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-ro',
        ariaLabel: 'Read only',
        defaultValue: 'locked-channel-02',
        defaultOpen: true,
        readOnly: true,
        clearable: true,
        suggestions: SAMPLE_SUGGESTIONS,
        controller: roCtrl,
      }),
    );
    try {
      const ed = findNodeById(roView.root(), 'ac-ro-editor');
      expect(ed !== null ? attrOfNode(ed, 'aria-readonly') : null).toBe('true');
      expect(findNodeById(roView.root(), 'ac-ro-surface')).toBeNull();
      expect(findNodeById(roView.root(), 'ac-ro-clearButton')).toBeNull();
      roView.focus('ac-ro-editor');
      roView.pressKey('x');
      roView.pressKey('ArrowDown');
      expect(roCtrl.call((api) => api.getValue())).toBe('locked-channel-02');
      expect(findNodeById(roView.root(), 'ac-ro-surface')).toBeNull();
    } finally {
      roView.dispose();
    }

    const disSubmitted: string[] = [];
    const disCtrl = createAutocompleteController();
    const disView = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-dis',
        ariaLabel: 'Disabled',
        defaultValue: 'orbital-relay',
        defaultOpen: true,
        disabled: true,
        clearable: true,
        suggestions: SAMPLE_SUGGESTIONS,
        controller: disCtrl,
        onSubmit: (v) => disSubmitted.push(v),
      }),
    );
    try {
      const ed = findNodeById(disView.root(), 'ac-dis-editor');
      expect(ed !== null ? attrOfNode(ed, 'aria-disabled') : null).toBe('true');
      expect(findNodeById(disView.root(), 'ac-dis-surface')).toBeNull();
      expect(findNodeById(disView.root(), 'ac-dis-clearButton')).toBeNull();
      disView.focus('ac-dis-editor');
      disView.pressKey('x');
      disView.pressKey('ArrowDown');
      disView.pressKey('Enter');
      expect(disCtrl.call((api) => api.getValue())).toBe('orbital-relay');
      expect(disSubmitted).toEqual([]);
    } finally {
      disView.dispose();
    }
  });

  test('never calls InputState.new during render, upgrades lazily on pointer down, and switches focus mode to native with InputState', () => {
    const beforeCount = inputMock.created.length;
    const submitted: Array<{ value: string; source: string }> = [];
    let controlled = 'orb';

    const view = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-live',
        ariaLabel: 'Live autocomplete',
        value: controlled,
        suggestions: SAMPLE_SUGGESTIONS,
        onValueChange: (next) => {
          controlled = next;
        },
        onSubmit: (val, details) => submitted.push({ value: val, source: details.source }),
      }),
    );

    try {
      expect(inputMock.created.length).toBe(beforeCount);
      const edBefore = findNodeById(view.root(), 'ac-live-editor');
      expect(edBefore !== null ? getPartMeta(edBefore)?.focusMode : null).toBe('tab-stop');

      const hosted = findNodeById(view.root(), 'ac-live-hosted-editor');
      expect(hosted).not.toBeNull();
      const cx = makeFakeContext();
      (hosted as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      const addr = formatPartAddress('ac-live', 'editor', '');
      const created = view.host.getInputState(addr) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();

      view.rerender();
      const edAfter = findNodeById(view.root(), 'ac-live-editor');
      expect(edAfter !== null ? getPartMeta(edAfter)?.focusMode : null).toBe('native');
      expect(findAllNodes(view.root()).some((n) => n.kind === 'Input')).toBe(true);

      created.set_value('custom-live-77');
      created.emit('change', {}, cx);
      expect(controlled).toBe('custom-live-77');
      view.rerender();
      expect(findNodeById(view.root(), 'ac-live-freeTextNotice')).not.toBeNull();

      created.emit('submit', {}, cx);
      expect(submitted).toEqual([{ value: 'custom-live-77', source: 'free-text' }]);
    } finally {
      view.dispose();
    }

    const preState = makeFakeInputState({ placeholder: 'Pre' });
    const preBefore = inputMock.created.length;
    const preView = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'ac-pre',
        ariaLabel: 'Pre-allocated',
        defaultValue: 'ready',
        inputState: preState as never,
        suggestions: SAMPLE_SUGGESTIONS,
      }),
    );
    try {
      expect(inputMock.created.length).toBe(preBefore);
      const ed = findNodeById(preView.root(), 'ac-pre-editor');
      expect(ed !== null ? getPartMeta(ed)?.focusMode : null).toBe('native');
    } finally {
      preView.dispose();
    }
  });

  test('applies neutral skin tokens and renders all AUTOCOMPLETE_CATALOGUE_ENTRY scenes cleanly across densities', () => {
    const tokens = resolveKitTokens();
    const highlightedRow = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'autocomplete',
      part: 'suggestion',
      states: ['highlighted'],
    });
    expect(highlightedRow.bg).toBe(tokens.colors.selected);
    expect(highlightedRow.edgeRules?.left?.color).toBe(tokens.colors.accent);

    const focusedControl = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'autocomplete',
      part: 'control',
      states: ['focused'],
    });
    expect(focusedControl.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    expect(AUTOCOMPLETE_CATALOGUE_ENTRY.id).toBe('autocomplete');
    expect(AUTOCOMPLETE_CATALOGUE_ENTRY.title).toBe('Autocomplete');
    expect(AUTOCOMPLETE_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(AUTOCOMPLETE_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of AUTOCOMPLETE_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });
});
