import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { buttonPrimitive, createButtonController, renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { BUTTON_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/scene.ts'
);
const { accessibleNameOf, attrOfNode, gpuiRoleOfNode, tabStopInfoOf } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/button', () => {
  test('activates via pointer click, Enter, Space, and imperative controller', () => {
    const events: string[] = [];
    const controller = createButtonController();

    const view = mountKit((ctx) =>
      renderButton(ctx, {
        id: 'btn-main',
        label: 'Save Changes',
        controller,
        onPress: (details) => {
          events.push(details.source);
        },
      }),
    );

    try {
      const root = view.root();
      expect(gpuiRoleOfNode(root)).toBe('button');
      expect(accessibleNameOf(root, root)).toBe('Save Changes');
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: 0, tabStop: true });

      view.click('btn-main');
      view.focus('btn-main');
      view.pressKey('Enter');
      view.pressKey('Space');
      controller.call((api) => api.press());

      expect(events).toEqual(['pointer', 'keyboard', 'keyboard', 'pointer']);
      expect(buttonPrimitive.definitionName).toBe('button');
    } finally {
      view.dispose();
    }
  });

  test('distinguishes disabled (removed from tab order) from focusableWhenDisabled (stays tabbable with aria-disabled)', () => {
    const calls: number[] = [];
    const hardDisabled = mountKit((ctx) =>
      renderButton(ctx, {
        id: 'btn-disabled',
        label: 'Locked',
        disabled: true,
        onPress: () => calls.push(1),
      }),
    );

    expect(tabStopInfoOf(hardDisabled.root()).tabStop).toBe(false);
    hardDisabled.click('btn-disabled');
    expect(calls).toEqual([]);
    hardDisabled.dispose();

    const softDisabled = mountKit((ctx) =>
      renderButton(ctx, {
        id: 'btn-soft-disabled',
        label: 'Pending Auth',
        disabled: true,
        focusableWhenDisabled: true,
        onPress: () => calls.push(2),
      }),
    );

    expect(tabStopInfoOf(softDisabled.root())).toEqual({ tabIndex: 0, tabStop: true });
    expect(attrOfNode(softDisabled.root(), 'aria-disabled')).toBe('true');
    softDisabled.focus('btn-soft-disabled');
    softDisabled.pressKey('Enter');
    expect(calls).toEqual([]);
    softDisabled.dispose();
  });

  test('renders every scene in BUTTON_CATALOGUE_ENTRY without errors', () => {
    for (const scene of BUTTON_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      view.dispose();
    }
  });
});
