import { describe, expect, test } from 'bun:test';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createRatingController, ratingPrimitive, renderRating } = await import(
  '../../../../src/lib/simian-herdr-ui/components/rating/rating.ts'
);
const { RATING_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/rating/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/rating', () => {
  test('distinguishes unrated (null), explicit zero (0), and 1..max scores with distinct caption and attributes', () => {
    const unrated = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-unrated', ariaLabel: 'Unrated', value: null }),
    );
    expect(attrOfNode(unrated.root(), 'data-state')).toBe('unrated');
    expect(attrOfNode(unrated.root(), 'data-value')).toBe('unrated');
    expect(collectNodeText(unrated.root())).toContain('Unrated');
    expect(findNodesByRole(unrated.root(), ['radio']).length).toBe(5);
    expect(
      findNodesBySlot(unrated.root(), 'rating-mark').every(
        (m) => attrOfNode(m, 'aria-checked') === 'false',
      ),
    ).toBe(true);
    unrated.dispose();

    const zero = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-zero', ariaLabel: 'Zero', allowZero: true, value: 0 }),
    );
    expect(attrOfNode(zero.root(), 'data-state')).toBe('zero');
    expect(attrOfNode(zero.root(), 'data-value')).toBe('0');
    expect(collectNodeText(zero.root())).toContain('0/5');
    zero.dispose();

    const rated = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-rated', ariaLabel: 'Rated', value: 4 }),
    );
    expect(attrOfNode(rated.root(), 'data-state')).toBe('rated');
    expect(attrOfNode(rated.root(), 'data-value')).toBe('4');
    expect(collectNodeText(rated.root())).toContain('4/5');
    const mark4 = findNodeById(rated.root(), 'rt-rated-mark-4');
    const mark5 = findNodeById(rated.root(), 'rt-rated-mark-5');
    expect(mark4 !== null && attrOfNode(mark4, 'aria-checked')).toBe('true');
    expect(mark4 !== null && attrOfNode(mark4, 'data-state')).toBe('committed');
    expect(mark5 !== null && attrOfNode(mark5, 'data-state')).toBe('empty');
    rated.dispose();
  });

  test('tracks hover preview independently of committed value, including preview below committed score', () => {
    const previews: Array<number | null> = [];
    const view = mountKit((ctx) =>
      renderRating(ctx, {
        id: 'rt-preview',
        ariaLabel: 'Quality',
        defaultValue: 4,
        onPreviewChange: (p) => previews.push(p),
      }),
    );

    try {
      const opacities = () =>
        findNodesBySlot(view.root(), 'rating-glyph').map((node) =>
          readLastCallArg(node, 'opacity'),
        );
      expect(opacities()).toEqual([1, 1, 1, 1, 0.9]);
      const mark2 = findNodeById(view.root(), 'rt-preview-mark-2');
      expect(mark2).not.toBeNull();
      if (mark2 === null) return;

      const onHover = readLastCallArg(mark2, 'on_hover') as
        | ((hovered: boolean, cx: ReturnType<typeof makeFakeContext>) => void)
        | undefined;
      expect(typeof onHover).toBe('function');

      onHover?.(true, makeFakeContext());
      view.rerender();

      expect(attrOfNode(view.root(), 'data-value')).toBe('4');
      expect(attrOfNode(view.root(), 'data-preview')).toBe('2');
      expect(opacities()).toEqual([1, 1, 0.68, 0.68, 0.9]);
      for (const glyph of findNodesBySlot(view.root(), 'rating-glyph')) {
        expect(readLastCallArg(glyph, 'transition')).toBe('opacity');
      }
      expect(collectNodeText(view.root())).toContain('2/5');

      const m2 = findNodeById(view.root(), 'rt-preview-mark-2');
      const m4 = findNodeById(view.root(), 'rt-preview-mark-4');
      const m5 = findNodeById(view.root(), 'rt-preview-mark-5');
      expect(m2 !== null && attrOfNode(m2, 'data-state')).toBe('committed-preview');
      expect(m4 !== null && attrOfNode(m4, 'data-state')).toBe('committed-above-preview');
      expect(m5 !== null && attrOfNode(m5, 'data-state')).toBe('empty');

      onHover?.(false, makeFakeContext());
      view.rerender();

      expect(attrOfNode(view.root(), 'data-preview')).toBeUndefined();
      expect(collectNodeText(view.root())).toContain('4/5');
      expect(previews).toEqual([2, null]);
      expect(opacities()).toEqual([1, 1, 1, 1, 0.9]);
    } finally {
      view.dispose();
    }
  });

  test('supports ArrowLeft, ArrowRight, Home, End, 0, Backspace, click clearing, and controller API', () => {
    const controller = createRatingController();
    const changes: Array<{ value: number | null; reason: string; source: string }> = [];

    const view = mountKit((ctx) =>
      renderRating(ctx, {
        id: 'rt-kbd',
        ariaLabel: 'Score',
        defaultValue: null,
        allowZero: true,
        clearable: true,
        showClear: true,
        controller,
        onValueChange: (value, details) => {
          changes.push({ value, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      view.focus('rt-kbd-mark-1');
      view.pressKey('ArrowRight');
      expect(attrOfNode(view.root(), 'data-value')).toBe('1');

      view.pressKey('ArrowRight');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2');

      view.pressKey('End');
      expect(attrOfNode(view.root(), 'data-value')).toBe('5');
      expect(view.focusedId()).toBe('rt-kbd-mark-5');

      view.pressKey('ArrowLeft');
      expect(attrOfNode(view.root(), 'data-value')).toBe('4');

      view.pressKey('Home');
      expect(attrOfNode(view.root(), 'data-value')).toBe('0');

      view.pressKey('ArrowRight');
      expect(attrOfNode(view.root(), 'data-value')).toBe('1');

      view.pressKey('0');
      expect(attrOfNode(view.root(), 'data-value')).toBe('0');

      view.pressKey('Backspace');
      expect(attrOfNode(view.root(), 'data-value')).toBe('unrated');

      view.click('rt-kbd-mark-3');
      expect(attrOfNode(view.root(), 'data-value')).toBe('3');

      view.click('rt-kbd-mark-3');
      expect(attrOfNode(view.root(), 'data-value')).toBe('unrated');

      controller.call((api) => api.setValue(4));
      view.rerender();
      expect(attrOfNode(view.root(), 'data-value')).toBe('4');

      view.click('rt-kbd-clear');
      expect(attrOfNode(view.root(), 'data-value')).toBe('unrated');

      expect(changes.length).toBeGreaterThanOrEqual(8);
      expect(ratingPrimitive.definitionName).toBe('rating');
    } finally {
      view.dispose();
    }
  });

  test('guards readOnly, disabled, and pending states against edits while preserving value', () => {
    const readOnly = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-ro', ariaLabel: 'Locked', value: 3, readOnly: true }),
    );
    expect(attrOfNode(readOnly.root(), 'aria-readonly')).toBe('true');
    readOnly.click('rt-ro-mark-5');
    readOnly.focus('rt-ro-mark-3');
    readOnly.pressKey('ArrowRight');
    expect(attrOfNode(readOnly.root(), 'data-value')).toBe('3');
    expect(readOnly.focusedId()).toBe('rt-ro-mark-4');
    readOnly.dispose();

    const disabled = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-dis', ariaLabel: 'Disabled', value: 2, disabled: true }),
    );
    expect(attrOfNode(disabled.root(), 'aria-disabled')).toBe('true');
    disabled.click('rt-dis-mark-5');
    expect(attrOfNode(disabled.root(), 'data-value')).toBe('2');
    disabled.dispose();

    const pending = mountKit((ctx) =>
      renderRating(ctx, { id: 'rt-pend', ariaLabel: 'Saving', value: 4, pending: true }),
    );
    expect(attrOfNode(pending.root(), 'aria-busy')).toBe('true');
    expect(findNodesBySlot(pending.root(), 'rating-spinner').length).toBe(1);
    pending.click('rt-pend-mark-1');
    expect(attrOfNode(pending.root(), 'data-value')).toBe('4');
    pending.dispose();
  });

  test('renders every scene in RATING_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of RATING_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
