import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { SWITCH_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/scene.ts'
);
const { createSwitchController, renderSwitch, switchPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { attrOfNode, findNodesBySlot, gpuiRoleOfNode } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/switch', () => {
  test('passes WAI-ARIA switch pattern check for both inline-labelled and ariaLabel switches', () => {
    const labelled = mountKit((ctx) =>
      renderSwitch(ctx, {
        id: 'sw-labelled',
        label: 'Telemetry',
        defaultChecked: false,
      }),
    );
    checkPattern(labelled, 'switch');
    labelled.dispose();

    const bare = mountKit((ctx) =>
      renderSwitch(ctx, {
        id: 'sw-bare',
        ariaLabel: 'Dark mode',
        defaultChecked: true,
      }),
    );
    checkPattern(bare, 'switch');
    expect(findNodesBySlot(bare.root(), 'switch-label').length).toBe(0);
    expect(findNodesBySlot(bare.root(), 'switch-track').length).toBe(1);
    expect(findNodesBySlot(bare.root(), 'switch-thumb').length).toBe(1);
    bare.dispose();
  });

  test('toggles on click and Space, ignores Enter, respects readOnly/disabled, and supports controller', () => {
    const controller = createSwitchController();
    const changes: Array<{ checked: boolean; source: string }> = [];

    const view = mountKit((ctx) =>
      renderSwitch(ctx, {
        id: 'sw-ctrl',
        label: 'Notifications',
        defaultChecked: false,
        controller,
        onCheckedChange: (checked, details) => {
          changes.push({ checked, source: details.source });
        },
      }),
    );

    try {
      expect(gpuiRoleOfNode(view.root())).toBe('switch');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('false');

      view.click('sw-ctrl');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('true');

      view.focus('sw-ctrl');
      view.pressKey('Enter');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('true');

      view.pressKey('Space');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('false');

      controller.call((api) => api.setChecked(true));
      view.rerender();
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('true');

      expect(changes).toEqual([
        { checked: true, source: 'pointer' },
        { checked: false, source: 'keyboard' },
        { checked: true, source: 'programmatic' },
      ]);
      expect(switchPrimitive.definitionName).toBe('switch');
    } finally {
      view.dispose();
    }

    const roView = mountKit((ctx) =>
      renderSwitch(ctx, {
        id: 'sw-ro',
        label: 'Locked setting',
        defaultChecked: true,
        readOnly: true,
      }),
    );
    checkPattern(roView, 'switch');
    roView.click('sw-ro');
    expect(attrOfNode(roView.root(), 'aria-checked')).toBe('true');
    roView.dispose();
  });

  test('renders every scene in SWITCH_CATALOGUE_ENTRY cleanly', () => {
    for (const scene of SWITCH_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      view.dispose();
    }
  });

  test('toggles once when Space is held for 300 ms or 700 ms with auto-repeat before release, and still responds to mouse clicks', async () => {
    const controller = createSwitchController();
    const changes: boolean[] = [];
    const view = mountKit((ctx) =>
      renderSwitch(ctx, {
        id: 'sw-hold',
        label: 'Pause queue on first failure',
        defaultChecked: false,
        controller,
        onCheckedChange: (next) => {
          changes.push(next);
        },
      }),
    );

    const noMods = {
      shift: false,
      control: false,
      alt: false,
      platform: false,
      function: false,
    };

    const makeTimedHostCx = (
      timers: Array<{ readonly ms: number; readonly resolve: () => void }>,
    ) => {
      const cx = {
        notify: () => view.rerender(),
        stop_propagation: () => {},
        focus_handle: () => ({
          focus: () => {},
          blur: () => {},
          release: () => true,
          is_focused: () => true,
        }),
        sleep: (ms = 0) =>
          new Promise<void>((resolve) => {
            timers.push({ ms, resolve });
          }),
        spawn: (body: (asyncCx: unknown) => Promise<void>) => {
          body(cx).catch(() => {});
          return { cancel: () => {}, is_done: () => false };
        },
      };
      return cx;
    };

    const advanceTimersTo = async (
      timers: Array<{ readonly ms: number; readonly resolve: () => void }>,
      elapsedMs: number,
    ): Promise<void> => {
      for (let i = timers.length - 1; i >= 0; i -= 1) {
        const entry = timers[i];
        if (entry !== undefined && entry.ms <= elapsedMs) {
          timers.splice(i, 1);
          entry.resolve();
        }
      }
      await Promise.resolve();
      await Promise.resolve();
    };

    try {
      // 1. Space held for 300 ms (past any 150 ms timer): KeyDown -> 300 ms -> KeyUp + synthetic GPUI onClick.
      const timers300: Array<{ readonly ms: number; readonly resolve: () => void }> = [];
      const cx300 = makeTimedHostCx(timers300);
      view
        .root()
        .onKeyDown?.(
          { key: 'space', keystroke: 'space', is_held: false, modifiers: noMods },
          cx300,
        );
      expect(controller.call((api) => api.isChecked())).toBe(true);

      await advanceTimersTo(timers300, 300);

      // On release at 300 ms, GPUI converts KeyUp('space') on a focused clickable element into on_click (without on_key_up).
      view.root().onClick?.({ click_count: 1, modifiers: noMods }, cx300);

      expect(controller.call((api) => api.isChecked())).toBe(true);
      expect(changes).toEqual([true]);

      // 2. Space held for 700 ms (OS auto-repeats KeyDown while held): one press, one change.
      const timers700: Array<{ readonly ms: number; readonly resolve: () => void }> = [];
      const cx700 = makeTimedHostCx(timers700);
      view
        .root()
        .onKeyDown?.(
          { key: 'space', keystroke: 'space', is_held: false, modifiers: noMods },
          cx700,
        );
      for (let repeat = 0; repeat < 5; repeat += 1) {
        // Test both is_held: true and unflagged repeated KeyDown before KeyUp.
        view
          .root()
          .onKeyDown?.(
            { key: 'space', keystroke: 'space', is_held: repeat > 0, modifiers: noMods },
            cx700,
          );
      }
      await advanceTimersTo(timers700, 700);
      view.root().onKeyUp?.({ key: 'space', keystroke: 'space', modifiers: noMods }, cx700);
      view.root().onClick?.({ click_count: 1, modifiers: noMods }, cx700);

      expect(controller.call((api) => api.isChecked())).toBe(false);
      expect(changes).toEqual([true, false]);

      // 3. Subsequent real pointer press (on_mouse_down -> on_click) toggles normally.
      const rootNode = view.root() as unknown as {
        mouseDown?: Map<string, (...args: unknown[]) => void>;
      };
      rootNode.mouseDown?.get('left')?.(
        { button: 'left', click_count: 1, position: { x: 10, y: 10 }, modifiers: noMods },
        cx700,
      );
      view.root().onClick?.({ click_count: 1, modifiers: noMods }, cx700);
      expect(controller.call((api) => api.isChecked())).toBe(true);
      expect(changes).toEqual([true, false, true]);
    } finally {
      view.dispose();
    }
  });
});
