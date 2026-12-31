import { describe, expect, test } from 'bun:test';
import type {
  MenuItem,
  MenuOptions,
} from '../../../../src/lib/simian-herdr-ui/components/menu/menu.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createMenuController, menuPrimitive, renderMenu } = await import(
  '../../../../src/lib/simian-herdr-ui/components/menu/menu.ts'
);
const { MENU_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/menu/scene.ts'
);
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
  isNodeDisabled,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/menu', () => {
  test('passes WAI-ARIA menu pattern check for command actions and mixed checkable and radio items', () => {
    const commandView = mountKit((ctx) =>
      renderMenu(ctx, {
        id: 'menu-apg-cmd',
        ariaLabel: 'Command menu',
        items: [
          { id: 'grp-1', kind: 'label', label: 'Workspace' },
          { id: 'reload', label: 'Reload', shortcutKeys: ['Ctrl', 'R'] },
          { id: 'export', label: 'Export', disabled: true },
          { id: 'sep-1', kind: 'separator' },
          { id: 'delete', label: 'Delete', tone: 'danger' },
        ],
      }),
    );
    try {
      expect(() => checkPattern(commandView, 'menu')).not.toThrow();
      expect(findNodesBySlot(commandView.root(), 'keyboard-hint').length).toBe(1);
    } finally {
      commandView.dispose();
    }

    const mixedView = mountKit((ctx) =>
      renderMenu(ctx, {
        id: 'menu-apg-mixed',
        ariaLabel: 'Mixed menu',
        items: [
          { id: 'open', label: 'Open file' },
          { id: 'wrap', kind: 'checkbox', label: 'Word wrap', checked: true },
          { id: 'locked', kind: 'checkbox', label: 'Locked option', disabled: true },
          { id: 'sep-m', kind: 'separator' },
          { id: 'sort-name', kind: 'radio', groupKey: 'sort', label: 'Name', checked: true },
          { id: 'sort-date', kind: 'radio', groupKey: 'sort', label: 'Date', checked: false },
        ],
      }),
    );
    try {
      expect(() => checkPattern(mixedView, 'menu')).not.toThrow();
      expect(findNodesByRole(mixedView.root(), ['menuitem']).length).toBe(1);
      expect(findNodesByRole(mixedView.root(), ['menuitemcheckbox']).length).toBe(2);
      expect(findNodesByRole(mixedView.root(), ['menuitemradio']).length).toBe(2);
    } finally {
      mixedView.dispose();
    }
  });

  test('roves with ArrowDown, ArrowUp, Home, and End across mixed items while skipping disabled entries', () => {
    const dismissed: string[] = [];
    const items: readonly MenuItem[] = [
      { id: 'first', label: 'First action' },
      { id: 'skip-a', label: 'Unavailable action', disabled: true },
      { id: 'toggle', kind: 'checkbox', label: 'Toggle feature', checked: false },
      { id: 'sep', kind: 'separator' },
      { id: 'lbl', kind: 'label', label: 'Sort' },
      { id: 'skip-r', kind: 'radio', groupKey: 'sort', label: 'Disabled radio', disabled: true },
      { id: 'last', kind: 'radio', groupKey: 'sort', label: 'Last radio', checked: true },
    ];
    const menuOptions: MenuOptions = {
      id: 'menu-nav',
      ariaLabel: 'Navigation menu',
      items,
      onDismiss: (reason) => dismissed.push(reason),
    };

    const view = mountKit((ctx) => renderMenu(ctx, menuOptions));
    try {
      const disabledNode = findNodeById(view.root(), 'menu-nav-item-skip-a');
      expect(disabledNode).not.toBeNull();
      if (disabledNode !== null) {
        expect(attrOfNode(disabledNode, 'aria-disabled')).toBe('true');
        expect(isNodeDisabled(disabledNode)).toBe(true);
        expect(tabStopInfoOf(disabledNode).tabStop).toBe(false);
      }

      view.focus('menu-nav-item-first');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('menu-nav-checkboxItem-toggle');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('menu-nav-radioItem-last');

      // Loops cleanly from last enabled item back to first.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('menu-nav-item-first');

      // Loops backward from first to last enabled item.
      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('menu-nav-radioItem-last');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('menu-nav-item-first');

      view.pressKey('End');
      expect(view.focusedId()).toBe('menu-nav-radioItem-last');

      view.pressKey('Escape');
      expect(dismissed).toEqual(['escape-key']);
    } finally {
      view.dispose();
    }
  });

  test('supports typeahead prefix matching and repeated-letter cycling while skipping disabled items', () => {
    const controller = createMenuController();
    const view = mountKit((ctx) =>
      renderMenu(ctx, {
        id: 'menu-ta',
        ariaLabel: 'Typeahead menu',
        controller,
        items: [
          { id: 'alpha', label: 'Archive' },
          { id: 'reload', label: 'Reload' },
          { id: 'remove-disabled', label: 'Remove', disabled: true },
          { id: 'rename', label: 'Rename' },
          { id: 'reset', label: 'Reset' },
        ],
      }),
    );

    try {
      view.focus('menu-ta-item-alpha');

      // Multi-character prefix jumps directly to Rename.
      view.pressKey('r');
      expect(view.focusedId()).toBe('menu-ta-item-reload');
      view.pressKey('e');
      expect(view.focusedId()).toBe('menu-ta-item-reload');
      view.pressKey('n');
      expect(view.focusedId()).toBe('menu-ta-item-rename');

      // Reset buffer, then test repeated-letter cycling across enabled 'R' items.
      controller.call((api) => api.resetTypeahead());
      view.focus('menu-ta-item-alpha');
      view.pressKey('r');
      expect(view.focusedId()).toBe('menu-ta-item-reload');
      view.pressKey('r');
      expect(view.focusedId()).toBe('menu-ta-item-rename');
      view.pressKey('r');
      expect(view.focusedId()).toBe('menu-ta-item-reset');
      view.pressKey('r');
      expect(view.focusedId()).toBe('menu-ta-item-reload');
    } finally {
      view.dispose();
    }
  });

  test('activates actions, toggles checkboxes, enforces radio mutual exclusion, and guards disabled items', () => {
    const actions: string[] = [];
    const checkedLog: Array<{ id: string; checked: boolean }> = [];
    const itemCallbackLog: string[] = [];
    const controller = createMenuController();

    const view = mountKit((ctx) =>
      renderMenu(ctx, {
        id: 'menu-act',
        ariaLabel: 'Interactive menu',
        controller,
        onAction: (id) => actions.push(id),
        onCheckedChange: (id, checked) => checkedLog.push({ id, checked }),
        items: [
          {
            id: 'run',
            label: 'Run build',
            onAction: (id) => itemCallbackLog.push(`action:${id}`),
          },
          {
            id: 'blocked',
            label: 'Blocked command',
            disabled: true,
            onAction: (id) => itemCallbackLog.push(`blocked:${id}`),
          },
          {
            id: 'wrap',
            kind: 'checkbox',
            label: 'Word wrap',
            checked: false,
            onCheckedChange: (next) => itemCallbackLog.push(`wrap:${next}`),
          },
          {
            id: 'disabled-check',
            kind: 'checkbox',
            label: 'Disabled toggle',
            checked: true,
            disabled: true,
            onCheckedChange: (next) => itemCallbackLog.push(`disabled-check:${next}`),
          },
          { id: 'sort-name', kind: 'radio', groupKey: 'sort', label: 'Name', checked: true },
          { id: 'sort-size', kind: 'radio', groupKey: 'sort', label: 'Size', checked: false },
          { id: 'theme-dark', kind: 'radio', groupKey: 'theme', label: 'Dark', checked: true },
        ],
      }),
    );

    try {
      // Enter and Space activate action items.
      view.focus('menu-act-item-run');
      view.pressKey('Enter');
      view.pressKey('Space');
      expect(actions).toEqual(['run', 'run']);
      expect(itemCallbackLog).toEqual(['action:run', 'action:run']);

      // Disabled action and checkbox never invoke callbacks or mutate state.
      view.click('menu-act-item-blocked');
      view.click('menu-act-checkboxItem-disabled-check');
      expect(controller.call((api) => api.activate('blocked'))).toBe(false);
      expect(controller.call((api) => api.activate('disabled-check'))).toBe(false);
      expect(actions).toEqual(['run', 'run']);
      expect(checkedLog).toEqual([]);

      // Checkbox toggles aria-checked and '✓' indicator via Space and click.
      const wrapBefore = findNodeById(view.root(), 'menu-act-checkboxItem-wrap');
      expect(wrapBefore !== null && attrOfNode(wrapBefore, 'aria-checked')).toBe('false');
      expect(wrapBefore !== null && collectNodeText(wrapBefore).includes('✓')).toBe(false);

      view.focus('menu-act-checkboxItem-wrap');
      view.pressKey('Space');
      const wrapAfterOn = findNodeById(view.root(), 'menu-act-checkboxItem-wrap');
      expect(wrapAfterOn !== null && attrOfNode(wrapAfterOn, 'aria-checked')).toBe('true');
      expect(wrapAfterOn !== null && collectNodeText(wrapAfterOn).includes('✓')).toBe(true);
      expect(controller.call((api) => api.isChecked('wrap'))).toBe(true);

      view.click('menu-act-checkboxItem-wrap');
      const wrapAfterOff = findNodeById(view.root(), 'menu-act-checkboxItem-wrap');
      expect(wrapAfterOff !== null && attrOfNode(wrapAfterOff, 'aria-checked')).toBe('false');

      // Radio selection enforces mutual exclusion within groupKey without disturbing other groups.
      view.focus('menu-act-radioItem-sort-size');
      view.pressKey('Enter');
      const sortName = findNodeById(view.root(), 'menu-act-radioItem-sort-name');
      const sortSize = findNodeById(view.root(), 'menu-act-radioItem-sort-size');
      const themeDark = findNodeById(view.root(), 'menu-act-radioItem-theme-dark');
      expect(sortName !== null && attrOfNode(sortName, 'aria-checked')).toBe('false');
      expect(sortName !== null && collectNodeText(sortName).includes('●')).toBe(false);
      expect(sortSize !== null && attrOfNode(sortSize, 'aria-checked')).toBe('true');
      expect(sortSize !== null && collectNodeText(sortSize).includes('●')).toBe(true);
      expect(themeDark !== null && attrOfNode(themeDark, 'aria-checked')).toBe('true');
      expect(controller.call((api) => api.getRadioValue('sort'))).toBe('sort-size');

      expect(checkedLog).toEqual([
        { id: 'wrap', checked: true },
        { id: 'wrap', checked: false },
        { id: 'sort-size', checked: true },
      ]);
      expect(menuPrimitive.definitionName).toBe('menu');
    } finally {
      view.dispose();
    }
  });

  test('supports controlled checkedIds, controlled radioValues, and ariaLabelledBy', () => {
    let checkedIds: readonly string[] = ['grid'];
    let radioValues: Readonly<Record<string, string>> = { align: 'left' };
    const view = mountKit((ctx) =>
      renderMenu(ctx, {
        id: 'menu-ctrl',
        ariaLabel: 'Layout menu',
        checkedIds,
        onCheckedIdsChange: (next) => {
          checkedIds = next;
        },
        radioValues,
        onRadioValuesChange: (next) => {
          radioValues = next;
        },
        items: [
          { id: 'grid', kind: 'checkbox', label: 'Show grid' },
          { id: 'left', kind: 'radio', groupKey: 'align', label: 'Align left' },
          { id: 'right', kind: 'radio', groupKey: 'align', label: 'Align right' },
        ],
      }),
    );

    try {
      const gridBefore = findNodeById(view.root(), 'menu-ctrl-checkboxItem-grid');
      expect(gridBefore !== null && attrOfNode(gridBefore, 'aria-checked')).toBe('true');

      view.click('menu-ctrl-checkboxItem-grid');
      view.rerender();
      expect(checkedIds).toEqual([]);
      const gridAfter = findNodeById(view.root(), 'menu-ctrl-checkboxItem-grid');
      expect(gridAfter !== null && attrOfNode(gridAfter, 'aria-checked')).toBe('false');

      view.click('menu-ctrl-radioItem-right');
      view.rerender();
      expect(radioValues).toEqual({ align: 'right' });
      const rightAfter = findNodeById(view.root(), 'menu-ctrl-radioItem-right');
      expect(rightAfter !== null && attrOfNode(rightAfter, 'aria-checked')).toBe('true');
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in MENU_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(MENU_CATALOGUE_ENTRY.id).toBe('menu');
    expect(MENU_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(MENU_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of MENU_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
        expect(() => checkPattern(view, 'menu')).not.toThrow();
      } finally {
        view.dispose();
      }
    }
  });
});
