import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { TAG_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tag/scene.ts'
);
const { createTagController, renderTag, tagPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tag/tag.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  accessibleNameOf,
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/tag', () => {
  test('renders passive tags with zero hover, zero press handler, zero tab stops, and no selection styling', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-passive',
        glyphText: '◆',
        label: 'Read Only',
        selected: true,
      }),
    );

    try {
      const root = view.root();
      expect(roleOfNode(root)).toBeUndefined();
      expect(gpuiRoleOfNode(root)).toBeUndefined();
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });
      expect(root.onClick).toBeNull();
      expect(root.onKeyDown).toBeNull();
      expect(root.calls.some((c) => c.method === 'hover')).toBe(false);
      expect(root.calls.some((c) => c.method === 'active')).toBe(false);
      expect(view.tabStops()).toEqual([]);
      expect(findNodesByRole(root, ['button'])).toEqual([]);
      expect(findNodesBySlot(root, 'tag-action')).toEqual([]);
      expect(findNodesBySlot(root, 'tag-remove')).toEqual([]);
      expect(findNodesBySlot(root, 'tag-glyph').length).toBe(1);
      expect(findNodesBySlot(root, 'tag-label').length).toBe(1);
      expect(attrOfNode(root, 'data-selected')).toBeUndefined();
      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.plate);
      expect(readLastCallArg(root, 'border')).toBe(tokens.stroke.hairline);
      expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.rule);
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s4);
      expect(collectNodeText(root)).toContain('Read Only');
      expect(tagPrimitive.definitionName).toBe('tag');
    } finally {
      view.dispose();
    }

    const passiveStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tag',
      part: 'root',
      variant: 'passive',
    });
    expect(passiveStyle.hover).toBeUndefined();
    expect(passiveStyle.active).toBeUndefined();
    expect(passiveStyle.cursor).toBeUndefined();
  });

  test('supports uncontrolled and controlled selection via pointer click, Enter, Space, cancel(), and controller', () => {
    const changes: Array<{ selected: boolean; reason: string; source: string }> = [];
    const controller = createTagController();

    const uncontrolled = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-sel',
        glyphText: '○',
        label: 'Filter A',
        selectable: true,
        defaultSelected: false,
        controller,
        onSelectedChange: (selected, details) => {
          changes.push({ selected, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const action = findNodeById(uncontrolled.root(), 'tag-sel-action');
      expect(action).not.toBeNull();
      if (action === null) return;
      expect(gpuiRoleOfNode(action)).toBe('button');
      expect(tabStopInfoOf(action)).toEqual({ tabIndex: 0, tabStop: true });
      expect(attrOfNode(action, 'aria-pressed')).toBe('false');
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-left')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(0);
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-bottom')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(0);

      uncontrolled.click('tag-sel-action');
      expect(
        attrOfNode(findNodeById(uncontrolled.root(), 'tag-sel-action') ?? action, 'aria-pressed'),
      ).toBe('true');
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-left')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(1);
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-left')?.calls.find(
          (c) => c.method === 'transition',
        )?.args[0],
      ).toBe('opacity');
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-bottom')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(1);
      expect(
        findNodeById(uncontrolled.root(), 'tag-sel-action-edge-bottom')?.calls.find(
          (c) => c.method === 'transition',
        )?.args[0],
      ).toBe('opacity');

      uncontrolled.focus('tag-sel-action');
      uncontrolled.pressKey('Space');
      expect(
        attrOfNode(findNodeById(uncontrolled.root(), 'tag-sel-action') ?? action, 'aria-pressed'),
      ).toBe('false');

      uncontrolled.pressKey('Enter');
      expect(
        attrOfNode(findNodeById(uncontrolled.root(), 'tag-sel-action') ?? action, 'aria-pressed'),
      ).toBe('true');
      expect(controller.call((api) => api.isSelected())).toBe(true);

      expect(controller.call((api) => api.reset())).toBe(true);
      uncontrolled.rerender();
      expect(controller.call((api) => api.isSelected())).toBe(false);

      expect(changes).toEqual([
        { selected: true, reason: 'press', source: 'pointer' },
        { selected: false, reason: 'press', source: 'keyboard' },
        { selected: true, reason: 'press', source: 'keyboard' },
        { selected: false, reason: 'reset', source: 'programmatic' },
      ]);
    } finally {
      uncontrolled.dispose();
    }

    let controlledSelected = false;
    let blockNext = true;
    const seen: boolean[] = [];

    const controlled = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-ctrl',
        label: 'Controlled Tag',
        selectable: true,
        selected: controlledSelected,
        onSelectedChange: (next, details) => {
          seen.push(next);
          if (blockNext) {
            details.cancel();
            return;
          }
          controlledSelected = next;
        },
      }),
    );

    try {
      controlled.click('tag-ctrl-action');
      expect(seen).toEqual([true]);
      expect(controlledSelected).toBe(false);
      expect(
        attrOfNode(
          findNodeById(controlled.root(), 'tag-ctrl-action') ?? controlled.root(),
          'aria-pressed',
        ),
      ).toBe('false');

      blockNext = false;
      controlled.click('tag-ctrl-action');
      expect(controlledSelected).toBe(true);
      controlled.rerender();
      expect(
        attrOfNode(
          findNodeById(controlled.root(), 'tag-ctrl-action') ?? controlled.root(),
          'aria-pressed',
        ),
      ).toBe('true');
    } finally {
      controlled.dispose();
    }
  });

  test('renders distinct square 28/32 remove button with aria-label and truncating label before remove', () => {
    const tokens = resolveKitTokens();
    const removed: string[] = [];
    const selectedEvents: boolean[] = [];

    const view = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-rem',
        glyphText: '◆',
        label: 'Very long label that should truncate before the remove control',
        selectable: true,
        defaultSelected: false,
        onSelectedChange: (next) => selectedEvents.push(next),
        onRemove: (details) => removed.push(details.source),
      }),
    );

    try {
      const root = view.root();
      const buttons = findNodesByRole(root, ['button']);
      expect(buttons.length).toBe(2);
      expect(view.tabStops().map((n) => n.idName)).toEqual(['tag-rem-action', 'tag-rem-remove']);

      const removeBtn = findNodeById(root, 'tag-rem-remove');
      const labelNode = findNodeById(root, 'tag-rem-label');
      expect(removeBtn).not.toBeNull();
      expect(labelNode).not.toBeNull();
      if (removeBtn === null || labelNode === null) return;

      expect(gpuiRoleOfNode(removeBtn)).toBe('button');
      expect(accessibleNameOf(removeBtn, root)).toBe(
        'Remove Very long label that should truncate before the remove control',
      );
      expect(readLastCallArg(removeBtn, 'w')).toBe(tokens.density.regular.hitH);
      expect(readLastCallArg(removeBtn, 'h')).toBe(tokens.density.regular.hitH);
      expect(readLastCallArg(removeBtn, 'flex_shrink')).toBe(0);
      expect(readLastCallArg(labelNode, 'min_w')).toBe(0);
      expect(labelNode.calls.some((c) => c.method === 'truncate')).toBe(true);

      // Clicking remove invokes onRemove without toggling selection.
      view.click('tag-rem-remove');
      expect(removed).toEqual(['pointer']);
      expect(selectedEvents).toEqual([]);

      // Keyboard activation on remove invokes onRemove without toggling selection.
      view.focus('tag-rem-remove');
      view.pressKey('Enter');
      expect(removed).toEqual(['pointer', 'keyboard']);
      expect(selectedEvents).toEqual([]);

      // Clicking main action toggles selection without invoking onRemove.
      view.click('tag-rem-action');
      expect(selectedEvents).toEqual([true]);
      expect(removed).toEqual(['pointer', 'keyboard']);
    } finally {
      view.dispose();
    }

    // Passive + removable keeps root free of hover/tabStop while remove stays focusable.
    const passiveRemovable = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-passive-rem',
        label: 'Draft',
        removable: true,
        density: 'compact',
      }),
    );
    try {
      const root = passiveRemovable.root();
      expect(root.calls.some((c) => c.method === 'hover')).toBe(false);
      expect(readLastCallArg(root, 'pl')).toBe(tokens.space.s6);
      expect(readLastCallArg(root, 'pr')).toBe(tokens.space.s0);
      expect(passiveRemovable.tabStops().map((n) => n.idName)).toEqual(['tag-passive-rem-remove']);
      const rem = findNodeById(root, 'tag-passive-rem-remove');
      expect(rem).not.toBeNull();
      if (rem !== null) {
        expect(readLastCallArg(rem, 'w')).toBe(tokens.density.compact.hitH);
        expect(readLastCallArg(rem, 'h')).toBe(tokens.density.compact.hitH);
      }
    } finally {
      passiveRemovable.dispose();
    }

    // onPress-only tag exposes an interactive button without aria-pressed.
    const pressSources: string[] = [];
    const pressOnly = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-press-only',
        label: 'Inspect',
        onPress: (details) => pressSources.push(details.source),
      }),
    );
    try {
      const action = findNodeById(pressOnly.root(), 'tag-press-only-action');
      expect(action).not.toBeNull();
      if (action !== null) {
        expect(gpuiRoleOfNode(action)).toBe('button');
        expect(attrOfNode(action, 'aria-pressed')).toBeUndefined();
      }
      pressOnly.click('tag-press-only-action');
      pressOnly.focus('tag-press-only-action');
      pressOnly.pressKey('Enter');
      expect(pressSources).toEqual(['pointer', 'keyboard']);
    } finally {
      pressOnly.dispose();
    }
  });

  test('enforces disabled, removeDisabled, focusableWhenDisabled, pending spinner, and density metrics', () => {
    const tokens = resolveKitTokens();
    const calls: string[] = [];

    const disabledView = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-dis',
        label: 'Locked',
        selectable: true,
        defaultSelected: true,
        onSelectedChange: () => calls.push('select'),
        onRemove: () => calls.push('remove'),
        disabled: true,
      }),
    );
    try {
      expect(disabledView.tabStops()).toEqual([]);
      disabledView.click('tag-dis-action');
      disabledView.click('tag-dis-remove');
      expect(calls).toEqual([]);
    } finally {
      disabledView.dispose();
    }

    const focusableDisabled = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-soft-dis',
        label: 'Policy Locked',
        selectable: true,
        defaultSelected: false,
        disabled: true,
        focusableWhenDisabled: true,
        onSelectedChange: () => calls.push('soft-blocked'),
      }),
    );
    try {
      const action = findNodeById(focusableDisabled.root(), 'tag-soft-dis-action');
      expect(action).not.toBeNull();
      if (action !== null) {
        expect(tabStopInfoOf(action)).toEqual({ tabIndex: 0, tabStop: true });
        expect(attrOfNode(action, 'aria-disabled')).toBe('true');
      }
      focusableDisabled.focus('tag-soft-dis-action');
      focusableDisabled.pressKey('Space');
      expect(calls).toEqual([]);
    } finally {
      focusableDisabled.dispose();
    }

    const partialDisabled = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-rem-dis',
        label: 'Pinned Filter',
        selectable: true,
        defaultSelected: false,
        onSelectedChange: () => calls.push('select-ok'),
        onRemove: () => calls.push('remove-blocked'),
        removeDisabled: true,
      }),
    );
    try {
      expect(partialDisabled.tabStops().map((n) => n.idName)).toEqual(['tag-rem-dis-action']);
      partialDisabled.click('tag-rem-dis-remove');
      partialDisabled.click('tag-rem-dis-action');
      expect(calls).toEqual(['select-ok']);
    } finally {
      partialDisabled.dispose();
    }

    const pendingView = mountKit((ctx) =>
      renderTag(ctx, {
        id: 'tag-pend',
        glyphText: '◈',
        label: 'Updating',
        selectable: true,
        onPress: () => calls.push('pending-press'),
        onRemove: () => calls.push('pending-remove'),
        pending: true,
      }),
    );
    try {
      expect(findNodesBySlot(pendingView.root(), 'tag-spinner').length).toBe(1);
      const action = findNodeById(pendingView.root(), 'tag-pend-action');
      const remove = findNodeById(pendingView.root(), 'tag-pend-remove');
      expect(action !== null ? attrOfNode(action, 'aria-busy') : undefined).toBe('true');
      expect(action !== null ? attrOfNode(action, 'aria-disabled') : undefined).toBe('true');
      expect(remove !== null ? attrOfNode(remove, 'aria-disabled') : undefined).toBe('true');
      pendingView.click('tag-pend-action');
      pendingView.click('tag-pend-remove');
      expect(calls).toEqual(['select-ok']);
    } finally {
      pendingView.dispose();
    }

    const compactRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tag',
      part: 'root',
      density: 'compact',
    });
    const regularRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tag',
      part: 'root',
      density: 'regular',
    });
    const selectedAction = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tag',
      part: 'action',
      states: ['selected', 'focused'],
    });
    expect(compactRoot.padding).toEqual({ x: tokens.space.s6 });
    expect(regularRoot.padding).toEqual({ x: tokens.space.s8 });
    expect(selectedAction.edgeRules?.left).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(selectedAction.edgeRules?.bottom).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(selectedAction.focusRing?.inset).toBe(tokens.stroke.strong);
  });

  test('renders every scene in TAG_CATALOGUE_ENTRY cleanly with unique element IDs', () => {
    for (const scene of TAG_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
