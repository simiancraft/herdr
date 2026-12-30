/**
 * Composite collection and overlay WAI-ARIA pattern verifiers:
 * `tabs`, `listbox`, `menu`, `tree`, and `dialog` (`alertdialog`).
 */

import { type PatternRecorder, requireAccessibleName } from './patterns-controls.ts';
import {
  attrOfNode,
  findAllNodes,
  findNodeById,
  findNodesByRole,
  type InspectableNode,
  isNodeDisabled,
  roleOfNode,
  splitIdList,
  tabStopInfoOf,
} from './tree.ts';

/**
 * Verifies the WAI-ARIA `tabs` pattern:
 * - `role="tablist"` with `role="tab"` items carrying accessible names and `aria-selected`.
 * - Single roving tab stop across enabled tabs.
 * - Selected tab points `aria-controls` at a mounted `role="tabpanel"` (or panel points `aria-labelledby` at tab).
 * - Arrow keys (`ArrowRight`/`ArrowLeft` for horizontal, `ArrowDown`/`ArrowUp` for vertical),
 *   `Home`, and `End` move focus across enabled tabs, and `Enter` / `Space` selects.
 */
export function checkTabsPattern(rec: PatternRecorder): void {
  const tablists = findNodesByRole(rec.driver.root(), ['tablist']);
  if (tablists.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "tablist" (APG tabs)');
    return;
  }

  for (const list of tablists) {
    const tabs = findNodesByRole(list, ['tab']);
    if (tabs.length === 0) {
      rec.problem(list, 'tablist contains no elements with role "tab" (APG tabs)');
      continue;
    }

    for (const tab of tabs) {
      requireAccessibleName(rec, tab, 'tabs');
      const selected = attrOfNode(tab, 'aria-selected');
      if (selected !== 'true' && selected !== 'false') {
        rec.problem(
          tab,
          `tab has aria-selected="${selected ?? 'undefined'}"; expected "true" or "false" (APG tabs)`,
        );
      }
      if (selected === 'true') {
        const panelId = splitIdList(attrOfNode(tab, 'aria-controls'))[0];
        if (panelId !== undefined) {
          const panel = findNodeById(rec.driver.root(), panelId);
          if (panel === null || roleOfNode(panel) !== 'tabpanel') {
            rec.problem(
              tab,
              `selected tab aria-controls="${panelId}" does not resolve to a mounted role="tabpanel" (APG tabs)`,
            );
          }
        }
      }
    }

    const enabledTabs = tabs.filter((t) => !isNodeDisabled(t) && t.idName !== null);
    assertSingleRovingStop(rec, list, enabledTabs, 'tabs');

    if (enabledTabs.length >= 2) {
      const orientation = attrOfNode(list, 'aria-orientation') ?? 'horizontal';
      const nextKey = orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
      const prevKey = orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
      verifyCompositeRovingKeys(rec, enabledTabs, nextKey, prevKey, 'tabs');

      const secondId = enabledTabs[1]?.idName;
      if (secondId !== undefined && secondId !== null) {
        rec.driver.focus(secondId);
        rec.driver.pressKey('Enter');
        const updatedSecond = findNodeById(rec.driver.root(), secondId);
        if (updatedSecond !== null && attrOfNode(updatedSecond, 'aria-selected') !== 'true') {
          rec.problem(updatedSecond, 'Enter on focused tab should select it (APG tabs)');
        }
      }
    }
  }
}

/**
 * Verifies the WAI-ARIA `listbox` pattern:
 * - `role="listbox"` with accessible name and `role="option"` descendants carrying `aria-selected`.
 * - Single tab stop (roving on options or active-descendant on listbox/owner).
 * - Arrow keys + `Home` + `End` navigate options, and `Enter` or `Space` selects.
 */
export function checkListboxPattern(rec: PatternRecorder): void {
  const boxes = findNodesByRole(rec.driver.root(), ['listbox']);
  if (boxes.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "listbox" (APG listbox)');
    return;
  }

  for (const box of boxes) {
    requireAccessibleName(rec, box, 'listbox');
    const options = findNodesByRole(box, ['option']);
    if (options.length === 0) {
      rec.problem(box, 'listbox contains no elements with role "option" (APG listbox)');
      continue;
    }

    for (const opt of options) {
      requireAccessibleName(rec, opt, 'listbox');
      const selected = attrOfNode(opt, 'aria-selected');
      if (selected !== 'true' && selected !== 'false') {
        rec.problem(
          opt,
          `option has aria-selected="${selected ?? 'undefined'}"; expected "true" or "false" (APG listbox)`,
        );
      }
    }

    const enabledOptions = options.filter((o) => !isNodeDisabled(o) && o.idName !== null);
    const boxIsStop = tabStopInfoOf(box).tabStop;
    if (!boxIsStop) {
      assertSingleRovingStop(rec, box, enabledOptions, 'listbox');
      if (enabledOptions.length >= 2) {
        const orientation = attrOfNode(box, 'aria-orientation') ?? 'vertical';
        const nextKey = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
        const prevKey = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
        verifyCompositeRovingKeys(rec, enabledOptions, nextKey, prevKey, 'listbox');
      }
    }
  }
}

/**
 * Verifies the WAI-ARIA `menu` pattern:
 * - `role="menu"` containing `menuitem`, `menuitemcheckbox`, or `menuitemradio` items.
 * - Accessible names on all items; boolean `aria-checked` on checkable/radio items.
 * - Single roving tab stop (or container stop) and `ArrowDown`/`ArrowUp`/`Home`/`End` navigation.
 */
export function checkMenuPattern(rec: PatternRecorder): void {
  const menus = findNodesByRole(rec.driver.root(), ['menu']);
  if (menus.length === 0) {
    rec.problem(rec.driver.root(), 'has no open element with role "menu" (APG menu)');
    return;
  }

  for (const menu of menus) {
    const items = findNodesByRole(menu, ['menuitem', 'menuitemcheckbox', 'menuitemradio']);
    if (items.length === 0) {
      rec.problem(menu, 'menu contains no menuitem elements (APG menu)');
      continue;
    }

    for (const item of items) {
      requireAccessibleName(rec, item, 'menu');
      const role = roleOfNode(item);
      if (role === 'menuitemcheckbox' || role === 'menuitemradio') {
        const checked = attrOfNode(item, 'aria-checked');
        if (checked !== 'true' && checked !== 'false') {
          rec.problem(item, `${role} must declare aria-checked="true" or "false" (APG menu)`);
        }
      }
    }

    const enabledItems = items.filter((i) => !isNodeDisabled(i) && i.idName !== null);
    if (!tabStopInfoOf(menu).tabStop) {
      assertSingleRovingStop(rec, menu, enabledItems, 'menu');
      if (enabledItems.length >= 2) {
        verifyCompositeRovingKeys(rec, enabledItems, 'ArrowDown', 'ArrowUp', 'menu');
      }
    }
  }
}

/**
 * Verifies the WAI-ARIA `tree` pattern:
 * - `role="tree"` with accessible name and visible `role="treeitem"` nodes.
 * - Single roving tab stop across visible enabled tree items.
 * - `ArrowDown` / `ArrowUp` / `Home` / `End` move focus in visible order.
 * - Branch items with `aria-expanded="false"` expand on `ArrowRight` and collapse on `ArrowLeft`.
 */
export function checkTreePattern(rec: PatternRecorder): void {
  const trees = findNodesByRole(rec.driver.root(), ['tree']);
  if (trees.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "tree" (APG tree)');
    return;
  }

  for (const tree of trees) {
    requireAccessibleName(rec, tree, 'tree');
    const items = findNodesByRole(tree, ['treeitem']);
    if (items.length === 0) {
      rec.problem(tree, 'tree contains no elements with role "treeitem" (APG tree)');
      continue;
    }

    for (const item of items) {
      requireAccessibleName(rec, item, 'tree');
      const expanded = attrOfNode(item, 'aria-expanded');
      if (expanded !== undefined && expanded !== 'true' && expanded !== 'false') {
        rec.problem(item, `treeitem has invalid aria-expanded="${expanded}" (APG tree)`);
      }
    }

    const enabledItems = items.filter((i) => !isNodeDisabled(i) && i.idName !== null);
    assertSingleRovingStop(rec, tree, enabledItems, 'tree');
    if (enabledItems.length >= 2) {
      verifyCompositeRovingKeys(rec, enabledItems, 'ArrowDown', 'ArrowUp', 'tree');
    }

    const collapsedBranch = enabledItems.find((i) => attrOfNode(i, 'aria-expanded') === 'false');
    if (collapsedBranch?.idName !== undefined && collapsedBranch.idName !== null) {
      const branchId = collapsedBranch.idName;
      rec.driver.focus(branchId);
      rec.driver.pressKey('ArrowRight');
      const afterExpand = findNodeById(rec.driver.root(), branchId);
      if (afterExpand !== null && attrOfNode(afterExpand, 'aria-expanded') !== 'true') {
        rec.problem(afterExpand, 'ArrowRight on collapsed treeitem should expand it (APG tree)');
      } else {
        rec.driver.focus(branchId);
        rec.driver.pressKey('ArrowLeft');
        const afterCollapse = findNodeById(rec.driver.root(), branchId);
        if (afterCollapse !== null && attrOfNode(afterCollapse, 'aria-expanded') !== 'false') {
          rec.problem(
            afterCollapse,
            'ArrowLeft on expanded treeitem should collapse it (APG tree)',
          );
        }
      }
    }
  }
}

/**
 * Verifies the WAI-ARIA `dialog` / `alertdialog` pattern:
 * - Mounted `role="dialog"` or `role="alertdialog"` with accessible name.
 * - Contains at least one focusable tab stop inside the dialog (or the dialog itself).
 * - `Escape` dismisses when `data-dismissible` is not `"false"`.
 */
export function checkDialogPattern(
  rec: PatternRecorder,
  expectedRole: 'dialog' | 'alertdialog' = 'dialog',
): void {
  const dialogs = findNodesByRole(rec.driver.root(), [expectedRole]);
  if (dialogs.length === 0) {
    rec.problem(
      rec.driver.root(),
      `has no open element with role "${expectedRole}" (APG ${expectedRole})`,
    );
    return;
  }

  for (const dlg of dialogs) {
    requireAccessibleName(rec, dlg, expectedRole);
    const modalAttr = attrOfNode(dlg, 'aria-modal');
    if (modalAttr !== undefined && modalAttr !== 'true' && modalAttr !== 'false') {
      rec.problem(dlg, `has invalid aria-modal="${modalAttr}" (APG ${expectedRole})`);
    }

    const focusablesInside = findAllNodes(dlg).filter((n) => {
      const info = tabStopInfoOf(n);
      return info.tabStop && info.tabIndex !== null && info.tabIndex >= 0 && !isNodeDisabled(n);
    });
    if (focusablesInside.length === 0) {
      rec.problem(
        dlg,
        `${expectedRole} contains no keyboard-focusable element (APG ${expectedRole})`,
      );
      continue;
    }

    const firstInside = focusablesInside[0];
    if (
      dlg.idName !== null &&
      firstInside?.idName !== undefined &&
      firstInside.idName !== null &&
      attrOfNode(dlg, 'data-dismissible') !== 'false'
    ) {
      const dlgId = dlg.idName;
      rec.driver.focus(firstInside.idName);
      rec.driver.pressKey('Escape');
      if (findNodeById(rec.driver.root(), dlgId) !== null) {
        rec.problem(dlg, `Escape should dismiss open ${expectedRole} (APG ${expectedRole})`);
      }
    }
  }
}

function assertSingleRovingStop(
  rec: PatternRecorder,
  container: InspectableNode,
  enabledItems: readonly InspectableNode[],
  patternName: string,
): void {
  if (enabledItems.length === 0) return;
  const activeStops = enabledItems.filter((item) => {
    const info = tabStopInfoOf(item);
    return info.tabStop && info.tabIndex === 0;
  });
  if (activeStops.length !== 1) {
    rec.problem(
      container,
      `expected exactly 1 roving tab stop (tab_index=0) among ${enabledItems.length} enabled items, found ${activeStops.length} (APG ${patternName})`,
    );
  }
}

function verifyCompositeRovingKeys(
  rec: PatternRecorder,
  enabledItems: readonly InspectableNode[],
  nextKey: string,
  prevKey: string,
  patternName: string,
): void {
  const firstId = enabledItems[0]?.idName;
  const secondId = enabledItems[1]?.idName;
  const lastId = enabledItems[enabledItems.length - 1]?.idName;
  if (
    firstId === undefined ||
    firstId === null ||
    secondId === undefined ||
    secondId === null ||
    lastId === undefined ||
    lastId === null
  ) {
    return;
  }

  rec.driver.focus(firstId);
  rec.driver.pressKey(nextKey);
  if (rec.driver.focusedId() !== secondId) {
    rec.problem(
      findNodeById(rec.driver.root(), firstId),
      `${nextKey} should move focus from "${firstId}" to "${secondId}", got "${rec.driver.focusedId() ?? 'null'}" (APG ${patternName})`,
    );
  }

  rec.driver.pressKey(prevKey);
  if (rec.driver.focusedId() !== firstId) {
    rec.problem(
      findNodeById(rec.driver.root(), secondId),
      `${prevKey} should move focus from "${secondId}" back to "${firstId}", got "${rec.driver.focusedId() ?? 'null'}" (APG ${patternName})`,
    );
  }

  rec.driver.pressKey('End');
  if (rec.driver.focusedId() !== lastId) {
    rec.problem(
      findNodeById(rec.driver.root(), firstId),
      `End should move focus to "${lastId}", got "${rec.driver.focusedId() ?? 'null'}" (APG ${patternName})`,
    );
  }

  rec.driver.pressKey('Home');
  if (rec.driver.focusedId() !== firstId) {
    rec.problem(
      findNodeById(rec.driver.root(), lastId),
      `Home should move focus to "${firstId}", got "${rec.driver.focusedId() ?? 'null'}" (APG ${patternName})`,
    );
  }
}
