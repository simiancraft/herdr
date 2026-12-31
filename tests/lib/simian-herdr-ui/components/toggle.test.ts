import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { TOGGLE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toggle/scene.ts'
);
const { createToggleController, renderToggle, togglePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toggle/toggle.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  accessibleNameOf,
  attrOfNode,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/toggle', () => {
  test('retains a native fade on toggle-mark and disables it with reduced motion', () => {
    for (const reducedMotion of [true, false]) {
      const view = mountKit((ctx) => renderToggle(ctx, { id: 'fade-test', label: 'Example' }), {
        reducedMotion,
      });
      try {
        const marks = findNodesBySlot(view.root(), 'toggle-mark');
        expect(marks.length).toBeGreaterThan(0);
        for (const mark of marks) {
          expect(readLastCallArg(mark, 'transition')).toBe(reducedMotion ? undefined : 'opacity');
        }
      } finally {
        view.dispose();
      }
    }
  });

  test('toggles aria-pressed and data-state via pointer click, Space, and Enter while keeping glyph in place', () => {
    const changes: Array<{ pressed: boolean; reason: string; source: string }> = [];

    const view = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-main',
        glyphText: '◈',
        label: 'Follow',
        defaultPressed: false,
        onPressedChange: (pressed, details) => {
          changes.push({ pressed, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const root = view.root();
      expect(gpuiRoleOfNode(root)).toBe('button');
      expect(accessibleNameOf(root, root)).toContain('Follow');
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: 0, tabStop: true });
      expect(attrOfNode(root, 'aria-pressed')).toBe('false');
      expect(attrOfNode(root, 'data-state')).toBe('off');
      expect(findNodesBySlot(root, 'toggle-glyph').length).toBe(1);
      expect(findNodesBySlot(root, 'toggle-label').length).toBe(1);
      expect(
        findNodesBySlot(root, 'toggle-mark').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([0]);

      view.click('tg-main');
      expect(attrOfNode(view.root(), 'aria-pressed')).toBe('true');
      expect(attrOfNode(view.root(), 'data-state')).toBe('on');
      expect(findNodesBySlot(view.root(), 'toggle-glyph').length).toBe(1);
      expect(
        findNodesBySlot(view.root(), 'toggle-mark').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([1]);
      expect(findNodeById(view.root(), 'tg-main-edge-bottom')).not.toBeNull();

      view.focus('tg-main');
      view.pressKey('Space');
      expect(attrOfNode(view.root(), 'aria-pressed')).toBe('false');
      expect(attrOfNode(view.root(), 'data-state')).toBe('off');
      expect(
        findNodesBySlot(view.root(), 'toggle-mark').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([0]);

      view.pressKey('Enter');
      expect(attrOfNode(view.root(), 'aria-pressed')).toBe('true');
      expect(attrOfNode(view.root(), 'data-state')).toBe('on');
      expect(findNodesBySlot(view.root(), 'toggle-glyph').length).toBe(1);
      expect(
        findNodesBySlot(view.root(), 'toggle-mark').map((node) => readLastCallArg(node, 'opacity')),
      ).toEqual([1]);

      expect(changes).toEqual([
        { pressed: true, reason: 'press', source: 'pointer' },
        { pressed: false, reason: 'press', source: 'keyboard' },
        { pressed: true, reason: 'press', source: 'keyboard' },
      ]);
      expect(togglePrimitive.definitionName).toBe('toggle');
    } finally {
      view.dispose();
    }
  });

  test('supports controlled pressed state, cancel(), and imperative controller', () => {
    let controlledPressed = false;
    let cancelNext = false;
    const seen: boolean[] = [];

    const controlled = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-controlled',
        glyphText: '◎',
        ariaLabel: 'Pin panel',
        pressed: controlledPressed,
        onPressedChange: (next, details) => {
          seen.push(next);
          if (cancelNext) {
            details.cancel();
            return;
          }
          controlledPressed = next;
        },
      }),
    );

    try {
      expect(attrOfNode(controlled.root(), 'aria-label')).toBe('Pin panel');
      expect(attrOfNode(controlled.root(), 'data-icon-only')).toBe('');
      expect(findNodesBySlot(controlled.root(), 'toggle-label').length).toBe(0);
      expect(attrOfNode(controlled.root(), 'aria-pressed')).toBe('false');

      cancelNext = true;
      controlled.click('tg-controlled');
      expect(seen).toEqual([true]);
      expect(controlledPressed).toBe(false);
      expect(attrOfNode(controlled.root(), 'aria-pressed')).toBe('false');

      cancelNext = false;
      controlled.click('tg-controlled');
      expect(controlledPressed).toBe(true);
      controlled.rerender();
      expect(attrOfNode(controlled.root(), 'aria-pressed')).toBe('true');

      controlled.focus('tg-controlled');
      controlled.pressKey('Enter');
      expect(controlledPressed).toBe(false);
      controlled.rerender();
      expect(attrOfNode(controlled.root(), 'aria-pressed')).toBe('false');
    } finally {
      controlled.dispose();
    }

    const controller = createToggleController();
    let blockUncontrolled = false;
    const uncontrolled = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-controller',
        label: 'Auto-follow',
        defaultPressed: false,
        controller,
        onPressedChange: (_next, details) => {
          if (blockUncontrolled) details.cancel();
        },
      }),
    );

    try {
      expect(controller.call((api) => api.isPressed())).toBe(false);

      blockUncontrolled = true;
      expect(controller.call((api) => api.setPressed(true))).toBe(false);
      uncontrolled.rerender();
      expect(attrOfNode(uncontrolled.root(), 'aria-pressed')).toBe('false');

      blockUncontrolled = false;
      expect(controller.call((api) => api.setPressed(true))).toBe(true);
      uncontrolled.rerender();
      expect(attrOfNode(uncontrolled.root(), 'aria-pressed')).toBe('true');
      expect(controller.call((api) => api.getPressed())).toBe(true);

      expect(controller.call((api) => api.reset())).toBe(true);
      uncontrolled.rerender();
      expect(attrOfNode(uncontrolled.root(), 'aria-pressed')).toBe('false');
    } finally {
      uncontrolled.dispose();
    }
  });

  test('distinguishes disabled from focusableWhenDisabled, handles pending spinner, and separates latched+held from held-only', () => {
    const calls: boolean[] = [];

    const hardDisabled = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-disabled',
        label: 'Locked',
        defaultPressed: true,
        disabled: true,
        onPressedChange: (next) => calls.push(next),
      }),
    );
    expect(tabStopInfoOf(hardDisabled.root()).tabStop).toBe(false);
    expect(attrOfNode(hardDisabled.root(), 'aria-pressed')).toBe('true');
    expect(attrOfNode(hardDisabled.root(), 'aria-disabled')).toBeUndefined();
    hardDisabled.click('tg-disabled');
    expect(calls).toEqual([]);
    hardDisabled.dispose();

    const softDisabled = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-soft-disabled',
        label: 'Policy Locked',
        defaultPressed: false,
        disabled: true,
        focusableWhenDisabled: true,
        onPressedChange: (next) => calls.push(next),
      }),
    );
    expect(tabStopInfoOf(softDisabled.root())).toEqual({ tabIndex: 0, tabStop: true });
    expect(attrOfNode(softDisabled.root(), 'aria-disabled')).toBe('true');
    expect(attrOfNode(softDisabled.root(), 'aria-pressed')).toBe('false');
    softDisabled.focus('tg-soft-disabled');
    softDisabled.pressKey('Space');
    softDisabled.pressKey('Enter');
    expect(calls).toEqual([]);
    softDisabled.dispose();

    const pendingView = mountKit((ctx) =>
      renderToggle(ctx, {
        id: 'tg-pending',
        glyphText: '◈',
        label: 'Syncing',
        defaultPressed: true,
        pending: true,
        onPressedChange: (next) => calls.push(next),
      }),
    );
    expect(attrOfNode(pendingView.root(), 'aria-busy')).toBe('true');
    expect(attrOfNode(pendingView.root(), 'aria-disabled')).toBe('true');
    expect(findNodesBySlot(pendingView.root(), 'toggle-spinner').length).toBe(1);
    pendingView.click('tg-pending');
    expect(calls).toEqual([]);
    pendingView.dispose();

    const tokens = resolveKitTokens();
    const heldOnly = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toggle',
      part: 'root',
      states: ['active'],
    });
    const latchedHeld = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toggle',
      part: 'root',
      states: ['pressed', 'selected', 'active'],
    });
    const latchedFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toggle',
      part: 'root',
      states: ['pressed', 'selected', 'focused'],
    });
    const compactIcon = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toggle',
      part: 'root',
      density: 'compact',
      states: ['icon-only'],
    });
    const regularIcon = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toggle',
      part: 'root',
      density: 'regular',
      states: ['icon-only'],
    });

    expect(heldOnly.bg).toBe(tokens.colors.press);
    expect(heldOnly.edgeRules?.bottom).toBeUndefined();
    expect(latchedHeld.bg).toBe(tokens.colors.press);
    expect(latchedHeld.edgeRules?.bottom).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(latchedFocused.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(compactIcon.width).toBe(tokens.density.compact.hitH);
    expect(compactIcon.height).toBe(tokens.density.compact.hitH);
    expect(regularIcon.width).toBe(tokens.density.regular.hitH);
    expect(regularIcon.height).toBe(tokens.density.regular.hitH);
  });

  test('renders every scene in TOGGLE_CATALOGUE_ENTRY cleanly', () => {
    for (const scene of TOGGLE_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      view.dispose();
    }
  });
});
