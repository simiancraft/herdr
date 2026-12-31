import { describe, expect, test } from 'bun:test';
import type { TabsChangeReason } from '../../../../src/lib/simian-herdr-ui/components/tabs/tabs.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createTabsController, renderTabs, tabsPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tabs/tabs.ts'
);
const { TABS_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tabs/scene.ts'
);
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { attrOfNode, findDuplicateIds, findNodeById, findNodesBySlot, readLastCallArg } =
  await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/tabs', () => {
  test('passes WAI-ARIA tabs pattern check in horizontal, manual, vertical, and keepMounted modes', () => {
    const horizontalAuto = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-auto',
        label: 'Sections',
        defaultValue: 'first',
        items: [
          { value: 'first', label: 'First', content: 'First body' },
          { value: 'mid', label: 'Disabled Middle', content: 'Mid body', disabled: true },
          { value: 'last', label: 'Last', content: 'Last body' },
        ],
      }),
    );
    checkPattern(horizontalAuto, 'tabs');
    horizontalAuto.dispose();

    const horizontalManual = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-manual',
        label: 'Manual sections',
        activationMode: 'manual',
        defaultValue: 'first',
        items: [
          { value: 'first', label: 'First', content: 'First body' },
          { value: 'second', label: 'Second', content: 'Second body' },
          { value: 'third', label: 'Third', content: 'Third body' },
        ],
      }),
    );
    checkPattern(horizontalManual, 'tabs');
    horizontalManual.dispose();

    const verticalView = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-vertical',
        label: 'Vertical sections',
        orientation: 'vertical',
        defaultValue: 'one',
        items: [
          { value: 'one', label: 'One', content: 'Panel one' },
          { value: 'two', label: 'Two', content: 'Panel two' },
          { value: 'three', label: 'Three', content: 'Panel three' },
        ],
      }),
    );
    checkPattern(verticalView, 'tabs');
    verticalView.dispose();

    const keepMountedView = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-keep',
        label: 'Persistent panels',
        keepMounted: true,
        defaultValue: 'a',
        items: [
          { value: 'a', label: 'Tab A', content: 'Panel A' },
          { value: 'b', label: 'Tab B', content: 'Panel B' },
        ],
      }),
    );
    const panelABefore = findNodeById(keepMountedView.root(), 'tabs-keep-panel-a');
    const panelBBefore = findNodeById(keepMountedView.root(), 'tabs-keep-panel-b');
    expect(panelABefore).not.toBeNull();
    expect(panelBBefore).not.toBeNull();
    if (panelABefore !== null && panelBBefore !== null) {
      expect(attrOfNode(panelABefore, 'aria-hidden')).toBeUndefined();
      expect(attrOfNode(panelBBefore, 'aria-hidden')).toBe('true');
    }
    checkPattern(keepMountedView, 'tabs');
    const panelAAfter = findNodeById(keepMountedView.root(), 'tabs-keep-panel-a');
    const panelBAfter = findNodeById(keepMountedView.root(), 'tabs-keep-panel-b');
    expect(panelAAfter).not.toBeNull();
    expect(panelBAfter).not.toBeNull();
    if (panelAAfter !== null && panelBAfter !== null) {
      expect(attrOfNode(panelAAfter, 'aria-hidden')).toBe('true');
      expect(attrOfNode(panelBAfter, 'aria-hidden')).toBeUndefined();
    }
    keepMountedView.dispose();
  });

  test('supports automatic arrow navigation, skips disabled middle tab, and honors Home and End keys', () => {
    const view = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-nav-auto',
        defaultValue: 'first',
        items: [
          { value: 'first', label: 'First', content: 'First body' },
          { value: 'middle', label: 'Middle', content: 'Middle body', disabled: true },
          { value: 'third', label: 'Third', content: 'Third body' },
          { value: 'last', label: 'Last', content: 'Last body' },
        ],
      }),
    );

    try {
      const disabledTab = findNodeById(view.root(), 'tabs-nav-auto-tab-middle');
      expect(disabledTab).not.toBeNull();
      if (disabledTab !== null) {
        expect(attrOfNode(disabledTab, 'aria-disabled')).toBe('true');
        expect(attrOfNode(disabledTab, 'tabindex')).toBe('-1');
      }

      view.focus('tabs-nav-auto-tab-first');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tabs-nav-auto-tab-third');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-third')).not.toBeNull();
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-first')).toBeNull();

      view.pressKey('End');
      expect(view.focusedId()).toBe('tabs-nav-auto-tab-last');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-last')).not.toBeNull();

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tabs-nav-auto-tab-first');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-first')).not.toBeNull();

      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('tabs-nav-auto-tab-last');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-last')).not.toBeNull();

      view.pressKey('Home');
      expect(view.focusedId()).toBe('tabs-nav-auto-tab-first');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-first')).not.toBeNull();

      view.click('tabs-nav-auto-tab-middle');
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-first')).not.toBeNull();
      expect(findNodeById(view.root(), 'tabs-nav-auto-panel-middle')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('in manual activation mode, arrows move focus only and Enter or Space selects the tab', () => {
    const view = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-nav-manual',
        activationMode: 'manual',
        loop: false,
        defaultValue: 'first',
        items: [
          { value: 'first', label: 'First', content: 'First body' },
          { value: 'middle', label: 'Middle', content: 'Middle body', disabled: true },
          { value: 'last', label: 'Last', content: 'Last body' },
        ],
      }),
    );

    try {
      view.focus('tabs-nav-manual-tab-first');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tabs-nav-manual-tab-last');
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-first')).not.toBeNull();
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-last')).toBeNull();

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tabs-nav-manual-tab-last');

      view.pressKey('Space');
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-last')).not.toBeNull();
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-first')).toBeNull();

      view.pressKey('Home');
      expect(view.focusedId()).toBe('tabs-nav-manual-tab-first');
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-last')).not.toBeNull();

      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-first')).not.toBeNull();
      expect(findNodeById(view.root(), 'tabs-nav-manual-panel-last')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports controlled mode, cancelable onValueChange details, and imperative controller', () => {
    let blockChanges = true;
    const events: Array<{ value: string; reason: TabsChangeReason; source: string }> = [];
    const cancelableView = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-cancel',
        defaultValue: 'a',
        onValueChange: (next: string, details: ChangeDetails<TabsChangeReason>) => {
          events.push({ value: next, reason: details.reason, source: details.source });
          if (blockChanges) {
            details.cancel();
          }
        },
        items: [
          { value: 'a', label: 'A', content: 'Body A' },
          { value: 'b', label: 'B', content: 'Body B' },
        ],
      }),
    );

    try {
      cancelableView.click('tabs-cancel-tab-b');
      expect(events).toEqual([{ value: 'b', reason: 'tab-press', source: 'pointer' }]);
      expect(findNodeById(cancelableView.root(), 'tabs-cancel-panel-a')).not.toBeNull();
      expect(findNodeById(cancelableView.root(), 'tabs-cancel-panel-b')).toBeNull();

      blockChanges = false;
      cancelableView.click('tabs-cancel-tab-b');
      expect(findNodeById(cancelableView.root(), 'tabs-cancel-panel-b')).not.toBeNull();
      expect(findNodeById(cancelableView.root(), 'tabs-cancel-panel-a')).toBeNull();
    } finally {
      cancelableView.dispose();
    }

    let controlledValue = 'a';
    let allowParentUpdate = false;
    const controller = createTabsController();
    const controlledView = mountKit((ctx) =>
      renderTabs(ctx, {
        id: 'tabs-ctrl',
        value: controlledValue,
        controller,
        onValueChange: (next: string) => {
          if (allowParentUpdate) {
            controlledValue = next;
          }
        },
        items: [
          { value: 'a', label: 'Alpha', content: 'Alpha body' },
          { value: 'b', label: 'Beta', content: 'Beta body' },
          { value: 'c', label: 'Gamma', content: 'Gamma body' },
        ],
      }),
    );

    try {
      controlledView.click('tabs-ctrl-tab-b');
      controlledView.rerender();
      expect(findNodeById(controlledView.root(), 'tabs-ctrl-panel-a')).not.toBeNull();
      expect(findNodeById(controlledView.root(), 'tabs-ctrl-panel-b')).toBeNull();

      allowParentUpdate = true;
      controller.call((api) => api.select('c'));
      controlledView.rerender();
      expect(controlledValue).toBe('c');
      expect(controller.call((api) => api.value())).toBe('c');
      expect(controller.call((api) => api.isSelected('c'))).toBe(true);
      expect(findNodeById(controlledView.root(), 'tabs-ctrl-panel-c')).not.toBeNull();
      const markers = findNodesBySlot(controlledView.root(), 'tabs-indicator');
      expect(markers.map((node) => readLastCallArg(node, 'opacity'))).toEqual([0, 0, 1]);
      expect(tabsPrimitive.definitionName).toBe('tabs');
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene in TABS_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    for (const scene of TABS_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
