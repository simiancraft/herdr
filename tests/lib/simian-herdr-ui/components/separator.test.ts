import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderSeparator, separatorPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/separator/separator.ts'
);
const { SEPARATOR_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/separator/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/separator', () => {
  test('renders horizontal and vertical orientations with aria-orientation and non-focusable root', () => {
    const tokens = resolveKitTokens();
    const horizontal = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-h',
      }),
    );

    try {
      const root = horizontal.root();
      expect(roleOfNode(root)).toBe('separator');
      expect(attrOfNode(root, 'aria-orientation')).toBe('horizontal');
      expect(attrOfNode(root, 'data-orientation')).toBe('horizontal');
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });

      const leadingRules = findNodesBySlot(root, 'separator-leadingRule');
      expect(leadingRules.length).toBe(1);
      const rule = leadingRules[0];
      expect(rule).toBeDefined();
      if (rule !== undefined) {
        expect(roleOfNode(rule)).toBe('presentation');
        expect(readLastCallArg(rule, 'bg')).toBe(tokens.colors.rule);
        expect(readLastCallArg(rule, 'h')).toBe(tokens.stroke.hairline);
        expect(rule.calls.some((call) => call.method === 'w_full')).toBe(true);
      }
      expect(separatorPrimitive.definitionName).toBe('separator');
    } finally {
      horizontal.dispose();
    }

    const vertical = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-v',
        orientation: 'vertical',
      }),
    );

    try {
      const root = vertical.root();
      expect(roleOfNode(root)).toBe('separator');
      expect(attrOfNode(root, 'aria-orientation')).toBe('vertical');
      expect(attrOfNode(root, 'data-orientation')).toBe('vertical');

      const leadingRules = findNodesBySlot(root, 'separator-leadingRule');
      expect(leadingRules.length).toBe(1);
      const rule = leadingRules[0];
      expect(rule).toBeDefined();
      if (rule !== undefined) {
        expect(readLastCallArg(rule, 'w')).toBe(tokens.stroke.hairline);
        expect(rule.calls.some((call) => call.method === 'h_full')).toBe(true);
      }
    } finally {
      vertical.dispose();
    }
  });

  test('sets aria-hidden when decorative (default) and exposes semantic aria-label when decorative is false', () => {
    const decorativeView = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-dec',
        caption: 'Hidden Break',
      }),
    );

    try {
      const root = decorativeView.root();
      expect(attrOfNode(root, 'aria-hidden')).toBe('true');
      expect(attrOfNode(root, 'aria-label')).toBeUndefined();
    } finally {
      decorativeView.dispose();
    }

    const semanticFromCaption = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-sem-caption',
        decorative: false,
        caption: 'Diagnostics',
      }),
    );

    try {
      const root = semanticFromCaption.root();
      expect(attrOfNode(root, 'aria-hidden')).toBeUndefined();
      expect(attrOfNode(root, 'aria-label')).toBe('Diagnostics');
      expect(readLastCallArg(root, 'accessibility_label')).toBe('Diagnostics');
    } finally {
      semanticFromCaption.dispose();
    }

    const semanticExplicit = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-sem-explicit',
        decorative: false,
        ariaLabel: 'Tool groups divider',
      }),
    );

    try {
      const root = semanticExplicit.root();
      expect(attrOfNode(root, 'aria-hidden')).toBeUndefined();
      expect(attrOfNode(root, 'aria-label')).toBe('Tool groups divider');
    } finally {
      semanticExplicit.dispose();
    }
  });

  test('renders a single unbroken rule without caption and splits cleanly with 8px gap when captioned', () => {
    const tokens = resolveKitTokens();
    const plain = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-single',
      }),
    );

    try {
      const root = plain.root();
      expect(findNodesBySlot(root, 'separator-leadingRule').length).toBe(1);
      expect(findNodesBySlot(root, 'separator-caption').length).toBe(0);
      expect(findNodesBySlot(root, 'separator-trailingRule').length).toBe(0);
      expect(root.childNodes.length).toBe(1);
    } finally {
      plain.dispose();
    }

    const captioned = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-captioned',
        caption: 'Details',
      }),
    );

    try {
      const root = captioned.root();
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s8);
      expect(root.childNodes.length).toBe(3);

      const leading = findNodesBySlot(root, 'separator-leadingRule');
      const captions = findNodesBySlot(root, 'separator-caption');
      const trailing = findNodesBySlot(root, 'separator-trailingRule');
      expect(leading.length).toBe(1);
      expect(captions.length).toBe(1);
      expect(trailing.length).toBe(1);

      const captionNode = captions[0];
      expect(captionNode).toBeDefined();
      if (captionNode !== undefined) {
        expect(collectNodeText(captionNode)).toEqual(['Details']);
        expect(readLastCallArg(captionNode, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(captionNode, 'text_size')).toBe(tokens.fontSize.xs);
      }

      const trailingNode = trailing[0];
      expect(trailingNode).toBeDefined();
      if (trailingNode !== undefined) {
        expect(roleOfNode(trailingNode)).toBe('presentation');
        expect(readLastCallArg(trailingNode, 'bg')).toBe(tokens.colors.rule);
      }
    } finally {
      captioned.dispose();
    }
  });

  test('applies 10px compact and 12px regular axis insets when inset is enabled', () => {
    const tokens = resolveKitTokens();

    const plainHorizontal = mountKit((ctx) =>
      renderSeparator(ctx, { id: 'sep-no-inset', orientation: 'horizontal' }),
    );
    expect(readLastCallArg(plainHorizontal.root(), 'px')).toBeUndefined();
    expect(readLastCallArg(plainHorizontal.root(), 'py')).toBeUndefined();
    plainHorizontal.dispose();

    const compactHorizontal = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-h-compact',
        orientation: 'horizontal',
        inset: true,
        density: 'compact',
      }),
    );
    expect(readLastCallArg(compactHorizontal.root(), 'px')).toBe(tokens.density.compact.rowInsetX);
    expect(readLastCallArg(compactHorizontal.root(), 'px')).toBe(10);
    compactHorizontal.dispose();

    const regularHorizontal = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-h-regular',
        orientation: 'horizontal',
        inset: true,
        density: 'regular',
      }),
    );
    expect(readLastCallArg(regularHorizontal.root(), 'px')).toBe(tokens.density.regular.rowInsetX);
    expect(readLastCallArg(regularHorizontal.root(), 'px')).toBe(12);
    regularHorizontal.dispose();

    const compactVerticalFromContext = mountKit(
      (ctx) =>
        renderSeparator(ctx, {
          id: 'sep-v-compact',
          orientation: 'vertical',
          inset: true,
        }),
      { density: 'compact' },
    );
    expect(readLastCallArg(compactVerticalFromContext.root(), 'py')).toBe(10);
    compactVerticalFromContext.dispose();

    const regularVertical = mountKit((ctx) =>
      renderSeparator(ctx, {
        id: 'sep-v-regular',
        orientation: 'vertical',
        inset: true,
      }),
    );
    expect(readLastCallArg(regularVertical.root(), 'py')).toBe(12);
    regularVertical.dispose();
  });

  test('syncs primitive options and renders every scene in SEPARATOR_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = separatorPrimitive.create({ id: 'sep-sync' });
    expect(inst.api.getOrientation()).toBe('horizontal');
    expect(inst.api.isDecorative()).toBe(true);
    expect(inst.api.isInset()).toBe(false);
    expect(inst.api.getCaption()).toBe('');

    inst.setOptions({
      id: 'sep-sync',
      orientation: 'vertical',
      decorative: false,
      inset: true,
      caption: 'Section',
    });
    expect(inst.api.getOrientation()).toBe('vertical');
    expect(inst.api.isDecorative()).toBe(false);
    expect(inst.api.isInset()).toBe(true);
    expect(inst.api.getCaption()).toBe('Section');
    inst.destroy();

    for (const scene of SEPARATOR_CATALOGUE_ENTRY.scenes) {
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
