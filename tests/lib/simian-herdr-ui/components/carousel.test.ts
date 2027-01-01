import { describe, expect, test } from 'bun:test';
import type { CarouselChangeReason } from '../../../../src/lib/simian-herdr-ui/components/carousel/carousel.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { carouselPrimitive, createCarouselController, renderCarousel } = await import(
  '../../../../src/lib/simian-herdr-ui/components/carousel/carousel.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  isNodeDisabled,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const SAMPLE_ITEMS = [
  { id: 'galaxy', caption: 'Outer Rim', src: 'mods/simian-space/galaxy.webp' },
  { id: 'planet-0', caption: 'Kepler Basin', src: 'mods/simian-space/planet-0.webp' },
  { id: 'planet-1', caption: 'Verdant Orbit', src: 'mods/simian-space/planet-1.webp' },
  { id: 'missing', caption: 'Signal Lost', src: null },
] as const;

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const found = findNodeById(root, id);
  if (found === null) {
    throw new Error(`Expected node "#${id}" to be present`);
  }
  return found;
}

describe('components/carousel', () => {
  test('clipped slides retain artwork but no press handlers or caption controls', () => {
    const view = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'strip',
        visibleSlides: 1,
        items: SAMPLE_ITEMS.map((item) => ({
          ...item,
          captionZone: renderButton(ctx, { id: `action-${item.id}`, label: item.caption }),
        })),
      }),
    );
    try {
      const hidden = (key: string) => {
        const slide = requireNode(view.root(), `strip-slide-${key}`);
        expect(slide.onClick).toBeNull();
        expect(slide.onKeyDown).toBeNull();
        expect(attrOfNode(slide, 'aria-hidden')).toBe('true');
        expect(findNodeById(slide, `action-${key}`)).toBeNull();
        expect(view.tabStops()).not.toContain(slide);
      };
      hidden('planet-0');
      view.focus('strip-slide-galaxy');
      view.pressKey('ArrowRight');
      hidden('galaxy');
      expect(view.focusedId()).toBe('strip-slide-planet-0');
      expect(findNodeById(view.root(), 'action-planet-0')).not.toBeNull();
      view.click('strip-next');
      hidden('planet-0');
      expect(tabStopInfoOf(requireNode(view.root(), 'strip-slide-planet-1')).tabStop).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('keeps the selected tile visible across a two-tile window', () => {
    const view = mountKit((ctx) =>
      renderCarousel(ctx, { id: 'window', items: SAMPLE_ITEMS, visibleSlides: 2 }),
    );
    try {
      const track = () => requireNode(view.root(), 'window-track');
      const offset = () => track().calls.find((c) => c.method === 'left')?.args[0];
      expect(findNodesBySlot(track(), 'carousel-slide')).toHaveLength(4);
      expect(offset()).toBe(0);
      expect(
        track().calls.find((c) => c.method === 'transition' && c.args[0] === 'left')?.args[1],
      ).toMatchObject({
        duration: simianSpaceTokens().motion.normalMs,
        easing: 'ease-out',
      });
      expect(
        requireNode(view.root(), 'window-viewport').calls.some(
          (c) => c.method === 'overflow_hidden',
        ),
      ).toBe(true);
      view.click('window-next');
      expect(offset()).toBe(-152);
      view.click('window-next');
      view.click('window-next');
      expect(offset()).toBe(-304);
      view.click('window-previous');
      expect(offset()).toBe(-304);
      expect(attrOfNode(requireNode(view.root(), 'window-slide-planet-1'), 'aria-current')).toBe(
        'true',
      );
      expect(collectNodeText(requireNode(view.root(), 'window-position'))).toEqual(['3 / 4']);
      view.click('window-previous');
      expect(offset()).toBe(-152);
      expect(attrOfNode(requireNode(view.root(), 'window-slide-planet-0'), 'aria-current')).toBe(
        'true',
      );
    } finally {
      view.dispose();
    }
  });
  test('uses compact geometry and immediate positioning when motion is reduced', () => {
    const view = mountKit((ctx) =>
      renderCarousel(
        { ...ctx, reducedMotion: true, density: 'compact' },
        { id: 'quiet', items: SAMPLE_ITEMS, visibleSlides: 1, loop: true },
      ),
    );
    try {
      view.click('quiet-previous');
      const track = requireNode(view.root(), 'quiet-track');
      expect(track.calls.find((c) => c.method === 'left')?.args[0]).toBe(-360);
      expect(track.calls.some((c) => c.method === 'transition')).toBe(false);
      view.click('quiet-next');
      expect(
        requireNode(view.root(), 'quiet-track').calls.find((c) => c.method === 'left')?.args[0],
      ).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('keeps the final slide in view after the viewport narrows', () => {
    const view = mountKit((ctx) =>
      renderCarousel(ctx, { id: 'resize', items: SAMPLE_ITEMS, defaultIndex: 3 }),
    );
    try {
      const viewport = requireNode(view.root(), 'resize-viewport');
      const measure = 'onSizeChange' in viewport ? viewport.onSizeChange : undefined;
      if (typeof measure !== 'function') throw new Error('Missing viewport observer');
      measure({ width: 200, height: 100 }, { notify: () => view.rerender() });
      expect(
        requireNode(view.root(), 'resize-track').calls.find((c) => c.method === 'left')?.args[0],
      ).toBe(-400);
    } finally {
      view.dispose();
    }
  });

  test('renders semantic region, outside disc controls, slides, media, captions, and position readout', () => {
    const view = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-basic',
        label: 'Sector imagery',
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      const root = view.root();
      expect(roleOfNode(root)).toBe('region');
      expect(attrOfNode(root, 'aria-roledescription')).toBe('carousel');
      expect(attrOfNode(root, 'aria-label')).toBe('Sector imagery');
      expect(findDuplicateIds(root)).toEqual([]);

      const prevBtn = requireNode(root, 'car-basic-previous');
      const nextBtn = requireNode(root, 'car-basic-next');
      const pos = requireNode(root, 'car-basic-position');

      expect(roleOfNode(prevBtn)).toBe('button');
      expect(roleOfNode(nextBtn)).toBe('button');
      expect(isNodeDisabled(prevBtn)).toBe(true);
      expect(tabStopInfoOf(prevBtn).tabStop).toBe(false);
      expect(isNodeDisabled(nextBtn)).toBe(false);
      expect(tabStopInfoOf(nextBtn)).toEqual({ tabIndex: 0, tabStop: true });
      expect(collectNodeText(pos)).toEqual(['1 of 4']);

      const slides = findNodesBySlot(root, 'carousel-slide');
      expect(slides.length).toBe(4);
      const firstSlide = slides[0];
      const secondSlide = slides[1];
      if (firstSlide === undefined || secondSlide === undefined) {
        throw new Error('Expected at least two carousel slides');
      }
      expect(roleOfNode(firstSlide)).toBe('group');
      expect(attrOfNode(firstSlide, 'aria-roledescription')).toBe('slide');
      expect(attrOfNode(firstSlide, 'aria-current')).toBe('true');
      expect(attrOfNode(firstSlide, 'tabindex')).toBe('0');
      expect(attrOfNode(secondSlide, 'tabindex')).toBe('-1');

      const readyMedia = requireNode(root, 'car-basic-media-galaxy');
      const missingMedia = requireNode(root, 'car-basic-media-missing');
      expect(findAllNodes(readyMedia).some((n) => n.kind === 'image')).toBe(true);
      expect(findAllNodes(missingMedia).some((n) => n.kind === 'image')).toBe(false);
      expect(collectNodeText(missingMedia)).toContain('Media unavailable');

      view.click('car-basic-next');
      expect(collectNodeText(requireNode(view.root(), 'car-basic-position'))).toEqual(['2 of 4']);
      expect(isNodeDisabled(requireNode(view.root(), 'car-basic-previous'))).toBe(false);
      expect(attrOfNode(requireNode(view.root(), 'car-basic-slide-planet-0'), 'aria-current')).toBe(
        'true',
      );
      expect(
        attrOfNode(requireNode(view.root(), 'car-basic-caption-planet-0'), 'data-selected'),
      ).toBe('');

      view.click('car-basic-next');
      view.click('car-basic-next');
      expect(collectNodeText(requireNode(view.root(), 'car-basic-position'))).toEqual(['4 of 4']);
      expect(isNodeDisabled(requireNode(view.root(), 'car-basic-next'))).toBe(true);
      expect(tabStopInfoOf(requireNode(view.root(), 'car-basic-next')).tabStop).toBe(false);

      view.click('car-basic-next');
      expect(collectNodeText(requireNode(view.root(), 'car-basic-position'))).toEqual(['4 of 4']);
    } finally {
      view.dispose();
    }
  });

  test('supports roving ArrowLeft, ArrowRight, Home, and End navigation and optional looping', () => {
    const nonLoop = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-keys',
        defaultIndex: 0,
        items: SAMPLE_ITEMS.slice(0, 3),
      }),
    );

    try {
      nonLoop.focus('car-keys-slide-galaxy');
      nonLoop.pressKey('ArrowLeft');
      expect(nonLoop.focusedId()).toBe('car-keys-slide-galaxy');
      expect(collectNodeText(requireNode(nonLoop.root(), 'car-keys-position'))).toEqual(['1 of 3']);

      nonLoop.pressKey('ArrowRight');
      expect(nonLoop.focusedId()).toBe('car-keys-slide-planet-0');
      expect(collectNodeText(requireNode(nonLoop.root(), 'car-keys-position'))).toEqual(['2 of 3']);

      nonLoop.pressKey('End');
      expect(nonLoop.focusedId()).toBe('car-keys-slide-planet-1');
      expect(collectNodeText(requireNode(nonLoop.root(), 'car-keys-position'))).toEqual(['3 of 3']);

      nonLoop.pressKey('Home');
      expect(nonLoop.focusedId()).toBe('car-keys-slide-galaxy');
      expect(collectNodeText(requireNode(nonLoop.root(), 'car-keys-position'))).toEqual(['1 of 3']);
    } finally {
      nonLoop.dispose();
    }

    const looping = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-loop',
        loop: true,
        defaultIndex: 0,
        items: SAMPLE_ITEMS.slice(0, 3),
      }),
    );

    try {
      expect(isNodeDisabled(requireNode(looping.root(), 'car-loop-previous'))).toBe(false);
      expect(isNodeDisabled(requireNode(looping.root(), 'car-loop-next'))).toBe(false);

      looping.click('car-loop-previous');
      expect(collectNodeText(requireNode(looping.root(), 'car-loop-position'))).toEqual(['3 of 3']);

      looping.click('car-loop-next');
      expect(collectNodeText(requireNode(looping.root(), 'car-loop-position'))).toEqual(['1 of 3']);

      looping.focus('car-loop-slide-galaxy');
      looping.pressKey('ArrowLeft');
      expect(looping.focusedId()).toBe('car-loop-slide-planet-1');
      expect(collectNodeText(requireNode(looping.root(), 'car-loop-position'))).toEqual(['3 of 3']);
    } finally {
      looping.dispose();
    }
  });

  test('disables both arrows for single-item carousels and renders placeholder when imageFailed is true', () => {
    const single = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-single',
        loop: true,
        items: [
          {
            id: 'failed-only',
            caption: 'Broken Relay',
            src: 'mods/simian-space/galaxy.webp',
            imageFailed: true,
            unavailableLabel: 'Unavailable art',
          },
        ],
      }),
    );

    try {
      expect(isNodeDisabled(requireNode(single.root(), 'car-single-previous'))).toBe(true);
      expect(isNodeDisabled(requireNode(single.root(), 'car-single-next'))).toBe(true);
      expect(collectNodeText(requireNode(single.root(), 'car-single-position'))).toEqual([
        '1 of 1',
      ]);

      const media = requireNode(single.root(), 'car-single-media-failed-only');
      expect(attrOfNode(media, 'data-state')).toBe('unavailable');
      expect(findAllNodes(media).some((n) => n.kind === 'image')).toBe(false);
      expect(collectNodeText(media)).toContain('Unavailable art');
    } finally {
      single.dispose();
    }
  });

  test('supports controlled index, cancelable onIndexChange details, and imperative controller', () => {
    let block = true;
    const log: Array<{ index: number; reason: CarouselChangeReason; source: string }> = [];
    const cancelable = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-cancel',
        defaultIndex: 0,
        onIndexChange: (nextIdx: number, details: ChangeDetails<CarouselChangeReason>) => {
          log.push({ index: nextIdx, reason: details.reason, source: details.source });
          if (block) {
            details.cancel();
          }
        },
        items: SAMPLE_ITEMS.slice(0, 3),
      }),
    );

    try {
      cancelable.click('car-cancel-next');
      expect(log).toEqual([{ index: 1, reason: 'next-press', source: 'pointer' }]);
      expect(collectNodeText(requireNode(cancelable.root(), 'car-cancel-position'))).toEqual([
        '1 of 3',
      ]);

      block = false;
      cancelable.click('car-cancel-slide-planet-1');
      expect(collectNodeText(requireNode(cancelable.root(), 'car-cancel-position'))).toEqual([
        '3 of 3',
      ]);
    } finally {
      cancelable.dispose();
    }

    let controlledIndex = 0;
    let allowUpdate = false;
    const controller = createCarouselController();
    const controlled = mountKit((ctx) =>
      renderCarousel(ctx, {
        id: 'car-ctrl',
        index: controlledIndex,
        controller,
        onIndexChange: (nextIdx: number) => {
          if (allowUpdate) {
            controlledIndex = nextIdx;
          }
        },
        items: SAMPLE_ITEMS.slice(0, 3),
      }),
    );

    try {
      controlled.click('car-ctrl-next');
      controlled.rerender();
      expect(collectNodeText(requireNode(controlled.root(), 'car-ctrl-position'))).toEqual([
        '1 of 3',
      ]);

      allowUpdate = true;
      controller.call((api) => api.last());
      controlled.rerender();
      expect(controlledIndex).toBe(2);
      expect(controller.call((api) => api.index())).toBe(2);
      expect(controller.call((api) => api.selectedKey())).toBe('planet-1');
      expect(controller.call((api) => api.isSelected(2))).toBe(true);
      expect(collectNodeText(requireNode(controlled.root(), 'car-ctrl-position'))).toEqual([
        '3 of 3',
      ]);
      expect(carouselPrimitive.definitionName).toBe('carousel');
    } finally {
      controlled.dispose();
    }
  });

  test('neutral skin resolves compact and regular landscape dimensions, disc arrows, and selected cyan caption edge through hover', () => {
    const tokens = simianSpaceTokens();
    const compactMedia = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'carousel',
      part: 'media',
      density: 'compact',
    });
    const regularMedia = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'carousel',
      part: 'media',
      density: 'regular',
    });
    expect(compactMedia.width).toBe(112);
    expect(compactMedia.height).toBe(64);
    expect(regularMedia.width).toBe(144);
    expect(regularMedia.height).toBe(80);

    const compactPrev = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'carousel',
      part: 'previous',
      density: 'compact',
    });
    const regularNext = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'carousel',
      part: 'next',
      density: 'regular',
    });
    expect(compactPrev.width).toBe(20);
    expect(compactPrev.height).toBe(20);
    expect(compactPrev.radius).toBe(tokens.radius.pill);
    expect(regularNext.width).toBe(24);
    expect(regularNext.height).toBe(24);

    const selectedCaption = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'carousel',
      part: 'caption',
      states: ['selected'],
    });
    expect(selectedCaption.edgeRules?.bottom?.color).toBe(tokens.colors.accent);
    expect(selectedCaption.edgeRules?.bottom?.width).toBe(tokens.stroke.strong);
    expect(selectedCaption.hover?.bg).toBe(tokens.colors.selectedHover);
    expect(selectedCaption.hover?.textColor).toBe(tokens.colors.foreground);
  });
});

describe('components/carousel tiles', () => {
  const tiles = {
    items: SAMPLE_ITEMS,
    slideSize: { width: 180, mediaWidth: 56, mediaHeight: 40 },
    captionPlacement: 'beside',
    showPosition: false,
    previousLabel: 'Previous item',
    nextLabel: 'Next item',
  } as const;

  test('sized tiles keep their size, lose the position, and name their arrows', () => {
    const view = mountKit((ctx) => renderCarousel(ctx, { ...tiles, id: 'tiles' }));
    try {
      const slide = requireNode(view.root(), 'tiles-slide-galaxy');
      expect(slide.calls.filter((c) => c.method === 'w').at(-1)?.args[0]).toBe(180);
      expect(findNodeById(view.root(), 'tiles-position')).toBeNull();
      expect(requireNode(view.root(), 'tiles-next').tooltipText).toBe('Next item');
    } finally {
      view.dispose();
    }
  });

  test('a press on a tile that the edge cuts brings all of it into view; one out of sight takes none', () => {
    const view = mountKit((ctx) => renderCarousel(ctx, { ...tiles, id: 'tiles-cut' }));
    try {
      const slide = (key: string) => requireNode(view.root(), `tiles-cut-slide-${key}`);
      const offset = () =>
        requireNode(view.root(), 'tiles-cut-track').calls.find((c) => c.method === 'left')?.args[0];
      const viewport = requireNode(view.root(), 'tiles-cut-viewport');
      const measure = 'onSizeChange' in viewport ? viewport.onSizeChange : undefined;
      if (typeof measure !== 'function') throw new Error('Missing viewport observer');
      measure({ width: 250, height: 100 }, { notify: () => view.rerender() });
      expect(offset()).toBe(0);
      expect(slide('planet-1').onClick).toBeNull();
      // It stays away from the keyboard, which goes from tile to tile.
      expect(view.tabStops()).not.toContain(slide('planet-0'));
      view.click('tiles-cut-slide-planet-0');
      expect(attrOfNode(slide('planet-0'), 'aria-current')).toBe('true');
      expect(offset()).toBe(-188);
      // The last tile ends with the strip, so that the one before it is cut at its left.
      view.click('tiles-cut-slide-planet-1');
      view.click('tiles-cut-slide-missing');
      expect(offset()).toBe(-494);
      view.click('tiles-cut-slide-planet-1');
      expect(offset()).toBe(-376);
    } finally {
      view.dispose();
    }
  });

  test('a press on an arrow reports the next index', () => {
    const seen: number[] = [];
    const view = mountKit((ctx) =>
      renderCarousel(ctx, { ...tiles, id: 'tiles-move', onIndexChange: (i) => seen.push(i) }),
    );
    try {
      view.click('tiles-move-next');
      expect(seen).toEqual([1]);
    } finally {
      view.dispose();
    }
  });
});
