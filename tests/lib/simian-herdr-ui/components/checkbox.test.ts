import { describe, expect, test } from 'bun:test';
import type { CheckedValue } from '../../../../src/lib/simian-herdr-ui/behaviors/toggle.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { CHECKBOX_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/checkbox/scene.ts'
);
const { checkboxPrimitive, createCheckboxController, deriveParentCheckboxState, renderCheckbox } =
  await import('../../../../src/lib/simian-herdr-ui/components/checkbox/checkbox.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/checkbox', () => {
  test('retains a native fade on checkbox-indicator and disables it with reduced motion', () => {
    for (const reducedMotion of [true, false]) {
      const view = mountKit((ctx) => renderCheckbox(ctx, { id: 'fade-test', label: 'Example' }), {
        reducedMotion,
      });
      try {
        const marks = findNodesBySlot(view.root(), 'checkbox-indicator');
        expect(marks.length).toBeGreaterThan(0);
        for (const mark of marks) {
          expect(readLastCallArg(mark, 'transition')).toBe(reducedMotion ? undefined : 'opacity');
        }
      } finally {
        view.dispose();
      }
    }
  });

  test('passes WAI-ARIA checkbox pattern check for inline-labelled, mixed, and ariaLabel checkboxes', () => {
    const labelled = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-labelled',
        label: 'Enable sync',
        defaultChecked: false,
      }),
    );
    checkPattern(labelled, 'checkbox');
    expect(gpuiRoleOfNode(labelled.root())).toBe('check_box');
    expect(findNodesBySlot(labelled.root(), 'checkbox-box').length).toBe(1);
    expect(
      findNodesBySlot(labelled.root(), 'checkbox-indicator').map((node) =>
        readLastCallArg(node, 'opacity'),
      ),
    ).toEqual([0]);
    labelled.dispose();

    const mixed = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-mixed',
        label: 'Select all',
        defaultChecked: 'indeterminate',
      }),
    );
    checkPattern(mixed, 'checkbox');
    mixed.dispose();

    const bare = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-bare',
        ariaLabel: 'Pin workspace',
        defaultChecked: true,
      }),
    );
    checkPattern(bare, 'checkbox');
    expect(findNodesBySlot(bare.root(), 'checkbox-label').length).toBe(0);
    expect(
      findNodesBySlot(bare.root(), 'checkbox-indicator').map((node) =>
        readLastCallArg(node, 'opacity'),
      ),
    ).toEqual([1]);
    expect(collectNodeText(bare.root()).join('')).toContain('✓');
    bare.dispose();
  });

  test('transitions unchecked -> checked -> unchecked and indeterminate ("mixed") -> checked on click and Space while ignoring Enter', () => {
    const changes: Array<{ checked: CheckedValue; source: string }> = [];
    const view = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-cycle',
        label: 'Track events',
        defaultChecked: false,
        onCheckedChange: (checked, details) => {
          changes.push({ checked, source: details.source });
        },
      }),
    );

    try {
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('false');
      expect(
        findNodesBySlot(view.root(), 'checkbox-indicator').map((node) =>
          readLastCallArg(node, 'opacity'),
        ),
      ).toEqual([0]);

      view.click('cb-cycle');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('true');
      expect(
        findNodesBySlot(view.root(), 'checkbox-indicator').map((node) =>
          readLastCallArg(node, 'opacity'),
        ),
      ).toEqual([1]);
      expect(collectNodeText(view.root()).join('')).toContain('✓');

      view.focus('cb-cycle');
      view.pressKey('Enter');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('true');

      view.pressKey('Space');
      expect(attrOfNode(view.root(), 'aria-checked')).toBe('false');
      expect(
        findNodesBySlot(view.root(), 'checkbox-indicator').map((node) =>
          readLastCallArg(node, 'opacity'),
        ),
      ).toEqual([0]);

      expect(changes).toEqual([
        { checked: true, source: 'pointer' },
        { checked: false, source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }

    const mixedClick = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-mixed-click',
        label: 'Mixed click target',
        defaultChecked: 'indeterminate',
      }),
    );
    try {
      expect(attrOfNode(mixedClick.root(), 'aria-checked')).toBe('mixed');
      expect(collectNodeText(mixedClick.root()).join('')).toContain('−');
      mixedClick.click('cb-mixed-click');
      expect(attrOfNode(mixedClick.root(), 'aria-checked')).toBe('true');
      expect(collectNodeText(mixedClick.root()).join('')).toContain('✓');
    } finally {
      mixedClick.dispose();
    }

    const mixedSpace = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-mixed-space',
        label: 'Mixed space target',
        defaultChecked: 'indeterminate',
      }),
    );
    try {
      expect(attrOfNode(mixedSpace.root(), 'aria-checked')).toBe('mixed');
      mixedSpace.focus('cb-mixed-space');
      mixedSpace.pressKey('Enter');
      expect(attrOfNode(mixedSpace.root(), 'aria-checked')).toBe('mixed');
      mixedSpace.pressKey('Space');
      expect(attrOfNode(mixedSpace.root(), 'aria-checked')).toBe('true');
    } finally {
      mixedSpace.dispose();
    }
  });

  test('enforces disabled and readOnly guards, exposes invalid/required/pending attrs, and supports imperative controller', () => {
    const disabledView = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-disabled',
        label: 'Disabled option',
        defaultChecked: false,
        disabled: true,
      }),
    );
    disabledView.click('cb-disabled');
    disabledView.focus('cb-disabled');
    disabledView.pressKey('Space');
    expect(attrOfNode(disabledView.root(), 'aria-disabled')).toBe('true');
    expect(attrOfNode(disabledView.root(), 'aria-checked')).toBe('false');
    disabledView.dispose();

    const roView = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-readonly',
        label: 'Locked policy',
        defaultChecked: true,
        readOnly: true,
        required: true,
        invalid: true,
        pending: true,
      }),
    );
    checkPattern(roView, 'checkbox');
    expect(attrOfNode(roView.root(), 'aria-readonly')).toBe('true');
    expect(attrOfNode(roView.root(), 'aria-required')).toBe('true');
    expect(attrOfNode(roView.root(), 'aria-invalid')).toBe('true');
    expect(attrOfNode(roView.root(), 'aria-busy')).toBe('true');
    expect(findNodesBySlot(roView.root(), 'checkbox-spinner').length).toBe(1);
    roView.click('cb-readonly');
    expect(attrOfNode(roView.root(), 'aria-checked')).toBe('true');
    roView.dispose();

    const controller = createCheckboxController();
    const ctrlView = mountKit((ctx) =>
      renderCheckbox(ctx, {
        id: 'cb-controller',
        label: 'Controlled via handle',
        defaultChecked: false,
        controller,
      }),
    );
    try {
      expect(checkboxPrimitive.definitionName).toBe('checkbox');
      controller.call((api) => api.setChecked('indeterminate'));
      ctrlView.rerender();
      expect(attrOfNode(ctrlView.root(), 'aria-checked')).toBe('mixed');
      expect(controller.call((api) => api.isIndeterminate())).toBe(true);

      controller.call((api) => api.toggle());
      ctrlView.rerender();
      expect(attrOfNode(ctrlView.root(), 'aria-checked')).toBe('true');
      expect(controller.call((api) => api.isChecked())).toBe(true);

      controller.call((api) => api.reset());
      ctrlView.rerender();
      expect(attrOfNode(ctrlView.root(), 'aria-checked')).toBe('false');
    } finally {
      ctrlView.dispose();
    }
  });

  test('deriveParentCheckboxState computes false, true, and indeterminate cleanly', () => {
    expect(deriveParentCheckboxState([])).toBe(false);
    expect(deriveParentCheckboxState([false, false, false])).toBe(false);
    expect(deriveParentCheckboxState([true, true, true])).toBe(true);
    expect(deriveParentCheckboxState([true, false, true])).toBe('indeterminate');
    expect(deriveParentCheckboxState([false, true])).toBe('indeterminate');
  });

  test('renders every scene in CHECKBOX_CATALOGUE_ENTRY and verifies interactive parent-child group', () => {
    for (const scene of CHECKBOX_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      view.dispose();
    }

    const groupScene = CHECKBOX_CATALOGUE_ENTRY.scenes[0];
    expect(groupScene?.id).toBe('checkbox-parent-child');
    if (groupScene === undefined) return;

    const groupView = mountKit((ctx) => groupScene.render(ctx));
    try {
      const readChecked = (id: string): string | undefined => {
        const node = findNodeById(groupView.root(), id);
        return node !== null ? attrOfNode(node, 'aria-checked') : undefined;
      };

      expect(readChecked('sink-cb-group-parent')).toBe('mixed');
      expect(readChecked('sink-cb-group-logs')).toBe('true');
      expect(readChecked('sink-cb-group-metrics')).toBe('false');
      expect(readChecked('sink-cb-group-traces')).toBe('true');

      // Clicking mixed parent checks every child.
      groupView.click('sink-cb-group-parent');
      expect(readChecked('sink-cb-group-parent')).toBe('true');
      expect(readChecked('sink-cb-group-logs')).toBe('true');
      expect(readChecked('sink-cb-group-metrics')).toBe('true');
      expect(readChecked('sink-cb-group-traces')).toBe('true');

      // Clicking checked parent unchecks every child.
      groupView.click('sink-cb-group-parent');
      expect(readChecked('sink-cb-group-parent')).toBe('false');
      expect(readChecked('sink-cb-group-logs')).toBe('false');
      expect(readChecked('sink-cb-group-metrics')).toBe('false');
      expect(readChecked('sink-cb-group-traces')).toBe('false');

      // Clicking one child updates parent to mixed.
      groupView.click('sink-cb-group-metrics');
      expect(readChecked('sink-cb-group-metrics')).toBe('true');
      expect(readChecked('sink-cb-group-parent')).toBe('mixed');

      checkPattern(groupView, 'checkbox');
    } finally {
      groupView.dispose();
    }
  });

  test('neutral checkbox skin resolves density geometry, tri-state colors, focus ring, and disabled states', () => {
    const tokens = resolveKitTokens();

    const compactRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'checkbox',
      part: 'root',
      density: 'compact',
      states: ['focused'],
    });
    expect(compactRoot.minHeight).toBe(tokens.density.compact.hitH);
    expect(compactRoot.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    const regularBox = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'checkbox',
      part: 'box',
      density: 'regular',
    });
    expect(regularBox.width).toBe(tokens.density.regular.glyph);
    expect(regularBox.height).toBe(tokens.density.regular.glyph);
    expect(regularBox.bg).toBe(tokens.colors.well);
    expect(regularBox.borderColor).toBe(tokens.colors.edge);

    const compactCheckedBox = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'checkbox',
      part: 'box',
      density: 'compact',
      states: ['checked'],
    });
    expect(compactCheckedBox.width).toBe(tokens.density.compact.glyph);
    expect(compactCheckedBox.bg).toBe(tokens.colors.accent);

    const mixedBox = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'checkbox',
      part: 'box',
      states: ['indeterminate'],
    });
    expect(mixedBox.bg).toBe(tokens.colors.accentSubtle);
    expect(mixedBox.borderColor).toBe(tokens.colors.accent);

    const disabledRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'checkbox',
      part: 'root',
      states: ['disabled'],
    });
    expect(disabledRoot.opacity).toBe(tokens.opacity.disabled);
    expect(disabledRoot.hover).toBeUndefined();
  });
});
