import { categoryLabel } from '../../../../../lib/simian-herdr-ui/kitchen-sink.ts';
/**
 * Category grouping, density switch, the component picker, and pagination controls
 * for the Components catalogue screen.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  formatPartAddress,
  type KeysTarget,
} from '../../../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { renderCombobox } from '../../../../../lib/simian-herdr-ui/components/combobox/combobox.ts';
import { renderPagination } from '../../../../../lib/simian-herdr-ui/components/pagination/pagination.ts';
import type {
  KitCatalogueEntry,
  KitComponentCategory,
} from '../../../../../lib/simian-herdr-ui/components/scene-types.ts';
import { renderSearch } from '../../../../../lib/simian-herdr-ui/components/search/search.ts';
import {
  getCatalogueIndex,
  type PrecomputedCatalogueIndex,
} from '../../../../../lib/simian-herdr-ui/kitchen-sink.ts';
import type { KitDensity } from '../../../../../lib/simian-herdr-ui/skins/contract.ts';
import type { KitTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';

const SEARCH_ID = 'components-search';

/** Gets the keys from a button that goes away with its press. */
export const COMPONENTS_SEARCH_FIELD: KeysTarget = {
  address: formatPartAddress(SEARCH_ID, 'input', ''),
  isTextField: true,
};

export interface ComponentsToolbarProps {
  readonly ctx: KitRenderContext;
  readonly tokens: KitTokens;
  readonly canvasWidth?: number | undefined;
  readonly entries: readonly KitCatalogueEntry[];
  readonly catalogueIndex?: PrecomputedCatalogueIndex | undefined;
  readonly activeCategory: KitComponentCategory | 'all';
  readonly activeDensity: KitDensity;
  readonly query: string;
  readonly isFiltering: boolean;
  readonly totalMatchesCount?: number | undefined;
  readonly matchCountsByCategory?: Readonly<Record<KitComponentCategory, number>> | undefined;
  readonly onQueryChange?: ((next: string) => void) | undefined;
  readonly onSelectCategory: ((category: KitComponentCategory | 'all') => void) | undefined;
  readonly onDensityChange: ((density: KitDensity) => void) | undefined;
  readonly categoryEntries: readonly KitCatalogueEntry[];

  readonly selectedId: string | null;
  readonly onSelectComponent: ((componentId: string | null) => void) | undefined;
}

export interface ComponentsPaginationProps {
  readonly ctx: KitRenderContext;
  readonly tokens: KitTokens;
  readonly pageIndex: number;
  readonly totalPages: number;
  readonly pageTitles: readonly string[];
  readonly mountedCount: number;
  readonly totalMatching: number;
  readonly onPageChange: ((page: number) => void) | undefined;
}

/** Renders the kind filter tabs, the Search filter field, and the Regular/Compact density toggle. */
export function renderComponentsToolbar(props: ComponentsToolbarProps): NativeElement {
  const { ctx, tokens: t, entries, activeCategory, activeDensity, isFiltering } = props;
  const catalogueIndex = props.catalogueIndex ?? getCatalogueIndex(entries);
  const populatedCategories = catalogueIndex.populatedCategories;
  const allCount = props.totalMatchesCount ?? entries.length;
  const countsByCategory = props.matchCountsByCategory ?? catalogueIndex.categoryCounts;

  const kindsRow =
    populatedCategories.length === 1 && activeCategory === 'all'
      ? div().text_color(t.colors.soft).text_size(t.fontSize.sm).child('Jump to component')
      : h_flex()
          .gap(t.space.s6)
          .items_center()
          .flex_wrap()
          .child(
            div()
              .when(isFiltering && allCount === 0, (el) => el.opacity(t.opacity.disabled))
              .child(
                renderButton(ctx, {
                  id: 'components-cat-all',
                  label: `All kinds (${allCount})`,
                  size: 'xs',
                  variant: 'subtle',
                  selected: activeCategory === 'all',
                  onPress:
                    props.onSelectCategory !== undefined
                      ? () => props.onSelectCategory?.('all')
                      : undefined,
                }),
              ),
          )
          .children(
            populatedCategories.map((cat) => {
              const count = countsByCategory[cat];
              const dimmed = isFiltering && count === 0;
              return div()
                .id(`components-cat-wrap-${cat}`)
                .when(dimmed, (el) => el.opacity(t.opacity.disabled))
                .child(
                  renderButton(ctx, {
                    id: `components-cat-${cat}`,
                    label: `${categoryLabel(cat)} (${count})`,
                    size: 'xs',
                    variant: 'subtle',
                    selected: activeCategory === cat,
                    onPress:
                      props.onSelectCategory !== undefined
                        ? () => props.onSelectCategory?.(cat)
                        : undefined,
                  }),
                );
            }),
          );

  const densityControls = h_flex()
    .gap(t.space.s4)
    .items_center()
    .flex_shrink(t.space.s0)
    .children([
      renderButton(ctx, {
        id: 'components-density-regular',
        label: 'Regular',
        size: 'xs',
        variant: 'outline',
        selected: activeDensity === 'regular',
        onPress:
          props.onDensityChange !== undefined
            ? () => props.onDensityChange?.('regular')
            : undefined,
      }),
      renderButton(ctx, {
        id: 'components-density-compact',
        label: 'Compact',
        size: 'xs',
        variant: 'outline',
        selected: activeDensity === 'compact',
        onPress:
          props.onDensityChange !== undefined
            ? () => props.onDensityChange?.('compact')
            : undefined,
      }),
    ]);

  const matches = new Set(props.categoryEntries.map((e) => e.id));
  const options = populatedCategories.flatMap((kind) =>
    (catalogueIndex.alphabeticalEntriesByCategory[kind] ?? [])
      .filter((e) => matches.has(e.id))
      .map((e) => ({
        value: e.id,
        label: e.title,
        group: categoryLabel(kind),
        textValue: e.id,
      })),
  );
  const stacked = (props.canvasWidth ?? 880) < 510;
  const searchWrap = (stacked ? v_flex() : h_flex().items_center())
    .id('components-search-wrap')
    .gap(t.space.s8)
    .w_full()
    .child(
      div()
        .flex_1()
        .min_w(t.space.s0)
        .when(stacked, (el) => el.w_full().flex_none())
        .child(
          renderSearch(ctx, {
            id: SEARCH_ID,
            ariaLabel: 'Find a component',
            placeholder: 'Find a component',
            clearLabel: 'Clear component filter',
            density: 'compact',
            value: props.query,
            onValueChange:
              props.onQueryChange !== undefined ? (next) => props.onQueryChange?.(next) : undefined,
          }),
        ),
    )
    .child(
      div()
        .flex_1()
        .min_w(t.space.s0)
        .when(stacked, (el) => el.w_full().flex_none())
        .child(
          renderCombobox(ctx, {
            id: 'components-jump',
            anchor: 'top_left',
            ariaLabel: 'Jump to a component',
            placeholder: 'Jump to a component',
            density: 'compact',
            showCommitted: false,
            listMaxHeight: 264,
            options: [{ value: 'paged', label: `Paged view (${options.length})` }, ...options],
            value: props.selectedId,
            onValueChange: (value) => props.onSelectComponent?.(value === 'paged' ? null : value),
          }),
        ),
    );

  if (props.selectedId !== null)
    searchWrap.child(
      renderButton(ctx, {
        id: 'components-all',
        label: 'All components',
        size: 'sm',
        variant: 'outline',
        passKeysTo: COMPONENTS_SEARCH_FIELD,
        onPress: () => {
          props.onQueryChange?.('');
          props.onSelectCategory?.('all');
        },
      }),
    );
  return v_flex()
    .id('components-toolbar')
    .w_full()
    .gap(t.space.s8)
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .items_center()
        .gap(t.space.s8)
        .flex_wrap()
        .child(kindsRow)
        .child(densityControls),
    )
    .child(searchWrap);
}

/** Keep every page directly reachable, with the component names available on hover. */
export function renderComponentsPagination(props: ComponentsPaginationProps): NativeElement {
  const {
    ctx,
    tokens: t,
    pageIndex,
    totalPages,
    mountedCount,
    totalMatching,
    onPageChange,
    pageTitles,
  } = props;
  return h_flex()
    .id('components-pagination')
    .w_full()
    .justify_between()
    .items_center()
    .flex_wrap()
    .gap(t.space.s8)
    .child(
      renderPagination(ctx, {
        id: 'components-page',
        ariaLabel: 'Component pages',
        mode: 'pages',
        density: 'compact',
        page: pageIndex + 1,
        totalPages,
        boundaryCount: totalPages,
        wrapPages: true,
        pageTooltip: (page) => pageTitles[page - 1],
        onPageChange: onPageChange ? (page) => onPageChange(page - 1) : undefined,
      }),
    )
    .child(
      div()
        .id('components-page-summary')
        .text_size(t.fontSize.sm)
        .text_color(t.colors.soft)
        .child(
          `Page ${pageIndex + 1} of ${totalPages} · ${mountedCount} of ${totalMatching} components`,
        ),
    );
}
