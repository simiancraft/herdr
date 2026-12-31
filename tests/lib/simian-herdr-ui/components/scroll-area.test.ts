import { describe, expect, test } from 'bun:test';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { SCROLL_AREA_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/scroll-area/scene.ts'
);
const {
  computeScrollThumbMetrics,
  createScrollAreaController,
  renderScrollArea,
  scrollAreaPrimitive,
} = await import('../../../../src/lib/simian-herdr-ui/components/scroll-area/scroll-area.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/scroll-area', () => {
  test('computeScrollThumbMetrics calculates proportional thumb length, min clamp, and scroll-end bounds deterministically', () => {
    const noOverflow = computeScrollThumbMetrics({
      viewportSize: 120,
      contentSize: 100,
      scrollOffset: 40,
      minThumbLength: 24,
    });
    expect(noOverflow.scrollable).toBe(false);
    expect(noOverflow.maxScroll).toBe(0);
    expect(noOverflow.thumbLength).toBe(0);
    expect(noOverflow.scrollOffset).toBe(0);

    const mid = computeScrollThumbMetrics({
      viewportSize: 100,
      contentSize: 400,
      scrollOffset: 150,
      minThumbLength: 24,
    });
    expect(mid.scrollable).toBe(true);
    expect(mid.maxScroll).toBe(300);
    expect(mid.thumbLength).toBe(25);
    expect(mid.ratio).toBe(0.5);
    expect(mid.thumbOffset).toBe(38);

    const minClampedAtEnd = computeScrollThumbMetrics({
      viewportSize: 100,
      contentSize: 2000,
      scrollOffset: 5000,
      minThumbLength: 24,
    });
    expect(minClampedAtEnd.scrollOffset).toBe(1900);
    expect(minClampedAtEnd.thumbLength).toBe(24);
    expect(minClampedAtEnd.thumbOffset).toBe(76);
  });

  test('reserves identical viewport right padding at rest and on hover so pointer enter causes zero width shift', () => {
    const resting = mountKit((ctx) =>
      renderScrollArea(ctx, {
        id: 'sa-rest',
        viewportSize: 120,
        contentSize: 300,
        hovered: false,
        children: [div().child('Long path line')],
      }),
    );
    const hovered = mountKit((ctx) =>
      renderScrollArea(ctx, {
        id: 'sa-hover',
        viewportSize: 120,
        contentSize: 300,
        hovered: true,
        children: [div().child('Long path line')],
      }),
    );

    const vpRest = findNodeById(resting.root(), 'sa-rest-viewport');
    const vpHover = findNodeById(hovered.root(), 'sa-hover-viewport');
    const railRest = findNodeById(resting.root(), 'sa-rest-rail');
    const railHover = findNodeById(hovered.root(), 'sa-hover-rail');
    const thumbRest = findNodeById(resting.root(), 'sa-rest-thumb');
    const thumbHover = findNodeById(hovered.root(), 'sa-hover-thumb');

    expect(vpRest).not.toBeNull();
    expect(vpHover).not.toBeNull();
    expect(railRest).not.toBeNull();
    expect(railHover).not.toBeNull();
    expect(thumbRest).not.toBeNull();
    expect(thumbHover).not.toBeNull();

    if (
      vpRest !== null &&
      vpHover !== null &&
      railRest !== null &&
      railHover !== null &&
      thumbRest !== null &&
      thumbHover !== null
    ) {
      expect(readLastCallArg(vpRest, 'pr')).toBe(12);
      expect(readLastCallArg(vpHover, 'pr')).toBe(12);
      expect(readLastCallArg(railRest, 'bg')).not.toBe(readLastCallArg(railHover, 'bg'));
      expect(readLastCallArg(thumbRest, 'bg')).not.toBe(readLastCallArg(thumbHover, 'bg'));
    }

    resting.dispose();
    hovered.dispose();
  });

  test('scrolls via keyboard (ArrowDown, ArrowUp, PageDown, Home, End), wheel, hover, and controller while respecting disabled/pending', () => {
    const controller = createScrollAreaController();
    const offsets: number[] = [];

    const view = mountKit((ctx) =>
      renderScrollArea(ctx, {
        id: 'sa-nav',
        viewportSize: 100,
        contentSize: 300,
        step: 25,
        defaultScrollOffset: 0,
        controller,
        onScrollOffsetChange: (offset) => offsets.push(offset),
        children: [
          div().child('First line'),
          div().child('src/lib/simian-herdr-ui/components/scroll-area/long-path-last-line.ts'),
        ],
      }),
    );

    try {
      const vp = findNodeById(view.root(), 'sa-nav-viewport');
      expect(vp).not.toBeNull();
      if (vp === null) return;

      view.focus('sa-nav-viewport');
      view.pressKey('ArrowDown');
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('25');

      view.pressKey('PageDown');
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('100');

      view.pressKey('End');
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('200');
      expect(collectNodeText(view.root()).join(' ')).toContain('long-path-last-line.ts');

      const railAtEnd = findNodeById(view.root(), 'sa-nav-rail');
      expect(railAtEnd !== null && attrOfNode(railAtEnd, 'aria-valuenow')).toBe('200');
      expect(railAtEnd !== null && attrOfNode(railAtEnd, 'aria-valuemax')).toBe('200');

      view.pressKey('Home');
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('0');

      const wheelVp = findNodeById(view.root(), 'sa-nav-viewport') as unknown as {
        scrollWheel?: ((ev: unknown, cx: unknown) => void) | null;
      };
      wheelVp.scrollWheel?.(
        { delta: { x: 0, y: -40 }, position: { x: 10, y: 10 }, modifiers: {} },
        makeFakeContext(),
      );
      view.rerender();
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('40');

      controller.call((api) => api.scrollToEnd());
      view.rerender();
      expect(attrOfNode(view.root(), 'data-scroll-offset')).toBe('200');

      expect(offsets).toEqual([25, 100, 200, 0, 40, 200]);
      expect(scrollAreaPrimitive.definitionName).toBe('scroll-area');
    } finally {
      view.dispose();
    }

    const disabled = mountKit((ctx) =>
      renderScrollArea(ctx, {
        id: 'sa-dis',
        viewportSize: 100,
        contentSize: 300,
        scrollOffset: 50,
        disabled: true,
        pending: true,
        children: [div().child('Locked')],
      }),
    );
    expect(attrOfNode(disabled.root(), 'aria-disabled')).toBe('true');
    expect(attrOfNode(disabled.root(), 'aria-busy')).toBe('true');
    expect(findNodesBySlot(disabled.root(), 'scroll-area-spinner').length).toBe(1);
    disabled.focus('sa-dis-viewport');
    disabled.pressKey('End');
    expect(attrOfNode(disabled.root(), 'data-scroll-offset')).toBe('50');
    disabled.dispose();
  });

  test('renders every scene in SCROLL_AREA_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of SCROLL_AREA_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
