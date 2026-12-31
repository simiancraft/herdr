import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  computePaginationItems,
  createPaginationController,
  paginationPrimitive,
  renderPagination,
} = await import('../../../../src/lib/simian-herdr-ui/components/pagination/pagination.ts');
const { PAGINATION_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/pagination/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/pagination', () => {
  test('computePaginationItems builds clean ellipsis ranges without single-page ellipses', () => {
    expect(computePaginationItems(1, 1)).toEqual([{ kind: 'page', page: 1 }]);
    expect(computePaginationItems(3, 5)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'page', page: 2 },
      { kind: 'page', page: 3 },
      { kind: 'page', page: 4 },
      { kind: 'page', page: 5 },
    ]);
    expect(computePaginationItems(4, 12)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'page', page: 2 },
      { kind: 'page', page: 3 },
      { kind: 'page', page: 4 },
      { kind: 'page', page: 5 },
      { kind: 'ellipsis', id: 'gap-1' },
      { kind: 'page', page: 12 },
    ]);
    expect(computePaginationItems(6, 12)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'ellipsis', id: 'gap-1' },
      { kind: 'page', page: 5 },
      { kind: 'page', page: 6 },
      { kind: 'page', page: 7 },
      { kind: 'ellipsis', id: 'gap-2' },
      { kind: 'page', page: 12 },
    ]);
  });

  test('keeps both previous and next present at first and last pages with boundary disabled state', () => {
    const first = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-first', page: 1, totalPages: 12 }),
    );
    const prevAtFirst = findNodeById(first.root(), 'pg-first-previous');
    const nextAtFirst = findNodeById(first.root(), 'pg-first-next');
    expect(prevAtFirst).not.toBeNull();
    expect(nextAtFirst).not.toBeNull();
    if (prevAtFirst !== null && nextAtFirst !== null) {
      expect(isNodeDisabled(prevAtFirst)).toBe(true);
      expect(isNodeDisabled(nextAtFirst)).toBe(false);
    }
    first.dispose();

    const last = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-last', page: 12, totalPages: 12 }),
    );
    const prevAtLast = findNodeById(last.root(), 'pg-last-previous');
    const nextAtLast = findNodeById(last.root(), 'pg-last-next');
    expect(prevAtLast).not.toBeNull();
    expect(nextAtLast).not.toBeNull();
    if (prevAtLast !== null && nextAtLast !== null) {
      expect(isNodeDisabled(prevAtLast)).toBe(false);
      expect(isNodeDisabled(nextAtLast)).toBe(true);
    }
    last.dispose();
  });

  test('uses identical fixed caption min_w for 9 of 12 and 10 of 12 so flanking controls do not shift', () => {
    const nine = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-nine', page: 9, totalPages: 12 }),
    );
    const ten = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-ten', page: 10, totalPages: 12 }),
    );

    const cap9 = findNodeById(nine.root(), 'pg-nine-caption');
    const cap10 = findNodeById(ten.root(), 'pg-ten-caption');
    expect(cap9).not.toBeNull();
    expect(cap10).not.toBeNull();
    if (cap9 !== null && cap10 !== null) {
      expect(collectNodeText(cap9).join('')).toBe('9 of 12');
      expect(collectNodeText(cap10).join('')).toBe('10 of 12');
      const minW9 = readLastCallArg(cap9, 'min_w');
      const minW10 = readLastCallArg(cap10, 'min_w');
      expect(typeof minW9).toBe('number');
      expect(minW9).toBe(minW10);
    }
    nine.dispose();
    ten.dispose();
  });

  test('navigates via clicks, page items, ArrowLeft, ArrowRight, Home, End, and controller while respecting disabled/pending', () => {
    const controller = createPaginationController();
    const seen: Array<{ page: number; reason: string; source: string }> = [];

    const view = mountKit((ctx) =>
      renderPagination(ctx, {
        id: 'pg-nav',
        mode: 'pages',
        defaultPage: 6,
        totalPages: 12,
        controller,
        onPageChange: (page, details) => {
          seen.push({ page, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const page6 = findNodeById(view.root(), 'pg-nav-page-6');
      expect(page6 !== null && attrOfNode(page6, 'aria-current')).toBe('page');
      expect(findNodesBySlot(view.root(), 'pagination-ellipsis').length).toBe(2);

      view.click('pg-nav-next');
      expect(attrOfNode(view.root(), 'data-page')).toBe('7');

      view.click('pg-nav-previous');
      expect(attrOfNode(view.root(), 'data-page')).toBe('6');

      view.click('pg-nav-page-12');
      expect(attrOfNode(view.root(), 'data-page')).toBe('12');
      const nextBtn = findNodeById(view.root(), 'pg-nav-next');
      expect(nextBtn !== null && isNodeDisabled(nextBtn)).toBe(true);

      view.focus('pg-nav-previous');
      view.pressKey('Home');
      expect(attrOfNode(view.root(), 'data-page')).toBe('1');

      view.focus('pg-nav-next');
      view.pressKey('ArrowRight');
      expect(attrOfNode(view.root(), 'data-page')).toBe('2');

      view.pressKey('End');
      expect(attrOfNode(view.root(), 'data-page')).toBe('12');

      view.focus('pg-nav-previous');
      view.pressKey('ArrowLeft');
      expect(attrOfNode(view.root(), 'data-page')).toBe('11');

      controller.call((api) => api.setPage(4));
      view.rerender();
      expect(attrOfNode(view.root(), 'data-page')).toBe('4');

      expect(seen.map((entry) => entry.page)).toEqual([7, 6, 12, 1, 2, 12, 11, 4]);
      expect(paginationPrimitive.definitionName).toBe('pagination');
    } finally {
      view.dispose();
    }

    const disabled = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-dis', page: 5, totalPages: 12, disabled: true }),
    );
    disabled.click('pg-dis-next');
    expect(attrOfNode(disabled.root(), 'data-page')).toBe('5');
    expect(collectNodeText(disabled.root()).join('')).toContain('5 of 12');
    disabled.dispose();

    const pending = mountKit((ctx) =>
      renderPagination(ctx, { id: 'pg-pend', page: 5, totalPages: 12, pending: true }),
    );
    expect(attrOfNode(pending.root(), 'aria-busy')).toBe('true');
    expect(findNodesBySlot(pending.root(), 'pagination-spinner').length).toBe(1);
    pending.click('pg-pend-next');
    expect(attrOfNode(pending.root(), 'data-page')).toBe('5');
    pending.dispose();
  });

  test('renders every scene in PAGINATION_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of PAGINATION_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
