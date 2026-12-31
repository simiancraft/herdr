import { describe, expect, test } from 'bun:test';
import type {
  ComboboxController,
  ComboboxOption,
  ComboboxRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/combobox/combobox.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import {
  inputMock,
  makeFakeContext,
  type makeFakeInputState,
  mountKit,
  setupKitTestEnv,
} from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { comboboxPrimitive, createComboboxController, renderCombobox } = await import(
  '../../../../src/lib/simian-herdr-ui/components/combobox/combobox.ts'
);
const { COMBOBOX_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/combobox/scene.ts'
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
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const node = findNodeById(root, id);
  if (node === null) {
    throw new Error(`Expected node #${id} to exist in rendered tree`);
  }
  return node;
}

const SAMPLE_OPTIONS: readonly ComboboxOption[] = [
  {
    value: 'aurora-hub',
    label: 'Aurora Hub',
    description: 'Primary orbital command nexus.',
    meta: '8 ms',
    group: 'Core',
  },
  {
    value: 'borealis-relay',
    label: 'Borealis Relay',
    description: 'Northern uplink bridge.',
    meta: '14 ms',
    group: 'Relays',
  },
  {
    value: 'cygnus-relay',
    label: 'Cygnus Relay',
    description: 'Outer downlink repeater.',
    meta: '22 ms',
    group: 'Relays',
  },
  {
    value: 'draco-relay',
    label: 'Draco Relay',
    description: 'Maintenance lockout.',
    meta: 'Offline',
    group: 'Relays',
    disabled: true,
  },
  {
    value: 'vega-dock',
    label: 'Vega Dock',
    description: 'Freight berth.',
    meta: '39 ms',
    group: 'Core',
  },
];

describe('components/combobox', () => {
  test('filters popup options on typed query without overwriting committed value, and commits on ArrowDown plus Enter', () => {
    const controller: ComboboxController = createComboboxController();
    const committedLog: Array<{ value: string | null; reason: string; source: string }> = [];
    const queryLog: string[] = [];

    const view = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-filter',
        ariaLabel: 'Routing destination',
        placeholder: 'Filter destinations...',
        defaultValue: 'aurora-hub',
        controller,
        onValueChange: (val, details) => {
          committedLog.push({ value: val, reason: details.reason, source: details.source });
        },
        onInputValueChange: (query) => {
          queryLog.push(query);
        },
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      expect(comboboxPrimitive.definitionName).toBe('combobox');

      const editorClosed = requireNode(view.root(), 'cb-filter-editor');
      expect(roleOfNode(editorClosed)).toBe('combobox');
      expect(gpuiRoleOfNode(editorClosed)).toBe('combo_box');
      expect(attrOfNode(editorClosed, 'aria-expanded')).toBe('false');
      expect(attrOfNode(editorClosed, 'aria-autocomplete')).toBe('list');
      expect(attrOfNode(editorClosed, 'aria-controls')).toBeUndefined();
      expect(attrOfNode(editorClosed, 'aria-activedescendant')).toBeUndefined();
      expect(findNodeById(view.root(), 'cb-filter-list')).toBeNull();
      expect(collectNodeText(requireNode(view.root(), 'cb-filter-committedReadout'))).toEqual([
        'Chosen: Aurora Hub',
      ]);

      // Typing "REL" opens the popup and filters case-insensitively while keeping committed value untouched.
      view.focus('cb-filter-editor');
      view.pressKey('R');
      view.pressKey('E');
      view.pressKey('L');

      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.getInputValue())).toBe('REL');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(committedLog).toEqual([]);
      expect(queryLog).toEqual(['R', 'RE', 'REL']);
      expect(collectNodeText(requireNode(view.root(), 'cb-filter-committedReadout'))).toEqual([
        'Chosen: Aurora Hub',
      ]);

      const editorOpen = requireNode(view.root(), 'cb-filter-editor');
      expect(attrOfNode(editorOpen, 'aria-expanded')).toBe('true');
      expect(attrOfNode(editorOpen, 'aria-controls')).toBe('cb-filter-list');
      expect(attrOfNode(editorOpen, 'aria-activedescendant')).toBe(
        'cb-filter-option-borealis-relay',
      );

      const listNode = requireNode(view.root(), 'cb-filter-list');
      expect(roleOfNode(listNode)).toBe('listbox');
      expect(gpuiRoleOfNode(listNode)).toBe('list_box');
      expect(findNodesByRole(view.root(), ['option']).length).toBe(3);
      expect(findNodesBySlot(view.root(), 'combobox-groupLabel').length).toBe(1);

      // ArrowDown moves highlight to Cygnus Relay without committing.
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('cygnus-relay');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(
        attrOfNode(requireNode(view.root(), 'cb-filter-editor'), 'aria-activedescendant'),
      ).toBe('cb-filter-option-cygnus-relay');

      // ArrowDown wraps past disabled Draco Relay back to Borealis Relay; End lands on Cygnus Relay.
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('borealis-relay');
      view.pressKey('End');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('cygnus-relay');
      view.pressKey('Home');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('borealis-relay');
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('cygnus-relay');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');

      // Enter commits Cygnus Relay, clears the filter query cleanly, and closes the popup.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('cygnus-relay');
      expect(controller.call((api) => api.getInputValue())).toBe('');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(findNodeById(view.root(), 'cb-filter-list')).toBeNull();
      expect(collectNodeText(requireNode(view.root(), 'cb-filter-committedReadout'))).toEqual([
        'Chosen: Cygnus Relay',
      ]);
      expect(committedLog).toEqual([
        { value: 'cygnus-relay', reason: 'item-key', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders explicit empty status on zero-match query, refuses free-text Enter commit, and reverts query on Escape and outside press', () => {
    const controller = createComboboxController();
    const committedValues: Array<string | null> = [];
    const view = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-empty',
        ariaLabel: 'Station selector',
        defaultValue: 'aurora-hub',
        controller,
        onValueChange: (val) => committedValues.push(val),
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      view.focus('cb-empty-editor');
      view.pressKey('z');
      view.pressKey('z');
      view.pressKey('z');

      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.getInputValue())).toBe('zzz');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');

      const editor = requireNode(view.root(), 'cb-empty-editor');
      expect(attrOfNode(editor, 'aria-expanded')).toBe('true');
      expect(attrOfNode(editor, 'aria-controls')).toBe('cb-empty-list');
      expect(attrOfNode(editor, 'aria-activedescendant')).toBeUndefined();

      const statusNodes = findNodesByRole(view.root(), ['status']);
      expect(statusNodes.length).toBe(1);
      expect(collectNodeText(requireNode(view.root(), 'cb-empty-empty'))).toEqual([
        'No matching options for "zzz"',
      ]);

      // Enter must NOT commit free text when zero options match.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(committedValues).toEqual([]);

      // Escape closes popup, reverts uncommitted query, preserves Aurora Hub, and restores editor focus.
      view.pressKey('Escape');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getInputValue())).toBe('');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(view.focusedId()).toBe('cb-empty-editor');
      expect(collectNodeText(requireNode(view.root(), 'cb-empty-committedReadout'))).toEqual([
        'Chosen: Aurora Hub',
      ]);

      // Outside-press dismissal also closes popup and discards uncommitted query while preserving committed value.
      view.pressKey('v');
      view.pressKey('e');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.getInputValue())).toBe('ve');

      const surface = requireNode(view.root(), 'cb-empty-surface');
      const outHandler = readLastCallArg(surface, 'on_mouse_down_out');
      expect(typeof outHandler).toBe('function');
      (outHandler as (ev: unknown, cx: unknown) => void)({}, makeFakeContext());
      view.rerender();

      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getInputValue())).toBe('');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(committedValues).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('supports pointer option selection, clear button, toggle button, and controlled cancelable updates', () => {
    const controller = createComboboxController();
    const view = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-clear',
        ariaLabel: 'Route picker',
        defaultValue: 'aurora-hub',
        clearable: true,
        controller,
        options: SAMPLE_OPTIONS,
      }),
    );

    try {
      const toggleBtn = requireNode(view.root(), 'cb-clear-toggleButton');
      expect(roleOfNode(toggleBtn)).toBe('button');
      expect(attrOfNode(toggleBtn, 'aria-expanded')).toBe('false');
      expect(collectNodeText(toggleBtn)).toEqual(['▾']);

      view.click('cb-clear-toggleButton');
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(collectNodeText(requireNode(view.root(), 'cb-clear-toggleButton'))).toEqual(['▴']);

      // Committed option carries aria-selected="true" and check mark; unselected active target does not.
      const auroraOpt = requireNode(view.root(), 'cb-clear-option-aurora-hub');
      expect(attrOfNode(auroraOpt, 'aria-selected')).toBe('true');
      expect(getPartMeta(auroraOpt)?.skinStates).toContain('selected');

      // Clicking disabled option does nothing.
      view.click('cb-clear-option-draco-relay');
      expect(controller.call((api) => api.getValue())).toBe('aurora-hub');
      expect(controller.call((api) => api.isOpen())).toBe(true);

      // Clicking enabled option commits and closes popup.
      view.click('cb-clear-option-vega-dock');
      expect(controller.call((api) => api.getValue())).toBe('vega-dock');
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(collectNodeText(requireNode(view.root(), 'cb-clear-committedReadout'))).toEqual([
        'Chosen: Vega Dock',
      ]);

      // Clear button resets committed value to null and hides itself.
      expect(findNodeById(view.root(), 'cb-clear-clearButton')).not.toBeNull();
      view.click('cb-clear-clearButton');
      expect(controller.call((api) => api.getValue())).toBeNull();
      expect(findNodeById(view.root(), 'cb-clear-clearButton')).toBeNull();
      expect(collectNodeText(requireNode(view.root(), 'cb-clear-committedReadout'))).toEqual([
        'Chosen: None',
      ]);
    } finally {
      view.dispose();
    }

    let controlledValue: string | null = 'aurora-hub';
    let blockValue = true;
    const controlledOpts = (): ComboboxRenderOptions => ({
      id: 'cb-ctrl',
      ariaLabel: 'Controlled destination',
      value: controlledValue,
      defaultOpen: true,
      onValueChange: (next, details) => {
        if (blockValue) {
          details.cancel();
          return;
        }
        controlledValue = next;
      },
      options: SAMPLE_OPTIONS,
    });
    const ctrlView = mountKit((ctx) => renderCombobox(ctx, controlledOpts()));
    try {
      ctrlView.click('cb-ctrl-option-vega-dock');
      expect(controlledValue).toBe('aurora-hub');
      blockValue = false;
      ctrlView.click('cb-ctrl-option-vega-dock');
      expect(controlledValue).toBe('vega-dock');
    } finally {
      ctrlView.dispose();
    }
  });

  test('enforces disabled and readOnly guards and upgrades hosted input lazily without calling InputState.new during render', () => {
    const disCtrl = createComboboxController();
    const disView = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-dis',
        ariaLabel: 'Locked route',
        defaultValue: 'aurora-hub',
        disabled: true,
        clearable: true,
        controller: disCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      const ed = requireNode(disView.root(), 'cb-dis-editor');
      expect(attrOfNode(ed, 'aria-disabled')).toBe('true');
      expect(findNodeById(disView.root(), 'cb-dis-clearButton')).toBeNull();
      expect(tabStopInfoOf(requireNode(disView.root(), 'cb-dis-toggleButton'))).toEqual({
        tabIndex: null,
        tabStop: false,
      });
      disView.focus('cb-dis-editor');
      disView.pressKey('r');
      disView.pressKey('ArrowDown');
      disView.click('cb-dis-toggleButton');
      expect(disCtrl.call((api) => api.isOpen())).toBe(false);
      expect(disCtrl.call((api) => api.getInputValue())).toBe('');
      expect(disCtrl.call((api) => api.getValue())).toBe('aurora-hub');
    } finally {
      disView.dispose();
    }

    const roCtrl = createComboboxController();
    const roView = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-ro',
        ariaLabel: 'Read-only route',
        defaultValue: 'aurora-hub',
        readOnly: true,
        clearable: true,
        controller: roCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      const ed = requireNode(roView.root(), 'cb-ro-editor');
      expect(attrOfNode(ed, 'aria-readonly')).toBe('true');
      expect(findNodeById(roView.root(), 'cb-ro-clearButton')).toBeNull();
      roView.focus('cb-ro-editor');
      roView.pressKey('r');
      roView.pressKey('ArrowDown');
      roView.click('cb-ro-toggleButton');
      expect(roCtrl.call((api) => api.isOpen())).toBe(false);
      expect(roCtrl.call((api) => api.getInputValue())).toBe('');
      expect(roCtrl.call((api) => api.getValue())).toBe('aurora-hub');
    } finally {
      roView.dispose();
    }

    const beforeCount = inputMock.created.length;
    const liveCtrl = createComboboxController();
    const liveView = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'cb-live',
        ariaLabel: 'Live editor combobox',
        defaultValue: 'aurora-hub',
        controller: liveCtrl,
        options: SAMPLE_OPTIONS,
      }),
    );
    try {
      expect(inputMock.created.length).toBe(beforeCount);
      expect(getPartMeta(requireNode(liveView.root(), 'cb-live-editor'))?.focusMode).toBe(
        'tab-stop',
      );

      const inputSurface = requireNode(liveView.root(), 'cb-live-input');
      const cx = makeFakeContext();
      (inputSurface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      expect(liveCtrl.call((api) => api.isOpen())).toBe(true);
      liveView.rerender();
      (requireNode(liveView.root(), 'cb-live-input') as unknown as MouseDownNode).mouseDown.get(
        'left',
      )?.({}, cx);
      expect(liveCtrl.call((api) => api.isOpen())).toBe(true);
      const addr = formatPartAddress('cb-live', 'editor', '');
      const created = liveView.host.getInputState(addr) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();

      liveView.rerender();
      expect(getPartMeta(requireNode(liveView.root(), 'cb-live-editor'))?.focusMode).toBe('native');
      expect(findAllNodes(liveView.root()).some((n) => n.kind === 'Input')).toBe(true);

      created.set_value('rel');
      created.emit('change', {}, cx);
      liveView.rerender();
      expect(liveCtrl.call((api) => api.getInputValue())).toBe('rel');
      expect(liveCtrl.call((api) => api.isOpen())).toBe(true);
      expect(liveCtrl.call((api) => api.getValue())).toBe('aurora-hub');

      created.emit('submit', {}, cx);
      liveView.rerender();
      expect(liveCtrl.call((api) => api.getValue())).toBe('borealis-relay');
      expect(liveCtrl.call((api) => api.isOpen())).toBe(false);
    } finally {
      liveView.dispose();
    }
  });

  test('applies distinct neutral skin rules and renders every scene cleanly without duplicate IDs', () => {
    const tokens = resolveKitTokens();
    const selectedOption = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'combobox',
      part: 'option',
      states: ['selected'],
    });
    const activeOption = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'combobox',
      part: 'option',
      states: ['active'],
    });
    const readoutSelected = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'combobox',
      part: 'committedReadout',
      states: ['selected'],
    });
    const focusedControl = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'combobox',
      part: 'control',
      states: ['focused'],
    });

    expect(selectedOption.bg).toBe(tokens.colors.selected);
    expect(selectedOption.edgeRules?.left?.width).toBe(tokens.stroke.strong);
    expect(selectedOption.edgeRules?.left?.color).toBe(tokens.colors.accent);

    expect(activeOption.bg).toBe(tokens.colors.hover);
    expect(activeOption.edgeRules).toBeUndefined();

    expect(readoutSelected.bg).toBe(tokens.colors.selected);
    expect(readoutSelected.borderColor).toBe(tokens.colors.accent);
    expect(focusedControl.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    expect(COMBOBOX_CATALOGUE_ENTRY.id).toBe('combobox');
    expect(COMBOBOX_CATALOGUE_ENTRY.title).toBe('Combobox');
    expect(COMBOBOX_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(COMBOBOX_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of COMBOBOX_CATALOGUE_ENTRY.scenes) {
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
