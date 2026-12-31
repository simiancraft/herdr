import { describe, expect, test } from 'bun:test';
import type { CommandItem } from '../../../../src/lib/simian-herdr-ui/components/command/command.ts';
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
const { commandPrimitive, createCommandController, filterCommandItems, renderCommand } =
  await import('../../../../src/lib/simian-herdr-ui/components/command/command.ts');
const { COMMAND_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/command/scene.ts'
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
  roleOfNode,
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

function makeSampleCommands(executed: string[]): readonly CommandItem[] {
  return [
    {
      id: 'nav-switcher',
      label: 'Open Quick Switcher',
      group: 'Navigation',
      description: 'Jump to any active panel',
      glyph: '⌘',
      keywords: ['jump', 'palette'],
      shortcutKeys: ['Ctrl', 'K'],
      shortcutJoiner: '+',
      onSelect: (id) => executed.push(`item:${id}`),
    },
    {
      id: 'nav-disabled',
      label: 'Lock Navigation',
      group: 'Navigation',
      description: 'Unavailable in read-only mode',
      keywords: ['jump', 'locked'],
      disabled: true,
      onSelect: (id) => executed.push(`item:${id}`),
    },
    {
      id: 'telemetry-refresh',
      label: 'Refresh Telemetry',
      group: 'Telemetry',
      description: 'Poll frame metrics and latency',
      glyph: '↻',
      keywords: ['metrics', 'diagnostics'],
      shortcutKeys: ['Shift', 'R'],
      shortcutJoiner: '+',
      onSelect: (id) => executed.push(`item:${id}`),
    },
    {
      id: 'workspace-units',
      label: 'Go to Units',
      group: 'Workspace',
      description: 'Open unit roster view',
      glyph: '→',
      keywords: ['roster', 'fleet'],
      shortcutKeys: ['G', 'U'],
      shortcutJoiner: 'then',
      onSelect: (id) => executed.push(`item:${id}`),
    },
  ];
}

describe('components/command', () => {
  test('filterCommandItems matches case-insensitively across label, group, description, and keywords', () => {
    const items = makeSampleCommands([]);

    expect(filterCommandItems(items, '').map((i) => i.id)).toEqual([
      'nav-switcher',
      'nav-disabled',
      'telemetry-refresh',
      'workspace-units',
    ]);
    expect(filterCommandItems(items, 'SWITCHER').map((i) => i.id)).toEqual(['nav-switcher']);
    expect(filterCommandItems(items, 'telemetry').map((i) => i.id)).toEqual(['telemetry-refresh']);
    expect(filterCommandItems(items, 'latency').map((i) => i.id)).toEqual(['telemetry-refresh']);
    expect(filterCommandItems(items, 'fleet').map((i) => i.id)).toEqual(['workspace-units']);
    expect(filterCommandItems(items, 'navigation jump').map((i) => i.id)).toEqual([
      'nav-switcher',
      'nav-disabled',
    ]);
    expect(filterCommandItems(items, 'no-such-command')).toEqual([]);
  });

  test('supports combobox ARIA wiring, ArrowDown, ArrowUp, Home, and End skipping disabled items, and Enter or click execution', () => {
    const executed: string[] = [];
    const controller = createCommandController();
    const items = makeSampleCommands(executed);

    const view = mountKit((ctx) =>
      renderCommand(ctx, {
        id: 'cmd-main',
        items,
        controller,
        showExecutionReadout: true,
        onSelect: (id) => executed.push(`root:${id}`),
      }),
    );

    try {
      expect(commandPrimitive.definitionName).toBe('command');

      const input = requireNode(view.root(), 'cmd-main-input');
      expect(roleOfNode(input)).toBe('combobox');
      expect(gpuiRoleOfNode(input)).toBe('combo_box');
      expect(attrOfNode(input, 'aria-expanded')).toBe('true');
      expect(attrOfNode(input, 'aria-autocomplete')).toBe('list');
      expect(attrOfNode(input, 'aria-controls')).toBe('cmd-main-list');
      expect(attrOfNode(input, 'aria-activedescendant')).toBe('cmd-main-item-nav-switcher');

      const list = requireNode(view.root(), 'cmd-main-list');
      expect(roleOfNode(list)).toBe('listbox');
      expect(attrOfNode(list, 'aria-label')).toBe('Available commands');
      expect(findNodesByRole(view.root(), ['option']).length).toBe(4);
      expect(findNodesBySlot(view.root(), 'command-groupLabel').length).toBe(3);

      // Composes renderKeyboardHint for trailing shortcut keycaps and joiners.
      expect(findNodesBySlot(view.root(), 'command-itemShortcut').length).toBe(3);
      expect(findNodesBySlot(view.root(), 'keyboard-hint-keycap').length).toBe(6);
      expect(collectNodeText(view.root())).toContain('then');

      // ArrowDown skips disabled nav-disabled and lands on telemetry-refresh.
      view.focus('cmd-main-input');
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getActiveId())).toBe('telemetry-refresh');
      expect(attrOfNode(requireNode(view.root(), 'cmd-main-input'), 'aria-activedescendant')).toBe(
        'cmd-main-item-telemetry-refresh',
      );
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-main-item-telemetry-refresh'), 'aria-selected'),
      ).toBe('true');
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-main-item-nav-switcher'), 'aria-selected'),
      ).toBe('false');

      // End jumps to workspace-units, Home jumps back to nav-switcher, ArrowUp wraps to workspace-units.
      view.pressKey('End');
      expect(controller.call((api) => api.getActiveId())).toBe('workspace-units');
      view.pressKey('Home');
      expect(controller.call((api) => api.getActiveId())).toBe('nav-switcher');
      view.pressKey('ArrowUp');
      expect(controller.call((api) => api.getActiveId())).toBe('workspace-units');

      // Enter executes the active command and updates lastExecutedId plus footer readout.
      view.pressKey('Enter');
      expect(controller.call((api) => api.getLastExecutedId())).toBe('workspace-units');
      expect(executed).toEqual(['item:workspace-units', 'root:workspace-units']);
      expect(collectNodeText(requireNode(view.root(), 'cmd-main-footer')).join(' ')).toContain(
        'Go to Units',
      );

      // Clicking a disabled command does nothing.
      view.click('cmd-main-item-nav-disabled');
      expect(executed).toEqual(['item:workspace-units', 'root:workspace-units']);

      // Clicking an enabled command executes both item and palette onSelect callbacks.
      view.click('cmd-main-item-telemetry-refresh');
      expect(controller.call((api) => api.getLastExecutedId())).toBe('telemetry-refresh');
      expect(executed).toEqual([
        'item:workspace-units',
        'root:workspace-units',
        'item:telemetry-refresh',
        'root:telemetry-refresh',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('filters as user types, keeps activeId on first enabled match, omits aria-activedescendant on zero matches, and handles Escape clear then dismiss', () => {
    const executed: string[] = [];
    let dismissCount = 0;
    const controller = createCommandController();

    const view = mountKit((ctx) =>
      renderCommand(ctx, {
        id: 'cmd-filter',
        items: makeSampleCommands(executed),
        controller,
        onDismiss: () => {
          dismissCount += 1;
        },
      }),
    );

    try {
      view.focus('cmd-filter-input');
      // Type "metrics" to narrow to telemetry-refresh via keyword.
      for (const ch of 'metrics') {
        view.pressKey(ch);
      }
      expect(controller.call((api) => api.getFilteredItems())?.map((i) => i.id)).toEqual([
        'telemetry-refresh',
      ]);
      expect(controller.call((api) => api.getActiveId())).toBe('telemetry-refresh');
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-filter-input'), 'aria-activedescendant'),
      ).toBe('cmd-filter-item-telemetry-refresh');
      expect(collectNodeText(requireNode(view.root(), 'cmd-filter-countReadout'))).toEqual([
        '1 / 4',
      ]);
      expect(findNodeById(view.root(), 'cmd-filter-clearButton')).not.toBeNull();

      // Append "zzz" so zero commands match.
      for (const ch of 'zzz') {
        view.pressKey(ch);
      }
      expect(controller.call((api) => api.getFilteredItems())).toEqual([]);
      expect(controller.call((api) => api.getActiveId())).toBeNull();

      const inputOnEmpty = requireNode(view.root(), 'cmd-filter-input');
      expect(attrOfNode(inputOnEmpty, 'aria-controls')).toBe('cmd-filter-list');
      expect(findNodeById(view.root(), 'cmd-filter-list')).not.toBeNull();
      expect(attrOfNode(inputOnEmpty, 'aria-activedescendant')).toBeUndefined();

      const emptyNode = requireNode(view.root(), 'cmd-filter-empty');
      expect(roleOfNode(emptyNode)).toBe('status');
      expect(collectNodeText(emptyNode)).toEqual(['No commands found for "metricszzz"']);

      // First Escape clears the non-empty query without dismissing.
      view.pressKey('Escape');
      expect(dismissCount).toBe(0);
      expect(controller.call((api) => api.getValue())).toBe('');
      expect(controller.call((api) => api.getActiveId())).toBe('nav-switcher');
      expect(findNodeById(view.root(), 'cmd-filter-empty')).toBeNull();
      expect(findNodeById(view.root(), 'cmd-filter-clearButton')).toBeNull();

      // Second Escape on empty query invokes onDismiss.
      view.pressKey('Escape');
      expect(dismissCount).toBe(1);

      // Query matching only a disabled command omits aria-activedescendant and blocks Enter execution.
      for (const ch of 'locked') {
        view.pressKey(ch);
      }
      expect(controller.call((api) => api.getFilteredItems())?.map((i) => i.id)).toEqual([
        'nav-disabled',
      ]);
      expect(controller.call((api) => api.getActiveId())).toBeNull();
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-filter-input'), 'aria-activedescendant'),
      ).toBeUndefined();
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-filter-item-nav-disabled'), 'aria-disabled'),
      ).toBe('true');
      expect(
        attrOfNode(requireNode(view.root(), 'cmd-filter-item-nav-disabled'), 'aria-selected'),
      ).toBe('false');
      view.pressKey('Enter');
      expect(executed).toEqual([]);

      // Clicking clearButton resets query and restores activeId to first enabled item.
      view.click('cmd-filter-clearButton');
      expect(controller.call((api) => api.getValue())).toBe('');
      expect(controller.call((api) => api.getActiveId())).toBe('nav-switcher');
    } finally {
      view.dispose();
    }
  });

  test('never calls InputState.new during render and upgrades lazily on editor click with native focus mode', () => {
    const beforeInputs = inputMock.created.length;
    const executed: string[] = [];

    const view = mountKit((ctx) =>
      renderCommand(ctx, {
        id: 'cmd-lazy',
        items: makeSampleCommands(executed),
        onSelect: (id) => executed.push(`root:${id}`),
      }),
    );

    try {
      expect(inputMock.created.length).toBe(beforeInputs);
      const inputAddr = formatPartAddress('cmd-lazy', 'input', '');
      expect(view.host.getInputState(inputAddr)).toBeUndefined();

      const editor = requireNode(view.root(), 'cmd-lazy-editor');
      const cx = makeFakeContext();
      (editor as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      expect(inputMock.created.length).toBe(beforeInputs + 1);
      const created = view.host.getInputState(inputAddr) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();

      const rerendered = view.rerender();
      expect(findAllNodes(rerendered).some((n) => n.kind === 'Input')).toBe(true);

      created.set_value('fleet');
      created.emit('change', {}, cx);
      created.emit('submit', {}, cx);
      expect(executed).toEqual(['item:workspace-units', 'root:workspace-units']);
    } finally {
      const inputAddr = formatPartAddress('cmd-lazy', 'input', '');
      const created = view.host.getInputState(inputAddr) as unknown as
        | ReturnType<typeof makeFakeInputState>
        | undefined;
      view.dispose();
      expect(created?.isReleased()).toBe(true);
    }
  });

  test('applies neutral command skin tokens for popover frame, active left edge rule, disabled ink, and focus ring', () => {
    const tokens = resolveKitTokens();
    const rootStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'command',
      part: 'root',
    });
    const searchBarFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'command',
      part: 'searchBar',
      states: ['focused'],
    });
    const activeItem = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'command',
      part: 'item',
      states: ['active', 'selected'],
    });
    const disabledItem = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'command',
      part: 'item',
      states: ['disabled'],
    });

    expect(rootStyle.bg).toBe(tokens.colors.popover);
    expect(rootStyle.borderColor).toBe(tokens.colors.edge);
    expect(searchBarFocused.bg).toBe(tokens.colors.plate);
    expect(searchBarFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(activeItem.bg).toBe(tokens.colors.selected);
    expect(activeItem.edgeRules?.left?.width).toBe(tokens.stroke.strong);
    expect(activeItem.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(disabledItem.textColor).toBe(tokens.colors.disabled);
  });

  test('renders every scene in COMMAND_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(COMMAND_CATALOGUE_ENTRY.id).toBe('command');
    expect(COMMAND_CATALOGUE_ENTRY.title).toBe('Command');
    expect(COMMAND_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(COMMAND_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of COMMAND_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
