import { describe, expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createRadioController, radioPrimitive, renderRadio } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radio/radio.ts'
);
const { RADIO_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radio/scene.ts'
);
const {
  attrOfNode,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const node = findNodeById(root, id);
  if (node === null) {
    throw new Error(`Expected node #${id} to exist in rendered tree`);
  }
  return node;
}

describe('components/radio', () => {
  test('retains a native fade on radio-dot and disables it with reduced motion', () => {
    for (const reducedMotion of [true, false]) {
      const view = mountKit(
        (ctx) =>
          renderRadio(ctx, {
            id: 'fade-test',
            items: [
              { value: 'a', label: 'A' },
              { value: 'b', label: 'B' },
            ],
          }),
        { reducedMotion },
      );
      try {
        const marks = findNodesBySlot(view.root(), 'radio-dot');
        expect(marks.length).toBeGreaterThan(0);
        for (const mark of marks) {
          expect(readLastCallArg(mark, 'transition')).toBe(reducedMotion ? undefined : 'opacity');
        }
      } finally {
        view.dispose();
      }
    }
  });

  test('selects via click and Space, ignores Enter, and maintains a single roving tab stop', () => {
    const changes: Array<{ value: string; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-basic',
        ariaLabel: 'Execution profile',
        defaultValue: 'balanced',
        required: true,
        onValueChange: (value, details) => {
          changes.push({ value, reason: details.reason, source: details.source });
        },
        items: [
          { value: 'fast', label: 'Fast', description: 'Lowest latency' },
          { value: 'balanced', label: 'Balanced', description: 'Default trade-off' },
          { value: 'thorough', label: 'Thorough', description: 'Maximum checks' },
        ],
      }),
    );

    try {
      const root = view.root();
      expect(gpuiRoleOfNode(root)).toBe('radio_group');
      expect(attrOfNode(root, 'aria-orientation')).toBe('vertical');
      expect(attrOfNode(root, 'aria-label')).toBe('Execution profile');
      expect(attrOfNode(root, 'aria-required')).toBe('true');

      const radios = findNodesByRole(root, ['radio']);
      expect(radios.length).toBe(3);
      expect(
        findNodesBySlot(root, 'radio-dot').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([0, 1, 0]);

      const fast = requireNode(root, 'rg-basic-item-fast');
      const balanced = requireNode(root, 'rg-basic-item-balanced');
      const thorough = requireNode(root, 'rg-basic-item-thorough');

      expect(gpuiRoleOfNode(balanced)).toBe('radio_button');
      expect(attrOfNode(fast, 'aria-checked')).toBe('false');
      expect(attrOfNode(balanced, 'aria-checked')).toBe('true');
      expect(attrOfNode(thorough, 'aria-checked')).toBe('false');
      expect(attrOfNode(balanced, 'aria-posinset')).toBe('2');
      expect(attrOfNode(balanced, 'aria-setsize')).toBe('3');

      expect(tabStopInfoOf(fast)).toEqual({ tabIndex: -1, tabStop: false });
      expect(tabStopInfoOf(balanced)).toEqual({ tabIndex: 0, tabStop: true });
      expect(tabStopInfoOf(thorough)).toEqual({ tabIndex: -1, tabStop: false });
      expect(view.tabStops().length).toBe(1);

      view.click('rg-basic-item-fast');
      expect(attrOfNode(requireNode(view.root(), 'rg-basic-item-fast'), 'aria-checked')).toBe(
        'true',
      );
      expect(attrOfNode(requireNode(view.root(), 'rg-basic-item-balanced'), 'aria-checked')).toBe(
        'false',
      );
      expect(tabStopInfoOf(requireNode(view.root(), 'rg-basic-item-fast'))).toEqual({
        tabIndex: 0,
        tabStop: true,
      });
      expect(tabStopInfoOf(requireNode(view.root(), 'rg-basic-item-balanced'))).toEqual({
        tabIndex: -1,
        tabStop: false,
      });

      view.focus('rg-basic-item-thorough');
      view.pressKey('Enter');
      expect(attrOfNode(requireNode(view.root(), 'rg-basic-item-thorough'), 'aria-checked')).toBe(
        'false',
      );

      view.pressKey('Space');
      expect(attrOfNode(requireNode(view.root(), 'rg-basic-item-thorough'), 'aria-checked')).toBe(
        'true',
      );
      expect(
        findNodesBySlot(view.root(), 'radio-dot').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([0, 0, 1]);

      // Pressing Space again on an already checked radio keeps it selected without extra events.
      view.pressKey('Space');
      expect(changes).toEqual([
        { value: 'fast', reason: 'item-press', source: 'pointer' },
        { value: 'thorough', reason: 'item-press', source: 'keyboard' },
      ]);
      expect(radioPrimitive.definitionName).toBe('radio');
    } finally {
      view.dispose();
    }
  });

  test('roves focus and selects on all four arrow keys, Home, and End while skipping disabled items', () => {
    const view = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-arrows',
        orientation: 'horizontal',
        defaultValue: 'a',
        items: [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta (Disabled)', disabled: true },
          { value: 'c', label: 'Gamma' },
          { value: 'd', label: 'Delta' },
        ],
      }),
    );

    try {
      expect(attrOfNode(view.root(), 'aria-orientation')).toBe('horizontal');
      const disabledItem = requireNode(view.root(), 'rg-arrows-item-b');
      expect(attrOfNode(disabledItem, 'aria-disabled')).toBe('true');
      expect(tabStopInfoOf(disabledItem)).toEqual({ tabIndex: -1, tabStop: false });

      view.click('rg-arrows-item-b');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-a'), 'aria-checked')).toBe('true');

      view.focus('rg-arrows-item-a');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('rg-arrows-item-c');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-c'), 'aria-checked')).toBe('true');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('rg-arrows-item-d');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-d'), 'aria-checked')).toBe('true');

      // Loops from last enabled item back to first enabled item.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('rg-arrows-item-a');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-a'), 'aria-checked')).toBe('true');

      // Loops backwards from first enabled item to last enabled item.
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('rg-arrows-item-d');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-d'), 'aria-checked')).toBe('true');

      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('rg-arrows-item-c');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-c'), 'aria-checked')).toBe('true');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('rg-arrows-item-a');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-a'), 'aria-checked')).toBe('true');

      view.pressKey('End');
      expect(view.focusedId()).toBe('rg-arrows-item-d');
      expect(attrOfNode(requireNode(view.root(), 'rg-arrows-item-d'), 'aria-checked')).toBe('true');
      expect(view.tabStops().length).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('enforces readOnly and disabled guards while preserving the selected dot when disabled', () => {
    const roChanges: string[] = [];
    const roView = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-ro',
        defaultValue: 'one',
        readOnly: true,
        onValueChange: (val) => roChanges.push(val),
        items: [
          { value: 'one', label: 'One' },
          { value: 'two', label: 'Two' },
        ],
      }),
    );

    try {
      expect(attrOfNode(roView.root(), 'aria-readonly')).toBe('true');

      // In readOnly mode, arrow keys still move focus for inspection without changing selection.
      roView.focus('rg-ro-item-one');
      roView.pressKey('ArrowDown');
      expect(roView.focusedId()).toBe('rg-ro-item-two');
      expect(attrOfNode(requireNode(roView.root(), 'rg-ro-item-one'), 'aria-checked')).toBe('true');
      expect(attrOfNode(requireNode(roView.root(), 'rg-ro-item-two'), 'aria-checked')).toBe(
        'false',
      );

      roView.pressKey('Space');
      expect(attrOfNode(requireNode(roView.root(), 'rg-ro-item-one'), 'aria-checked')).toBe('true');

      roView.click('rg-ro-item-two');
      expect(attrOfNode(requireNode(roView.root(), 'rg-ro-item-one'), 'aria-checked')).toBe('true');
      expect(roChanges).toEqual([]);
    } finally {
      roView.dispose();
    }

    const disabledController = createRadioController();
    const disabledView = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-disabled',
        defaultValue: 'locked',
        disabled: true,
        controller: disabledController,
        items: [
          { value: 'locked', label: 'Locked Selection' },
          { value: 'other', label: 'Other Option' },
        ],
      }),
    );

    try {
      expect(attrOfNode(disabledView.root(), 'aria-disabled')).toBe('true');
      expect(disabledView.tabStops().length).toBe(0);
      expect(
        findNodesBySlot(disabledView.root(), 'radio-dot').map((node) =>
          readLastCallArg(node, 'opacity'),
        ),
      ).toEqual([1, 0]);

      disabledView.click('rg-disabled-item-other');
      disabledController.call((api) => api.select('other'));
      disabledView.rerender();

      expect(
        attrOfNode(requireNode(disabledView.root(), 'rg-disabled-item-locked'), 'aria-checked'),
      ).toBe('true');
      expect(
        findNodesBySlot(disabledView.root(), 'radio-dot').map((node) =>
          readLastCallArg(node, 'opacity'),
        ),
      ).toEqual([1, 0]);
    } finally {
      disabledView.dispose();
    }
  });

  test('supports details.cancel(), explicit focus on unselected items, controlled mode, and controller API', () => {
    const controller = createRadioController();
    const cancelView = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-cancel',
        defaultValue: 'keep',
        controller,
        onValueChange: (nextVal, details) => {
          if (nextVal === 'blocked') {
            details.cancel();
          }
        },
        items: [
          { value: 'keep', label: 'Keep' },
          { value: 'blocked', label: 'Blocked' },
          { value: 'allowed', label: 'Allowed' },
        ],
      }),
    );

    try {
      cancelView.click('rg-cancel-item-blocked');
      expect(
        attrOfNode(requireNode(cancelView.root(), 'rg-cancel-item-keep'), 'aria-checked'),
      ).toBe('true');

      // Focus can be placed explicitly on an unselected item without changing selection.
      controller.call((api) => api.focus('allowed'));
      cancelView.rerender();
      expect(controller.call((api) => api.getValue())).toBe('keep');
      expect(tabStopInfoOf(requireNode(cancelView.root(), 'rg-cancel-item-allowed'))).toEqual({
        tabIndex: 0,
        tabStop: true,
      });

      controller.call((api) => api.select('allowed'));
      cancelView.rerender();
      expect(controller.call((api) => api.isSelected('allowed'))).toBe(true);
      expect(
        attrOfNode(requireNode(cancelView.root(), 'rg-cancel-item-allowed'), 'aria-checked'),
      ).toBe('true');
    } finally {
      cancelView.dispose();
    }

    let controlledVal = 'x';
    const controlledView = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-controlled',
        value: controlledVal,
        onValueChange: (next) => {
          controlledVal = next;
        },
        items: [
          { value: 'x', label: 'Option X' },
          { value: 'y', label: 'Option Y' },
        ],
      }),
    );

    try {
      controlledView.click('rg-controlled-item-y');
      controlledView.rerender();
      expect(controlledVal).toBe('y');
      expect(
        attrOfNode(requireNode(controlledView.root(), 'rg-controlled-item-y'), 'aria-checked'),
      ).toBe('true');
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene in RADIO_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    for (const scene of RADIO_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });

  test('supports loop=false clamping and ariaLabelledBy', () => {
    const view = mountKit((ctx) =>
      renderRadio(ctx, {
        id: 'rg-noloop',
        ariaLabelledBy: 'external-heading',
        loop: false,
        defaultValue: 'first',
        items: [
          { value: 'first', label: 'First' },
          { value: 'last', label: 'Last' },
        ],
      }),
    );

    try {
      expect(attrOfNode(view.root(), 'aria-labelledby')).toBe('external-heading');
      view.focus('rg-noloop-item-first');
      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('rg-noloop-item-first');
      expect(attrOfNode(requireNode(view.root(), 'rg-noloop-item-first'), 'aria-checked')).toBe(
        'true',
      );

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('rg-noloop-item-last');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('rg-noloop-item-last');
    } finally {
      view.dispose();
    }
  });
});
