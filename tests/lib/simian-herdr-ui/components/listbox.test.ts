import { describe, expect, test } from 'bun:test';
import type {
  ListboxOption,
  ListboxOptions,
} from '../../../../src/lib/simian-herdr-ui/components/listbox/listbox.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createListboxController, listboxPrimitive, renderListbox } = await import(
  '../../../../src/lib/simian-herdr-ui/components/listbox/listbox.ts'
);
const { LISTBOX_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/listbox/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const node = findNodeById(root, id);
  if (node === null) {
    throw new Error(`Expected node #${id} to exist in rendered tree`);
  }
  return node;
}

const SAMPLE_OPTIONS: readonly ListboxOption[] = [
  {
    value: 'alpha',
    label: 'Alpha Relay',
    description: 'Primary link',
    meta: '10 ms',
    group: 'Core',
  },
  {
    value: 'beta',
    label: 'Beta Dock',
    description: 'Secondary link',
    meta: '20 ms',
    group: 'Core',
  },
  { value: 'gamma', label: 'Gamma Outpost', disabled: true, group: 'Outer' },
  { value: 'delta', label: 'Delta Gate', description: 'Outer link', meta: '35 ms', group: 'Outer' },
];

describe('components/listbox', () => {
  test('passes WAI-ARIA listbox pattern check in single, multiple, and horizontal modes', () => {
    const singleOpts: ListboxOptions = {
      id: 'lb-single-pat',
      ariaLabel: 'Relay sectors',
      defaultSelectedKeys: ['alpha'],
      options: SAMPLE_OPTIONS,
    };
    const singleView = mountKit((ctx) => renderListbox(ctx, singleOpts));
    expect(() => checkPattern(singleView, 'listbox')).not.toThrow();
    singleView.dispose();

    const multiView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-multi-pat',
        ariaLabel: 'Multi sectors',
        mode: 'multiple',
        defaultSelectedKeys: ['alpha', 'delta'],
        options: SAMPLE_OPTIONS,
      }),
    );
    expect(attrOfNode(multiView.root(), 'aria-multiselectable')).toBe('true');
    expect(() => checkPattern(multiView, 'listbox')).not.toThrow();
    multiView.dispose();

    const horizontalView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-horiz-pat',
        ariaLabel: 'Horizontal sectors',
        orientation: 'horizontal',
        defaultSelectedKeys: ['alpha'],
        options: SAMPLE_OPTIONS,
      }),
    );
    expect(attrOfNode(horizontalView.root(), 'aria-orientation')).toBe('horizontal');
    expect(() => checkPattern(horizontalView, 'listbox')).not.toThrow();
    horizontalView.dispose();
  });

  test('moves active keyboard highlight without mutating committed selectedKeys until Enter or Space is pressed', () => {
    const controller = createListboxController();
    const events: Array<{ keys: readonly string[]; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-commit',
        ariaLabel: 'Sectors',
        defaultSelectedKeys: ['alpha'],
        controller,
        onSelectedKeysChange: (keys, details) => {
          events.push({ keys, reason: details.reason, source: details.source });
        },
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      expect(gpuiRoleOfNode(view.root())).toBe('list_box');
      expect(findNodesBySlot(view.root(), 'listbox-groupLabel').length).toBe(2);
      expect(findNodesByRole(view.root(), ['option']).length).toBe(4);

      const alphaInit = requireNode(view.root(), 'lb-commit-option-alpha');
      expect(gpuiRoleOfNode(alphaInit)).toBe('list_box_option');
      expect(attrOfNode(alphaInit, 'aria-selected')).toBe('true');
      expect(attrOfNode(alphaInit, 'aria-posinset')).toBe('1');
      expect(attrOfNode(alphaInit, 'aria-setsize')).toBe('4');

      // ArrowDown moves keyboard focus and active highlight to beta without changing selectedKeys.
      view.focus('lb-commit-option-alpha');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('lb-commit-option-beta');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('beta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha']);
      expect(events).toEqual([]);

      const alphaAfterMove = requireNode(view.root(), 'lb-commit-option-alpha');
      const betaAfterMove = requireNode(view.root(), 'lb-commit-option-beta');
      expect(attrOfNode(alphaAfterMove, 'aria-selected')).toBe('true');
      expect(attrOfNode(betaAfterMove, 'aria-selected')).toBe('false');
      expect(getPartMeta(alphaAfterMove)?.skinStates).toContain('selected');
      expect(getPartMeta(alphaAfterMove)?.skinStates).not.toContain('active');
      expect(getPartMeta(alphaAfterMove)?.skinStates).not.toContain('focused');
      expect(getPartMeta(betaAfterMove)?.skinStates).toContain('active');
      expect(getPartMeta(betaAfterMove)?.skinStates).toContain('focused');
      expect(getPartMeta(betaAfterMove)?.skinStates).not.toContain('selected');

      // ArrowDown skips disabled gamma and moves highlight to delta, still without committing.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('lb-commit-option-delta');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('delta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha']);

      // Pressing Enter commits delta.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['delta']);
      expect(attrOfNode(requireNode(view.root(), 'lb-commit-option-delta'), 'aria-selected')).toBe(
        'true',
      );
      expect(attrOfNode(requireNode(view.root(), 'lb-commit-option-alpha'), 'aria-selected')).toBe(
        'false',
      );

      // Home moves highlight back to alpha without committing, and Space commits alpha.
      view.pressKey('Home');
      expect(view.focusedId()).toBe('lb-commit-option-alpha');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['delta']);
      view.pressKey('Space');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha']);

      // End moves highlight to delta without committing.
      view.pressKey('End');
      expect(view.focusedId()).toBe('lb-commit-option-delta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha']);

      expect(events).toEqual([
        { keys: ['delta'], reason: 'item-key', source: 'keyboard' },
        { keys: ['alpha'], reason: 'item-key', source: 'keyboard' },
      ]);
      expect(listboxPrimitive.definitionName).toBe('listbox');
    } finally {
      view.dispose();
    }
  });

  test('distinguishes selected, active, and focused option visuals unambiguously in neutral skin', () => {
    const tokens = resolveKitTokens();
    const rest = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'listbox',
      part: 'option',
    });
    const selectedOnly = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'listbox',
      part: 'option',
      states: ['selected'],
    });
    const activeFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'listbox',
      part: 'option',
      states: ['active', 'focused'],
    });
    const selectedAndFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'listbox',
      part: 'option',
      states: ['selected', 'active', 'focused'],
    });

    expect(rest.edgeRules).toBeUndefined();
    expect(rest.focusRing).toBeUndefined();

    expect(selectedOnly.bg).toBe(tokens.colors.selected);
    expect(selectedOnly.edgeRules?.left?.width).toBe(tokens.stroke.strong);
    expect(selectedOnly.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(selectedOnly.focusRing).toBeUndefined();

    expect(activeFocused.bg).toBe(tokens.colors.hover);
    expect(activeFocused.edgeRules).toBeUndefined();
    expect(activeFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(activeFocused.focusRing?.inset).toBe(tokens.space.s0);

    expect(selectedAndFocused.bg).toBe(tokens.colors.selectedHover);
    expect(selectedAndFocused.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(selectedAndFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(selectedAndFocused.focusRing?.inset).toBe(tokens.stroke.strong);
  });

  test('supports multiple selection mode, maxSelected, Ctrl+A select-all, controlled mode, and cancelable changes', () => {
    const controller = createListboxController();
    let cancelNext = false;
    const multiView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-multi',
        ariaLabel: 'Feeds',
        mode: 'multiple',
        maxSelected: 2,
        defaultSelectedKeys: ['alpha'],
        controller,
        onSelectedKeysChange: (_keys, details) => {
          if (cancelNext) details.cancel();
        },
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      multiView.click('lb-multi-option-beta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'beta']);

      // Third selection blocked by maxSelected=2.
      multiView.click('lb-multi-option-delta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'beta']);

      // Cancelable callback prevents toggling off beta.
      cancelNext = true;
      multiView.click('lb-multi-option-beta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'beta']);
      cancelNext = false;

      // Toggling off beta then selecting delta succeeds.
      multiView.click('lb-multi-option-beta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha']);
      multiView.click('lb-multi-option-delta');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'delta']);

      // Clicking disabled option gamma does nothing.
      multiView.click('lb-multi-option-gamma');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'delta']);

      controller.call((api) => api.clearSelection());
      multiView.rerender();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual([]);

      // Ctrl+A selects up to maxSelected enabled options.
      multiView.focus('lb-multi-option-alpha');
      multiView.pressKey('a', { control: true });
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['alpha', 'beta']);
    } finally {
      multiView.dispose();
    }

    let controlledKeys: readonly string[] = ['alpha'];
    const controlledView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-ctrl',
        ariaLabel: 'Controlled',
        selectedKeys: controlledKeys,
        onSelectedKeysChange: (next) => {
          controlledKeys = next;
        },
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      controlledView.click('lb-ctrl-option-beta');
      controlledView.rerender();
      expect(controlledKeys).toEqual(['beta']);
      expect(
        attrOfNode(requireNode(controlledView.root(), 'lb-ctrl-option-beta'), 'aria-selected'),
      ).toBe('true');
    } finally {
      controlledView.dispose();
    }
  });

  test('supports typeahead navigation across enabled options without committing selection', () => {
    const controller = createListboxController();
    const view = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-type',
        ariaLabel: 'Commands',
        defaultSelectedKeys: ['archive'],
        controller,
        options: [
          { value: 'archive', label: 'Archive' },
          { value: 'beacon', label: 'Beacon' },
          { value: 'bridge', label: 'Bridge' },
          { value: 'cargo', label: 'Cargo', disabled: true },
          { value: 'cluster', label: 'Cluster' },
        ],
      }),
    );

    try {
      view.focus('lb-type-option-archive');
      view.pressKey('b');
      expect(view.focusedId()).toBe('lb-type-option-beacon');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('beacon');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['archive']);

      // Multi-character prefix 'br' narrows to Bridge.
      view.pressKey('r');
      expect(view.focusedId()).toBe('lb-type-option-bridge');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['archive']);

      // Reset buffer and jump with 'c' skips disabled Cargo and lands on Cluster.
      controller.call((api) => api.resetTypeahead());
      view.pressKey('c');
      expect(view.focusedId()).toBe('lb-type-option-cluster');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['archive']);

      // Enter commits Cluster.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['cluster']);
    } finally {
      view.dispose();
    }
  });

  test('enforces readOnly, disabled, and empty state behavior', () => {
    const roChanges: Array<readonly string[]> = [];
    const roView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-ro',
        ariaLabelledBy: 'external-heading',
        readOnly: true,
        defaultSelectedKeys: ['alpha'],
        onSelectedKeysChange: (keys) => roChanges.push(keys),
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      expect(attrOfNode(roView.root(), 'aria-readonly')).toBe('true');
      expect(attrOfNode(roView.root(), 'aria-labelledby')).toBe('external-heading');

      // In readOnly mode, arrows still move focus for inspection, but Enter, Space, and click do not mutate selection.
      roView.focus('lb-ro-option-alpha');
      roView.pressKey('ArrowDown');
      expect(roView.focusedId()).toBe('lb-ro-option-beta');
      roView.pressKey('Enter');
      roView.pressKey('Space');
      roView.click('lb-ro-option-beta');
      expect(attrOfNode(requireNode(roView.root(), 'lb-ro-option-alpha'), 'aria-selected')).toBe(
        'true',
      );
      expect(attrOfNode(requireNode(roView.root(), 'lb-ro-option-beta'), 'aria-selected')).toBe(
        'false',
      );
      expect(roChanges).toEqual([]);
    } finally {
      roView.dispose();
    }

    const disCtrl = createListboxController();
    const disView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-dis',
        ariaLabel: 'Disabled listbox',
        disabled: true,
        defaultSelectedKeys: ['alpha'],
        controller: disCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      expect(attrOfNode(disView.root(), 'aria-disabled')).toBe('true');
      expect(disView.tabStops().length).toBe(0);
      expect(tabStopInfoOf(requireNode(disView.root(), 'lb-dis-option-alpha'))).toEqual({
        tabIndex: -1,
        tabStop: false,
      });
      disView.click('lb-dis-option-beta');
      disCtrl.call((api) => api.selectKey('beta'));
      disView.rerender();
      expect(disCtrl.call((api) => api.getSelectedKeys())).toEqual(['alpha']);
    } finally {
      disView.dispose();
    }

    const emptyView = mountKit((ctx) =>
      renderListbox(ctx, {
        id: 'lb-empty',
        ariaLabel: 'Empty results',
        options: [],
        emptyLabel: 'Nothing matched your filter.',
      }),
    );
    try {
      const statusNodes = findNodesByRole(emptyView.root(), ['status']);
      expect(statusNodes.length).toBe(1);
      expect(collectNodeText(emptyView.root()).join(' ')).toContain('Nothing matched your filter.');
    } finally {
      emptyView.dispose();
    }
  });

  test('renders every scene in LISTBOX_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(LISTBOX_CATALOGUE_ENTRY.id).toBe('listbox');
    expect(LISTBOX_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(LISTBOX_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of LISTBOX_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
