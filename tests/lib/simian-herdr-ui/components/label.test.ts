import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { labelPrimitive, renderLabel } = await import(
  '../../../../src/lib/simian-herdr-ui/components/label/label.ts'
);
const { LABEL_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/label/scene.ts'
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

describe('components/label', () => {
  test('renders soft wrapping caption, non-focusable root, baseline alignment, and optional data-for', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-basic',
        text: 'Workspace name',
        forId: 'input-workspace',
        tooltip: 'Displayed in workspace switcher',
      }),
    );

    try {
      const root = view.root();
      expect(labelPrimitive.definitionName).toBe('label');
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });
      expect(attrOfNode(root, 'data-for')).toBe('input-workspace');
      expect(attrOfNode(root, 'data-required')).toBeUndefined();
      expect(attrOfNode(root, 'data-disabled')).toBeUndefined();
      expect(attrOfNode(root, 'data-pending')).toBeUndefined();
      expect(root.tooltipText).toBe('Displayed in workspace switcher');
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s4);
      expect(readLastCallArg(root, 'pb')).toBe(tokens.space.s4);
      expect(root.calls.some((call) => call.method === 'items_baseline')).toBe(true);

      const captions = findNodesBySlot(root, 'label-caption');
      expect(captions.length).toBe(1);
      const caption = captions[0];
      expect(caption).toBeDefined();
      if (caption !== undefined) {
        expect(collectNodeText(caption)).toEqual(['Workspace name']);
        expect(readLastCallArg(caption, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(caption, 'text_size')).toBe(tokens.fontSize.sm);
        expect(readLastCallArg(caption, 'line_height')).toBe(`${tokens.lineHeight.sm}px`);
        expect(readLastCallArg(caption, 'font_weight')).toBe(tokens.fontWeight.medium);
        expect(caption.calls.some((call) => call.method === 'whitespace_normal')).toBe(true);
      }

      expect(findNodesBySlot(root, 'label-required')).toEqual([]);
      expect(findNodesBySlot(root, 'label-spinner')).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('renders required indicator with default and custom marks in foreground ink', () => {
    const tokens = resolveKitTokens();
    const defaultMark = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-req',
        text: 'Release tag',
        required: true,
      }),
    );

    try {
      const root = defaultMark.root();
      expect(attrOfNode(root, 'data-required')).toBe('');
      expect(attrOfNode(root, 'data-for')).toBeUndefined();
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s4);

      const marks = findNodesBySlot(root, 'label-required');
      expect(marks.length).toBe(1);
      const mark = marks[0];
      expect(mark).toBeDefined();
      if (mark !== undefined) {
        expect(collectNodeText(mark)).toEqual(['*']);
        expect(roleOfNode(mark)).toBe('presentation');
        expect(attrOfNode(mark, 'aria-hidden')).toBe('true');
        expect(readLastCallArg(mark, 'text_color')).toBe(tokens.colors.foreground);
      }
    } finally {
      defaultMark.dispose();
    }

    const customMark = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-req-custom',
        text: 'API token',
        required: true,
        requiredMark: '(required)',
      }),
    );

    try {
      const marks = findNodesBySlot(customMark.root(), 'label-required');
      expect(marks.length).toBe(1);
      expect(marks[0] !== undefined ? collectNodeText(marks[0]) : []).toEqual(['(required)']);
    } finally {
      customMark.dispose();
    }
  });

  test('applies disabled ink on caption and required mark without fading the root container', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-disabled',
        text: 'Target architecture',
        required: true,
        disabled: true,
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'data-disabled')).toBe('');
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });

      const caption = findNodesBySlot(root, 'label-caption')[0];
      const mark = findNodesBySlot(root, 'label-required')[0];
      expect(caption).toBeDefined();
      expect(mark).toBeDefined();
      if (caption !== undefined) {
        expect(readLastCallArg(caption, 'text_color')).toBe(tokens.colors.disabled);
      }
      if (mark !== undefined) {
        expect(readLastCallArg(mark, 'text_color')).toBe(tokens.colors.disabled);
      }
    } finally {
      view.dispose();
    }
  });

  test('renders pending indicator slot when pending and honors reducedMotion static mark', () => {
    const tokens = resolveKitTokens();
    const animated = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-pending',
        text: 'Signing identity',
        pending: true,
      }),
    );

    try {
      const root = animated.root();
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      expect(attrOfNode(root, 'data-pending')).toBe('');

      const spinners = findNodesBySlot(root, 'label-spinner');
      expect(spinners.length).toBe(1);
      const spinner = spinners[0];
      expect(spinner).toBeDefined();
      if (spinner !== undefined) {
        expect(roleOfNode(spinner)).toBe('presentation');
        expect(readLastCallArg(spinner, 'text_color')).toBe(tokens.colors.accent);
        const indicator = spinner.childNodes[0];
        expect(indicator).toBeDefined();
        if (indicator !== undefined) {
          expect(indicator.calls.some((call) => call.method === 'frames')).toBe(true);
        }
      }
    } finally {
      animated.dispose();
    }

    const reduced = mountKit(
      (ctx) =>
        renderLabel(ctx, {
          id: 'lbl-pending-rm',
          text: 'Signing identity',
          pending: true,
          disabled: true,
        }),
      { reducedMotion: true },
    );

    try {
      const spinner = findNodesBySlot(reduced.root(), 'label-spinner')[0];
      expect(spinner).toBeDefined();
      if (spinner !== undefined) {
        expect(readLastCallArg(spinner, 'text_color')).toBe(tokens.colors.disabled);
        expect(collectNodeText(spinner)).toEqual(['…']);
      }
    } finally {
      reduced.dispose();
    }
  });

  test('supports compact and regular density, explicit size tiers, and nowrap override', () => {
    const tokens = resolveKitTokens();
    const compact = mountKit(
      (ctx) =>
        renderLabel(ctx, {
          id: 'lbl-compact',
          text: 'Compact label',
          required: true,
        }),
      { density: 'compact' },
    );

    try {
      const root = compact.root();
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s4);
      expect(readLastCallArg(root, 'pb')).toBe(tokens.space.s2);
      const caption = findNodesBySlot(root, 'label-caption')[0];
      expect(caption !== undefined ? readLastCallArg(caption, 'text_size') : undefined).toBe(
        tokens.fontSize.xs,
      );
    } finally {
      compact.dispose();
    }

    const largeNowrap = mountKit((ctx) =>
      renderLabel(ctx, {
        id: 'lbl-large',
        text: 'Large single-line label',
        size: 'lg',
        wrap: false,
      }),
    );

    try {
      const caption = findNodesBySlot(largeNowrap.root(), 'label-caption')[0];
      expect(caption).toBeDefined();
      if (caption !== undefined) {
        expect(readLastCallArg(caption, 'text_size')).toBe(tokens.fontSize.md);
        expect(readLastCallArg(caption, 'line_height')).toBe(`${tokens.lineHeight.body}px`);
        expect(caption.calls.some((call) => call.method === 'whitespace_nowrap')).toBe(true);
        expect(caption.calls.some((call) => call.method === 'whitespace_normal')).toBe(false);
      }
    } finally {
      largeNowrap.dispose();
    }
  });

  test('syncs primitive options and renders every scene in LABEL_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = labelPrimitive.create({ id: 'lbl-sync', text: 'Initial' });
    expect(inst.api.getText()).toBe('Initial');
    expect(inst.api.getForId()).toBeUndefined();
    expect(inst.api.isRequired()).toBe(false);
    expect(inst.api.getRequiredMark()).toBe('*');
    expect(inst.api.isDisabled()).toBe(false);
    expect(inst.api.isPending()).toBe(false);

    inst.setOptions({
      id: 'lbl-sync',
      text: 'Updated caption',
      forId: 'field-target',
      required: true,
      requiredMark: '†',
      disabled: true,
      pending: true,
    });
    expect(inst.api.getText()).toBe('Updated caption');
    expect(inst.api.getForId()).toBe('field-target');
    expect(inst.api.isRequired()).toBe(true);
    expect(inst.api.getRequiredMark()).toBe('†');
    expect(inst.api.isDisabled()).toBe(true);
    expect(inst.api.isPending()).toBe(true);
    inst.destroy();

    expect(LABEL_CATALOGUE_ENTRY.category).toBe('basics');
    expect(LABEL_CATALOGUE_ENTRY.parts).toEqual(['root', 'caption', 'required', 'spinner']);
    for (const scene of LABEL_CATALOGUE_ENTRY.scenes) {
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
