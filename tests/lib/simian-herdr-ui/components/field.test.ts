import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { fieldPrimitive, renderField, resolveFieldAriaProps } = await import(
  '../../../../src/lib/simian-herdr-ui/components/field/field.ts'
);
const { FIELD_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/field/scene.ts'
);
const { renderSlider } = await import(
  '../../../../src/lib/simian-herdr-ui/components/slider/slider.ts'
);
const { renderSwitch } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/field', () => {
  test('composes renderLabel inside header, wraps controlZone, and mounts soft wrapping help text', () => {
    const tokens = resolveKitTokens();
    const aria = resolveFieldAriaProps('fld-basic', {
      label: 'Relay endpoint',
      help: 'Used for workspace synchronization.',
    });
    const view = mountKit((ctx) =>
      renderField(ctx, {
        id: 'fld-basic',
        label: 'Relay endpoint',
        help: 'Used for workspace synchronization.',
        tooltip: 'Primary relay address',
        controlZone: div().id(aria.id).child('wss://relay.local'),
      }),
    );

    try {
      const root = view.root();
      expect(fieldPrimitive.definitionName).toBe('field');
      expect(roleOfNode(root)).toBe('group');
      expect(gpuiRoleOfNode(root)).toBe('group');
      expect(attrOfNode(root, 'aria-labelledby')).toBe('fld-basic-label');
      expect(attrOfNode(root, 'data-invalid')).toBeUndefined();
      expect(attrOfNode(root, 'data-disabled')).toBeUndefined();
      expect(attrOfNode(root, 'data-required')).toBeUndefined();
      expect(root.tooltipText).toBe('Primary relay address');
      expect(findDuplicateIds(root)).toEqual([]);

      const header = findNodesBySlot(root, 'field-header')[0];
      expect(header).toBeDefined();
      if (header !== undefined) {
        const composedLabels = findNodesBySlot(header, 'label');
        expect(composedLabels.length).toBe(1);
        const labelNode = composedLabels[0];
        expect(labelNode).toBeDefined();
        if (labelNode !== undefined) {
          expect(labelNode.idName).toBe('fld-basic-label');
          expect(attrOfNode(labelNode, 'data-for')).toBe('fld-basic-control');
          expect(collectNodeText(labelNode)).toEqual(['Relay endpoint']);
        }
      }

      const controlWrap = findNodesBySlot(root, 'field-control')[0];
      expect(controlWrap).toBeDefined();
      expect(findNodeById(root, 'fld-basic-control')).not.toBeNull();

      const helpNodes = findNodesBySlot(root, 'field-help');
      expect(helpNodes.length).toBe(1);
      const helpNode = helpNodes[0];
      expect(helpNode).toBeDefined();
      if (helpNode !== undefined) {
        expect(helpNode.idName).toBe('fld-basic-help');
        expect(collectNodeText(helpNode)).toEqual(['Used for workspace synchronization.']);
        expect(readLastCallArg(helpNode, 'text_color')).toBe(tokens.colors.soft);
        expect(helpNode.calls.some((c) => c.method === 'whitespace_normal')).toBe(true);
      }

      expect(findNodesBySlot(root, 'field-error')).toEqual([]);
      expect(findNodesBySlot(root, 'field-meta')).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('resolves deterministic ARIA links combining helpId and errorId across helper and primitive API', () => {
    expect(
      resolveFieldAriaProps('acct', {
        label: 'Account name',
        help: 'Lowercase letters and hyphens.',
        error: 'Account name is already taken.',
        required: true,
        disabled: false,
      }),
    ).toEqual({
      id: 'acct-control',
      ariaLabelledBy: 'acct-label',
      ariaDescribedBy: 'acct-help acct-error',
      invalid: true,
      required: true,
      disabled: false,
    });

    expect(
      resolveFieldAriaProps('acct', {
        controlId: 'custom-acct-input',
        help: 'Help only.',
      }),
    ).toEqual({
      id: 'custom-acct-input',
      ariaLabelledBy: undefined,
      ariaDescribedBy: 'acct-help',
      invalid: false,
      required: false,
      disabled: false,
    });

    expect(
      resolveFieldAriaProps('acct', {
        label: 'Token',
        error: 'Expired token.',
      }),
    ).toEqual({
      id: 'acct-control',
      ariaLabelledBy: 'acct-label',
      ariaDescribedBy: 'acct-error',
      invalid: true,
      required: false,
      disabled: false,
    });

    expect(
      resolveFieldAriaProps('acct', {
        invalid: true,
        disabled: true,
      }),
    ).toEqual({
      id: 'acct-control',
      ariaLabelledBy: undefined,
      ariaDescribedBy: undefined,
      invalid: true,
      required: false,
      disabled: true,
    });

    const inst = fieldPrimitive.create({
      id: 'api-field',
      label: 'Cluster region',
      controlId: 'region-select',
      help: 'Select the closest cluster.',
      error: 'Region is required.',
      required: true,
    });
    expect(inst.api.getIds()).toEqual({
      labelId: 'api-field-label',
      controlId: 'region-select',
      helpId: 'api-field-help',
      errorId: 'api-field-error',
    });
    expect(inst.api.getControlAria()).toEqual({
      id: 'region-select',
      ariaLabelledBy: 'api-field-label',
      ariaDescribedBy: 'api-field-help api-field-error',
      invalid: true,
      required: true,
      disabled: false,
    });
    expect(inst.api.hasLabel()).toBe(true);
    expect(inst.api.hasHelp()).toBe(true);
    expect(inst.api.hasError()).toBe(true);
    expect(inst.api.isRequired()).toBe(true);
    expect(inst.api.isDisabled()).toBe(false);
    expect(inst.api.isInvalid()).toBe(true);

    inst.setOptions({
      id: 'api-field',
      label: 'Cluster region',
      disabled: true,
    });
    expect(inst.api.hasHelp()).toBe(false);
    expect(inst.api.hasError()).toBe(false);
    expect(inst.api.isInvalid()).toBe(false);
    expect(inst.api.isDisabled()).toBe(true);
    expect(inst.api.getControlAria().ariaDescribedBy).toBeUndefined();
    inst.destroy();
  });

  test('mounts error part with role="alert", leading "!" glyph, and danger tone only when error text exists', () => {
    const tokens = resolveKitTokens();
    const withError = mountKit((ctx) =>
      renderField(ctx, {
        id: 'fld-err',
        label: 'Branch name',
        required: true,
        error: 'Branch name cannot contain spaces.',
        controlZone: div().id('fld-err-control').child('bad branch'),
      }),
    );

    try {
      const root = withError.root();
      expect(attrOfNode(root, 'data-invalid')).toBe('');
      expect(attrOfNode(root, 'data-required')).toBe('');

      const requiredMarks = findNodesBySlot(root, 'label-required');
      expect(requiredMarks.length).toBe(1);
      expect(requiredMarks[0] !== undefined ? collectNodeText(requiredMarks[0]) : []).toEqual([
        '*',
      ]);

      const errorNodes = findNodesBySlot(root, 'field-error');
      expect(errorNodes.length).toBe(1);
      const errorNode = errorNodes[0];
      expect(errorNode).toBeDefined();
      if (errorNode !== undefined) {
        expect(errorNode.idName).toBe('fld-err-error');
        expect(roleOfNode(errorNode)).toBe('alert');
        expect(gpuiRoleOfNode(errorNode)).toBe('alert');
        expect(attrOfNode(errorNode, 'aria-live')).toBe('assertive');
        expect(readLastCallArg(errorNode, 'text_color')).toBe(tokens.colors.danger);
        expect(errorNode.calls.some((c) => c.method === 'whitespace_normal')).toBe(true);
        expect(collectNodeText(errorNode)).toEqual(['!', 'Branch name cannot contain spaces.']);

        const msgNode = findNodeById(errorNode, 'fld-err-error-text');
        expect(msgNode).not.toBeNull();
        expect(msgNode?.calls.some((c) => c.method === 'whitespace_normal')).toBe(true);
      }
    } finally {
      withError.dispose();
    }

    const emptyError = mountKit((ctx) =>
      renderField(ctx, {
        id: 'fld-no-err',
        label: 'Branch name',
        invalid: true,
        error: '   ',
        controlZone: div().id('fld-no-err-control').child('main'),
      }),
    );

    try {
      expect(attrOfNode(emptyError.root(), 'data-invalid')).toBe('');
      expect(findNodesBySlot(emptyError.root(), 'field-error')).toEqual([]);
    } finally {
      emptyError.dispose();
    }
  });

  test('propagates disabled, required, optionalText, metaZone, and density to composed parts without fading root', () => {
    const tokens = resolveKitTokens();
    const disabledOptional = mountKit(
      (ctx) =>
        renderField(ctx, {
          id: 'fld-disabled',
          label: 'Retention window',
          optionalText: 'Optional',
          metaZone: div().id('fld-disabled-count').child('0 / 32'),
          help: 'Defaults to 30 days.',
          error: 'Must be greater than zero.',
          disabled: true,
          controlZone: renderSlider(ctx, {
            id: 'fld-disabled-control',
            defaultValue: 30,
            disabled: true,
            ariaLabel: 'Retention window',
          }),
        }),
      { density: 'compact' },
    );

    try {
      const root = disabledOptional.root();
      expect(attrOfNode(root, 'data-disabled')).toBe('');
      expect(attrOfNode(root, 'data-invalid')).toBe('');
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s2);

      const labelNode = findNodesBySlot(root, 'label')[0];
      expect(labelNode !== undefined ? attrOfNode(labelNode, 'data-disabled') : undefined).toBe('');
      const captionNode = findNodesBySlot(root, 'label-caption')[0];
      expect(
        captionNode !== undefined ? readLastCallArg(captionNode, 'text_color') : undefined,
      ).toBe(tokens.colors.disabled);

      const metaNode = findNodesBySlot(root, 'field-meta')[0];
      expect(metaNode).toBeDefined();
      if (metaNode !== undefined) {
        expect(collectNodeText(metaNode)).toEqual(['Optional', '0 / 32']);
        expect(readLastCallArg(metaNode, 'text_color')).toBe(tokens.colors.disabled);
      }

      const helpNode = findNodesBySlot(root, 'field-help')[0];
      expect(helpNode !== undefined ? readLastCallArg(helpNode, 'text_color') : undefined).toBe(
        tokens.colors.disabled,
      );

      const errorNode = findNodesBySlot(root, 'field-error')[0];
      expect(errorNode !== undefined ? readLastCallArg(errorNode, 'text_color') : undefined).toBe(
        tokens.colors.disabled,
      );
      expect(findDuplicateIds(root)).toEqual([]);
    } finally {
      disabledOptional.dispose();
    }

    const requiredSuppressesOptional = mountKit((ctx) =>
      renderField(ctx, {
        id: 'fld-req-opt',
        label: 'Auto-sync',
        required: true,
        optionalText: 'Optional',
        density: 'regular',
        controlZone: renderSwitch(ctx, {
          id: 'fld-req-opt-control',
          defaultChecked: true,
          label: 'Active',
        }),
      }),
    );

    try {
      const root = requiredSuppressesOptional.root();
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s4);
      expect(findNodeById(root, 'fld-req-opt-optional')).toBeNull();
      expect(findNodesBySlot(root, 'field-meta')).toEqual([]);
      expect(findNodesBySlot(root, 'label-required').length).toBe(1);
    } finally {
      requiredSuppressesOptional.dispose();
    }
  });

  test('renders every scene in FIELD_CATALOGUE_ENTRY with category text-entry and zero duplicate IDs', () => {
    expect(FIELD_CATALOGUE_ENTRY.id).toBe('field');
    expect(FIELD_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(FIELD_CATALOGUE_ENTRY.parts).toEqual([
      'root',
      'header',
      'meta',
      'control',
      'help',
      'error',
    ]);
    expect(FIELD_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of FIELD_CATALOGUE_ENTRY.scenes) {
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
