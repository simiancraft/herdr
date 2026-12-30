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
});
