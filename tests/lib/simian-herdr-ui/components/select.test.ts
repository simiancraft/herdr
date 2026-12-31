import { describe, expect, test } from 'bun:test';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type { ListboxOption } from '../../../../src/lib/simian-herdr-ui/components/listbox/listbox.ts';
import type { SelectOptions } from '../../../../src/lib/simian-herdr-ui/components/select/select.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createSelectController, renderSelect, selectPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/select/select.ts'
);
const { SELECT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/select/scene.ts'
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
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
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
  { value: 'alpha', label: 'Alpha Cluster', glyphText: '●', group: 'Core' },
  { value: 'beta', label: 'Beta Cluster', glyphText: '◆', group: 'Core' },
  { value: 'gamma', label: 'Gamma Cluster', glyphText: '○', group: 'Edge', disabled: true },
  { value: 'delta', label: 'Delta Cluster', glyphText: '▲', group: 'Edge' },
];

describe('components/select', () => {
  test('renders collapsed committed value versus placeholder and passes WAI-ARIA listbox pattern when open', () => {
    const placeholderView = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-placeholder',
        ariaLabel: 'Target cluster',
        placeholder: 'Choose cluster',
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      expect(selectPrimitive.definitionName).toBe('select');
      const trigger = requireNode(placeholderView.root(), 'sel-placeholder-trigger');
      expect(roleOfNode(trigger)).toBe('combobox');
      expect(gpuiRoleOfNode(trigger)).toBe('combo_box');
      expect(attrOfNode(trigger, 'aria-haspopup')).toBe('listbox');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('false');
      expect(attrOfNode(trigger, 'aria-controls')).toBeUndefined();
      expect(attrOfNode(trigger, 'data-placeholder')).toBe('');
      expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: 0, tabStop: true });
      expect(collectNodeText(trigger)).toEqual(['Choose cluster', '▾']);
      expect(findNodeById(placeholderView.root(), 'sel-placeholder-surface')).toBeNull();
      expect(findNodeById(placeholderView.root(), 'sel-placeholder-listbox')).toBeNull();
    } finally {
      placeholderView.dispose();
    }

    const openOptions: SelectOptions = {
      id: 'sel-open-apg',
      ariaLabel: 'Target cluster',
      defaultValue: 'alpha',
      defaultOpen: true,
      options: SAMPLE_OPTIONS,
    };
    const openView = mountKit((ctx) => renderSelect(ctx, openOptions));

    try {
      const trigger = requireNode(openView.root(), 'sel-open-apg-trigger');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('true');
      expect(attrOfNode(trigger, 'aria-controls')).toBe('sel-open-apg-listbox');
      expect(collectNodeText(trigger)).toEqual(['●', 'Alpha Cluster', '▴']);
      expect(findNodeById(openView.root(), 'sel-open-apg-listbox')).not.toBeNull();
      expect(() => checkPattern(openView, 'listbox')).not.toThrow();
    } finally {
      openView.dispose();
    }
  });

  test('opens via click, Enter, Space, and ArrowDown, moves highlight without mutating committed value, and commits on Enter or click while restoring trigger focus', () => {
    const controller = createSelectController();
    const values: Array<string | null> = [];
    const openReasons: PopupChangeReason[] = [];
    const returnedTo: string[] = [];

    const view = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-flow',
        ariaLabel: 'Cluster',
        placeholder: 'Select cluster',
        defaultValue: 'alpha',
        controller,
        options: SAMPLE_OPTIONS,
        onValueChange: (val) => values.push(val),
        onOpenChange: (_open, details) => openReasons.push(details.reason),
        onReturnFocus: (targetId) => returnedTo.push(targetId),
      }),
    );

    try {
      const triggerAddress = formatPartAddress('sel-flow', 'trigger', '');

      // Opens on click and closes on second click.
      view.click('sel-flow-trigger');
      expect(findNodeById(view.root(), 'sel-flow-listbox')).not.toBeNull();
      expect(collectNodeText(requireNode(view.root(), 'sel-flow-trigger'))).toEqual([
        '●',
        'Alpha Cluster',
        '▴',
      ]);
      view.click('sel-flow-trigger');
      expect(findNodeById(view.root(), 'sel-flow-listbox')).toBeNull();

      // Opens via Enter, Space, and ArrowDown.
      view.focus('sel-flow-trigger');
      view.pressKey('Enter');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      view.pressKey('Escape');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(view.focusedId()).toBe('sel-flow-trigger');

      view.pressKey('Space');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      view.pressKey('Escape');
      expect(controller.call((api) => api.isOpen())).toBe(false);

      // ArrowDown opens with committed option highlighted, then moves highlight without mutating value.
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.getHighlightedKey())).toBe('alpha');

      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('beta');
      expect(controller.call((api) => api.getValue())).toBe('alpha');
      expect(collectNodeText(requireNode(view.root(), 'sel-flow-trigger'))).toEqual([
        '●',
        'Alpha Cluster',
        '▴',
      ]);
      const betaNode = requireNode(view.root(), 'sel-flow-listbox-option-beta');
      expect(getPartMeta(betaNode)?.skinStates).toContain('active');
      expect(getPartMeta(betaNode)?.skinStates).not.toContain('selected');

      // ArrowDown skips disabled gamma and highlights delta without committing.
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('delta');
      expect(controller.call((api) => api.getValue())).toBe('alpha');

      // Home, End, and open typeahead move highlight without mutating committed value.
      view.pressKey('Home');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('alpha');
      view.pressKey('End');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('delta');
      view.pressKey('b');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('beta');
      expect(controller.call((api) => api.getValue())).toBe('alpha');
      view.pressKey('End');
      expect(values).toEqual([]);

      // Enter commits delta, closes popup, and restores focus to trigger.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('delta');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(view.focusedId()).toBe('sel-flow-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);
      expect(collectNodeText(requireNode(view.root(), 'sel-flow-trigger'))).toEqual([
        '▲',
        'Delta Cluster',
        '▾',
      ]);

      // Opening and pressing Space while focused on a listbox option commits it and restores focus.
      view.pressKey('ArrowDown');
      view.focus('sel-flow-listbox-option-alpha');
      view.pressKey('Space');
      expect(controller.call((api) => api.getValue())).toBe('alpha');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(view.focusedId()).toBe('sel-flow-trigger');

      // Opening and clicking beta commits beta, closes popup, and restores focus to trigger.
      view.click('sel-flow-trigger');
      view.click('sel-flow-listbox-option-beta');
      expect(controller.call((api) => api.getValue())).toBe('beta');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(view.focusedId()).toBe('sel-flow-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);
      expect(collectNodeText(requireNode(view.root(), 'sel-flow-trigger'))).toEqual([
        '◆',
        'Beta Cluster',
        '▾',
      ]);

      // Re-clicking the already-committed option closes popup without changing value.
      view.click('sel-flow-trigger');
      view.click('sel-flow-listbox-option-beta');
      expect(controller.call((api) => api.getValue())).toBe('beta');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(values).toEqual(['delta', 'alpha', 'beta']);
      expect(openReasons).toContain('item-select');
      expect(returnedTo).toContain(triggerAddress);
    } finally {
      view.dispose();
    }
  });

  test('cancels on Escape from trigger or listbox option and dismisses on outside press without changing committed value', () => {
    const controller = createSelectController();
    const values: Array<string | null> = [];
    const view = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-cancel',
        ariaLabel: 'Cluster',
        defaultValue: 'alpha',
        controller,
        options: SAMPLE_OPTIONS,
        onValueChange: (val) => values.push(val),
      }),
    );

    try {
      view.focus('sel-cancel-trigger');
      view.pressKey('ArrowDown');
      view.focus('sel-cancel-listbox-option-alpha');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('sel-cancel-listbox-option-beta');
      expect(controller.call((api) => api.getValue())).toBe('alpha');

      // Escape while focused on an option cancels and restores trigger focus.
      view.pressKey('Escape');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getValue())).toBe('alpha');
      expect(view.focusedId()).toBe('sel-cancel-trigger');

      // Outside press dismisses without mutating committed value.
      view.click('sel-cancel-trigger');
      const surface = requireNode(view.root(), 'sel-cancel-surface');
      const outHandler = readLastCallArg(surface, 'on_mouse_down_out') as
        | ((ev: unknown, cx: unknown) => void)
        | undefined;
      expect(typeof outHandler).toBe('function');
      outHandler?.({}, { ...makeFakeContext(), notify: () => {} });
      view.rerender();
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getValue())).toBe('alpha');
      expect(values).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('supports closed typeahead selection and cycling across enabled options', () => {
    const controller = createSelectController();
    const view = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-typeahead',
        ariaLabel: 'Command',
        placeholder: 'Pick command',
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
      view.focus('sel-typeahead-trigger');
      view.pressKey('b');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getValue())).toBe('beacon');

      // Repeated 'b' cycles to Bridge.
      view.pressKey('b');
      expect(controller.call((api) => api.getValue())).toBe('bridge');

      // Reset buffer and type 'c' skips disabled Cargo and commits Cluster.
      controller.call((api) => api.resetTypeahead());
      view.pressKey('c');
      expect(controller.call((api) => api.getValue())).toBe('cluster');

      // ArrowUp when closed with no value opens highlighting last enabled option.
      controller.call((api) => api.clear());
      view.rerender();
      expect(controller.call((api) => api.getValue())).toBeNull();
      view.pressKey('ArrowUp');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.getHighlightedKey())).toBe('cluster');
    } finally {
      view.dispose();
    }
  });

  test('supports clearable sibling button, invalid alert status, controlled value, and readOnly/disabled guards', () => {
    let controlledVal: string | null = 'alpha';
    const clearableView = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-clearable',
        ariaLabel: 'Channel',
        placeholder: 'None selected',
        value: controlledVal,
        clearable: true,
        invalidMessage: 'Select a valid channel.',
        options: SAMPLE_OPTIONS,
        onValueChange: (next) => {
          controlledVal = next;
        },
      }),
    );

    try {
      const trigger = requireNode(clearableView.root(), 'sel-clearable-trigger');
      const clearBtn = requireNode(clearableView.root(), 'sel-clearable-clear');
      const status = requireNode(clearableView.root(), 'sel-clearable-status');

      expect(attrOfNode(trigger, 'aria-invalid')).toBe('true');
      expect(attrOfNode(trigger, 'aria-describedby')).toBe('sel-clearable-status');
      expect(roleOfNode(clearBtn)).toBe('button');
      expect(collectNodeText(clearBtn)).toEqual(['×']);
      expect(roleOfNode(status)).toBe('alert');
      expect(findNodesByRole(clearableView.root(), ['alert']).length).toBe(1);
      expect(collectNodeText(status)).toEqual(['Select a valid channel.']);

      // Clear button is a sibling to trigger, not nested inside it.
      expect(findNodeById(trigger, 'sel-clearable-clear')).toBeNull();

      clearableView.click('sel-clearable-clear');
      clearableView.rerender();
      expect(controlledVal).toBeNull();
      expect(findNodeById(clearableView.root(), 'sel-clearable-clear')).toBeNull();
      expect(clearableView.focusedId()).toBe('sel-clearable-trigger');
      expect(collectNodeText(requireNode(clearableView.root(), 'sel-clearable-trigger'))).toEqual([
        'None selected',
        '▾',
      ]);
    } finally {
      clearableView.dispose();
    }

    const roCtrl = createSelectController();
    const roView = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-ro',
        ariaLabel: 'Locked cluster',
        defaultValue: 'alpha',
        clearable: true,
        readOnly: true,
        controller: roCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      const trigger = requireNode(roView.root(), 'sel-ro-trigger');
      expect(attrOfNode(trigger, 'aria-readonly')).toBe('true');
      expect(findNodeById(roView.root(), 'sel-ro-clear')).toBeNull();
      roView.click('sel-ro-trigger');
      roView.focus('sel-ro-trigger');
      roView.pressKey('ArrowDown');
      roView.pressKey('Enter');
      roView.pressKey('b');
      expect(roCtrl.call((api) => api.isOpen())).toBe(false);
      expect(roCtrl.call((api) => api.getValue())).toBe('alpha');
    } finally {
      roView.dispose();
    }

    const disCtrl = createSelectController();
    const disView = mountKit((ctx) =>
      renderSelect(ctx, {
        id: 'sel-dis',
        ariaLabel: 'Disabled cluster',
        defaultValue: 'alpha',
        clearable: true,
        disabled: true,
        controller: disCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      const trigger = requireNode(disView.root(), 'sel-dis-trigger');
      expect(attrOfNode(trigger, 'aria-disabled')).toBe('true');
      expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: -1, tabStop: false });
      expect(findNodeById(disView.root(), 'sel-dis-clear')).toBeNull();
      disView.click('sel-dis-trigger');
      expect(disCtrl.call((api) => api.open())).toBe(false);
      expect(disCtrl.call((api) => api.selectValue('beta'))).toBe(false);
      expect(disCtrl.call((api) => api.getValue())).toBe('alpha');
    } finally {
      disView.dispose();
    }
  });

  test('applies neutral skin tokens and renders all SELECT_CATALOGUE_ENTRY scenes cleanly without duplicate IDs', () => {
    const tokens = resolveKitTokens();

    const restTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'select',
      part: 'trigger',
    });
    const openTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'select',
      part: 'trigger',
      states: ['open'],
    });
    const invalidFocusedTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'select',
      part: 'trigger',
      states: ['invalid', 'focused'],
    });
    const placeholderText = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'select',
      part: 'valueText',
      variant: 'placeholder',
    });
    const committedText = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'select',
      part: 'valueText',
      variant: 'value',
    });

    expect(restTrigger.bg).toBe(tokens.colors.well);
    expect(restTrigger.borderColor).toBe(tokens.colors.edge);
    expect(openTrigger.borderColor).toBe(tokens.colors.accent);
    expect(invalidFocusedTrigger.borderColor).toBe(tokens.colors.danger);
    expect(invalidFocusedTrigger.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(invalidFocusedTrigger.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(placeholderText.textColor).toBe(tokens.colors.soft);
    expect(committedText.textColor).toBe(tokens.colors.foreground);

    expect(SELECT_CATALOGUE_ENTRY.id).toBe('select');
    expect(SELECT_CATALOGUE_ENTRY.title).toBe('Select');
    expect(SELECT_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(SELECT_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of SELECT_CATALOGUE_ENTRY.scenes) {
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
