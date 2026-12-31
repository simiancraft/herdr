/**
 * Category grouping, density switch, jump-to-component pills, and pagination controls
 * for the Components catalogue screen.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { renderPagination } from '../../../../../lib/simian-herdr-ui/components/pagination/pagination.ts';
import {
  KIT_CATEGORY_LABELS,
  type KitCatalogueEntry,
  type KitComponentCategory,
} from '../../../../../lib/simian-herdr-ui/components/scene-types.ts';
import { renderSearch } from '../../../../../lib/simian-herdr-ui/components/search/search.ts';
import {
  getCatalogueIndex,
  type PrecomputedCatalogueIndex,
  renderCatalogueJumpPill,
  resolveCatalogueJumpPillStyles,
} from '../../../../../lib/simian-herdr-ui/kitchen-sink.ts';
import type { KitDensity } from '../../../../../lib/simian-herdr-ui/skins/contract.ts';
import type { KitTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';

const SEARCH_FIELD_WIDTH_PX = 240;
const NARROW_TOOLBAR_WIDTH_PX = 880;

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
}

export interface ComponentsJumpBarProps {
  readonly ctx: KitRenderContext;
  readonly tokens: KitTokens;
  readonly categoryEntries: readonly KitCatalogueEntry[];
  readonly jumpLabelById?: ReadonlyMap<string, string> | undefined;
  readonly preserveOrder?: boolean | undefined;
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
  const narrow = props.canvasWidth !== undefined && props.canvasWidth < NARROW_TOOLBAR_WIDTH_PX;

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
                    label: `${KIT_CATEGORY_LABELS[cat]} (${count})`,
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

  const searchWrap = div()
    .id('components-search-wrap')
    .min_w(t.space.s0)
    .when(narrow, (el) => el.w_full())
    .when(!narrow, (el) => el.w(SEARCH_FIELD_WIDTH_PX).flex_shrink(t.space.s0))
    .child(
      renderSearch(ctx, {
        id: 'components-search',
        ariaLabel: 'Find a component',
        placeholder: 'Find a component',
        clearLabel: 'Clear component filter',
        density: 'compact',
        value: props.query,
        onValueChange:
          props.onQueryChange !== undefined ? (next) => props.onQueryChange?.(next) : undefined,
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

  if (narrow) {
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

  return h_flex()
    .id('components-toolbar')
    .w_full()
    .justify_between()
    .items_center()
    .gap(t.space.s8)
    .flex_wrap()
    .child(kindsRow)
    .child(
      h_flex()
        .items_center()
        .gap(t.space.s8)
        .flex_shrink(t.space.s0)
        .child(searchWrap)
        .child(densityControls),
    );
}

/** Renders the direct jump-to-component pill bar for the active kind. */
export function renderComponentsJumpBar(props: ComponentsJumpBarProps): NativeElement {
  const { ctx, tokens: t, categoryEntries, selectedId, onSelectComponent } = props;
  const pillStyles = resolveCatalogueJumpPillStyles(ctx);
  const labelMap = props.jumpLabelById;
  const sortedEntries =
    props.preserveOrder === true || labelMap !== undefined
      ? categoryEntries
      : [...categoryEntries].sort((a, b) =>
          a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
        );
  const pillIds = [
    'components-jump-paged',
    ...sortedEntries.map((entry) => `components-jump-${entry.id}`),
  ];
  const focusedAddr = ctx.host?.focusedPartAddress() ?? null;
  const selectedPillId =
    selectedId !== null && pillIds.includes(`components-jump-${selectedId}`)
      ? `components-jump-${selectedId}`
      : 'components-jump-paged';
  const activeTabStopId =
    focusedAddr !== null && pillIds.includes(focusedAddr) ? focusedAddr : selectedPillId;
  const moveJumpFocus = (
    fromIdx: number,
    step: 'prev' | 'next' | 'first' | 'last',
    cx: Context,
  ): void => {
    if (pillIds.length === 0) return;
    let nextIdx = fromIdx;
    if (step === 'first') nextIdx = 0;
    else if (step === 'last') nextIdx = pillIds.length - 1;
    else if (step === 'prev') nextIdx = (fromIdx - 1 + pillIds.length) % pillIds.length;
    else nextIdx = (fromIdx + 1) % pillIds.length;
    const nextId = pillIds[nextIdx];
    if (nextId !== undefined) {
      ctx.host?.focusPart(nextId, cx);
      if (typeof cx.notify === 'function') cx.notify();
    }
  };

  return h_flex()
    .id('components-jump-bar')
    .w_full()
    .gap(t.space.s6)
    .items_center()
    .flex_wrap()
    .child(
      renderCatalogueJumpPill({
        id: 'components-jump-paged',
        label: `Paged view (${sortedEntries.length})`,
        selected: selectedId === null,
        isTabStop: activeTabStopId === 'components-jump-paged',
        styles: pillStyles,
        host: ctx.host,
        onPress: onSelectComponent !== undefined ? () => onSelectComponent(null) : undefined,
        onMoveFocus: (step, cx) => moveJumpFocus(0, step, cx),
      }),
    )
    .children(
      sortedEntries.map((entry, idx) => {
        const pillId = `components-jump-${entry.id}`;
        return renderCatalogueJumpPill({
          id: pillId,
          label: labelMap?.get(entry.id) ?? `${entry.title} (${entry.scenes.length})`,
          selected: selectedId === entry.id,
          isTabStop: activeTabStopId === pillId,
          styles: pillStyles,
          host: ctx.host,
          onPress: onSelectComponent !== undefined ? () => onSelectComponent(entry.id) : undefined,
          onMoveFocus: (step, cx) => moveJumpFocus(idx + 1, step, cx),
        });
      }),
    );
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
