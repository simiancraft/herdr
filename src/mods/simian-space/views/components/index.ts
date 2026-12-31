/**
 * Chassis for the Components screen (`views/components/`).
 *
 * Domain entity: `catalogue`; children: `entries`.
 * Flat-branches empty catalogue vs hydrated paged catalogue and arranges
 * resolved zones through `componentsScreenLayout`.
 */

import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { KitHost } from '../../../../lib/simian-herdr-ui/adapter/host.ts';
import {
  type KitRenderContext,
  resolveRenderEnvironment,
} from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { ScrollAnchorTracker } from '../../../../lib/simian-herdr-ui/adapter/scroll-culling.ts';
import { KIT_CATALOGUE } from '../../../../lib/simian-herdr-ui/catalogue.ts';
import { renderButton } from '../../../../lib/simian-herdr-ui/components/button/button.ts';
import type {
  KitCatalogueEntry,
  KitComponentCategory,
} from '../../../../lib/simian-herdr-ui/components/scene-types.ts';
import {
  DEFAULT_KITCHEN_SINK_PAGE_SIZE,
  getCatalogueIndex,
  kitchenSinkBrowserPrimitive,
  searchCatalogueIndex,
  sliceCataloguePage,
} from '../../../../lib/simian-herdr-ui/kitchen-sink.ts';
import type { KitDensity, KitSkin } from '../../../../lib/simian-herdr-ui/skins/contract.ts';
import type { KitTokens } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { SPACE } from '../../ui/tokens.ts';
import { componentsScreenLayout } from './layout.ts';
import { renderComponentsEntryCard } from './parts/entry-card.ts';
import { renderComponentsHeader } from './parts/header.ts';
import {
  renderComponentsJumpBar,
  renderComponentsPagination,
  renderComponentsToolbar,
} from './parts/navigation.ts';

export interface ComponentsTabProps {
  readonly canvasWidth?: number | undefined;
  readonly scrollHandle?: ScrollHandle | null | undefined;
  readonly host?: KitHost | undefined;
  readonly skin?: KitSkin | undefined;
  readonly tokens?: KitTokens | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly pageSize?: number | undefined;
  readonly platformLabel?: string | undefined;
  readonly entries?: readonly KitCatalogueEntry[] | undefined;
  readonly scrollTracker?: ScrollAnchorTracker | undefined;
  readonly onScrollActivity?: ((cx: Context) => void) | undefined;
}

/** Chassis entry point for the sixth rail tab (`Components`, key `6`). */
export function renderComponentsTab(props?: ComponentsTabProps): NativeElement {
  const entries = props?.entries ?? KIT_CATALOGUE;
  const baseEnv = resolveRenderEnvironment({
    tokens: props?.tokens,
    skin: props?.skin,
    host: props?.host,
    density: props?.density,
    reducedMotion: props?.reducedMotion,
  });
  baseEnv.host?.beginTabOrderPass();

  if (entries.length === 0) {
    return renderEmptyComponentsCatalogue(baseEnv.tokens, baseEnv.skin, baseEnv.host, props);
  }

  return renderHydratedComponentsCatalogue(entries, baseEnv, props);
}

function renderEmptyComponentsCatalogue(
  tokens: KitTokens,
  skin: KitSkin,
  host: KitHost | undefined,
  props: ComponentsTabProps | undefined,
): NativeElement {
  const activeDensity: KitDensity = props?.density ?? 'regular';
  return componentsScreenLayout({
    headerZone: renderComponentsHeader({
      tokens,
      skin,
      host,
      density: activeDensity,
      reducedMotion: props?.reducedMotion === true,
      componentCount: 0,
      sceneCount: 0,
      platformLabel: props?.platformLabel,
    }),
    controlsZone: null,
    jumpBarZone: null,
    paginationZone: null,
    entriesZone: div()
      .id('components-empty-state')
      .w_full()
      .p(tokens.space.s16)
      .bg(tokens.colors.surface)
      .border(tokens.stroke.hairline)
      .border_color(tokens.colors.border)
      .rounded(tokens.radius.sm)
      .text_size(tokens.fontSize.sm)
      .text_color(tokens.colors.muted)
      .child('No components registered in the catalogue.'),
  });
}

function renderHydratedComponentsCatalogue(
  entries: readonly KitCatalogueEntry[],
  baseEnv: ReturnType<typeof resolveRenderEnvironment>,
  props: ComponentsTabProps | undefined,
): NativeElement {
  const browserInstance =
    baseEnv.host !== undefined
      ? baseEnv.host.use(kitchenSinkBrowserPrimitive, { id: 'components-screen-browser' })
      : null;
  const browserState = browserInstance?.api.getState();

  const activeCategory: KitComponentCategory | 'all' = browserState?.category ?? 'all';
  const selectedId: string | null = browserState?.selectedId ?? null;
  const requestedPage: number = browserState?.page ?? 0;
  const expandedEntryIds: readonly string[] = browserState?.expandedEntryIds ?? [];
  const activeDensity: KitDensity = props?.density ?? browserState?.density ?? 'regular';
  const query: string = browserState?.query ?? '';
  const trimmedQuery = query.trim();
  const isFiltering = trimmedQuery.length > 0;
  const pageSize = props?.pageSize ?? DEFAULT_KITCHEN_SINK_PAGE_SIZE;

  const ctx: KitRenderContext = {
    canvasWidth: props?.canvasWidth,
    tokens: baseEnv.tokens,
    skin: baseEnv.skin,
    host: baseEnv.host,
    density: activeDensity,
    reducedMotion: baseEnv.reducedMotion,
  };

  const catalogueIndex = getCatalogueIndex(entries);
  const searchResult = searchCatalogueIndex(catalogueIndex, query, activeCategory);
  const safePageSize = Math.max(1, pageSize);

  let categoryEntries: readonly KitCatalogueEntry[];
  let pageEntries: readonly KitCatalogueEntry[];
  let pageIndex: number;
  let totalPages: number;
  let pageTitles: readonly string[];

  if (isFiltering) {
    categoryEntries = searchResult.activeMatches;
    const selectedMatch =
      selectedId !== null ? categoryEntries.find((entry) => entry.id === selectedId) : undefined;
    const visibleList = selectedMatch !== undefined ? [selectedMatch] : categoryEntries;
    totalPages = Math.max(1, Math.ceil(visibleList.length / safePageSize));
    pageIndex = Math.min(Math.max(0, requestedPage), totalPages - 1);
    const start = pageIndex * safePageSize;
    pageEntries = visibleList.slice(start, start + safePageSize);
    pageTitles = Array.from({ length: totalPages }, (_unused, idx) =>
      visibleList
        .slice(idx * safePageSize, (idx + 1) * safePageSize)
        .map((e) => e.title)
        .join(' · '),
    );
  } else {
    const sliced = sliceCataloguePage(
      entries,
      activeCategory,
      selectedId,
      requestedPage,
      safePageSize,
    );
    categoryEntries = sliced.categoryEntries;
    pageEntries = sliced.pageEntries;
    pageIndex = sliced.pageIndex;
    totalPages = sliced.totalPages;
    pageTitles = catalogueIndex.getPageTitles(activeCategory, safePageSize);
  }

  const selectedEntry = selectedId !== null ? catalogueIndex.entryById.get(selectedId) : undefined;
  const totalMatching = isFiltering
    ? selectedId !== null && categoryEntries.some((entry) => entry.id === selectedId)
      ? 1
      : categoryEntries.length
    : selectedId === null
      ? categoryEntries.length
      : selectedEntry !== undefined &&
          (activeCategory === 'all' || selectedEntry.category === activeCategory)
        ? 1
        : 0;
  const totalScenes = catalogueIndex.totalScenes;

  const scrollHandle = props?.scrollHandle;
  const scrollTracker = props?.scrollTracker;
  const entriesZoneIndex = totalPages > 1 ? 4 : 3;
  const captureScrollItemIndex = (): number | null => {
    if (scrollHandle === null || scrollHandle === undefined) return null;
    return scrollHandle.offset().y > 0 ? entriesZoneIndex : 0;
  };
  const restoreScrollItemIndex = (index: number): void => {
    if (scrollHandle === null || scrollHandle === undefined || index <= 0) return;
    scrollHandle.scroll_to_item(index);
  };
  const resetPageScroll = (): void => {
    scrollHandle?.scroll_to_item(0);
    scrollTracker?.resetScrollOffset();
  };

  const onSelectCategory =
    browserInstance !== null
      ? (cat: KitComponentCategory | 'all') => {
          resetPageScroll();
          browserInstance.api.setCategory(cat);
        }
      : undefined;
  const onSelectComponent =
    browserInstance !== null
      ? (id: string | null) => {
          resetPageScroll();
          browserInstance.api.setSelectedId(id);
        }
      : undefined;
  const onPageChange =
    browserInstance !== null
      ? (page: number) => {
          resetPageScroll();
          browserInstance.api.setPage(page);
        }
      : undefined;
  const onExpandEntry =
    browserInstance !== null ? (id: string) => browserInstance.api.expandEntry(id) : undefined;
  const onDensityChange =
    browserInstance !== null
      ? (density: KitDensity) => browserInstance.api.setDensity(density)
      : undefined;
  const onQueryChange =
    browserInstance !== null
      ? (next: string) =>
          browserInstance.api.setQuery(next, captureScrollItemIndex, restoreScrollItemIndex)
      : undefined;
  const onClearSearch =
    browserInstance !== null
      ? () => browserInstance.api.clearQuery(restoreScrollItemIndex)
      : undefined;

  scrollTracker?.beginPass(SPACE.s14);

  const headerZone = renderComponentsHeader({
    tokens: baseEnv.tokens,
    skin: baseEnv.skin,
    host: baseEnv.host,
    density: activeDensity,
    reducedMotion: baseEnv.reducedMotion,
    componentCount: entries.length,
    sceneCount: totalScenes,
    platformLabel: props?.platformLabel,
  });
  scrollTracker?.observeChromeBand('chrome:header', headerZone, SPACE.s12, scrollHandle);

  const controlsZone = renderComponentsToolbar({
    ctx,
    tokens: baseEnv.tokens,
    canvasWidth: props?.canvasWidth,
    entries,
    catalogueIndex,
    activeCategory,
    activeDensity,
    query,
    isFiltering,
    totalMatchesCount: searchResult.allMatches.length,
    matchCountsByCategory: searchResult.categoryCounts,
    onQueryChange,
    onSelectCategory,
    onDensityChange,
  });
  scrollTracker?.observeChromeBand('chrome:controls', controlsZone, SPACE.s12, scrollHandle);

  const paginationZone =
    totalPages > 1
      ? renderComponentsPagination({
          ctx,
          tokens: baseEnv.tokens,
          pageIndex,
          totalPages,
          pageTitles,
          mountedCount: pageEntries.length,
          totalMatching,
          onPageChange,
        })
      : null;
  if (paginationZone !== null) {
    scrollTracker?.observeChromeBand('chrome:pagination', paginationZone, SPACE.s12, scrollHandle);
  }

  const jumpBarZone =
    isFiltering && categoryEntries.length === 0
      ? null
      : renderComponentsJumpBar({
          ctx,
          tokens: baseEnv.tokens,
          categoryEntries: isFiltering
            ? categoryEntries
            : catalogueIndex.alphabeticalEntriesByCategory[activeCategory],
          jumpLabelById: catalogueIndex.jumpLabelById,
          preserveOrder: isFiltering,
          selectedId,
          onSelectComponent,
        });
  if (jumpBarZone !== null) {
    scrollTracker?.observeChromeBand('chrome:jumpBar', jumpBarZone, SPACE.s12, scrollHandle);
  }

  const entriesZone =
    isFiltering && pageEntries.length === 0
      ? renderNoMatchesState({
          ctx,
          tokens: baseEnv.tokens,
          trimmedQuery,
          activeCategory,
          otherKindsMatchCount: activeCategory !== 'all' ? searchResult.allMatches.length : 0,
          onClear: onClearSearch,
          onShowAllKinds:
            onSelectCategory !== undefined ? () => onSelectCategory('all') : undefined,
        })
      : v_flex()
          .id('components-entries-list')
          .w_full()
          .gap(baseEnv.tokens.space.s12)
          .children(
            pageEntries.map((entry, idx) => {
              if (idx > 0) {
                scrollTracker?.advance(baseEnv.tokens.space.s12);
              }
              return renderComponentsEntryCard({
                ctx,
                tokens: baseEnv.tokens,
                skin: baseEnv.skin,
                entry,
                scrollTracker,
                scrollHandle,
                // Multi-card browse pages preview the first example per card to keep every
                // page under 16 ms; jump pills, search results, single views, and expanded
                // cards render every example.
                onShowAll:
                  !isFiltering &&
                  pageEntries.length > 1 &&
                  entry.scenes.length > 1 &&
                  !expandedEntryIds.includes(entry.id) &&
                  onExpandEntry !== undefined
                    ? () => onExpandEntry(entry.id)
                    : undefined,
              });
            }),
          );

  return componentsScreenLayout({
    headerZone,
    controlsZone,
    jumpBarZone,
    paginationZone,
    entriesZone,
    scrollHandle,
    onViewportSizeChange:
      scrollTracker !== undefined
        ? (size, sizeCx) => {
            scrollTracker.recordViewportWindowHeight(size.height, scrollHandle, sizeCx);
          }
        : undefined,
    onScrollActivity: props?.onScrollActivity,
  });
}

function renderNoMatchesState(params: {
  readonly ctx: KitRenderContext;
  readonly tokens: KitTokens;
  readonly trimmedQuery: string;
  readonly activeCategory: KitComponentCategory | 'all';
  readonly otherKindsMatchCount: number;
  readonly onClear: (() => void) | undefined;
  readonly onShowAllKinds: (() => void) | undefined;
}): NativeElement {
  const { ctx, tokens: t, trimmedQuery, otherKindsMatchCount, onClear, onShowAllKinds } = params;
  const actions = h_flex()
    .gap(t.space.s8)
    .items_center()
    .flex_wrap()
    .child(
      renderButton(ctx, {
        id: 'components-search-empty-clear',
        label: 'Clear',
        size: 'sm',
        variant: 'outline',
        onPress: onClear,
      }),
    );
  if (otherKindsMatchCount > 0) {
    actions.child(
      renderButton(ctx, {
        id: 'components-search-show-all',
        label: `Show all kinds (${otherKindsMatchCount})`,
        size: 'sm',
        variant: 'solid',
        onPress: onShowAllKinds,
      }),
    );
  }

  return v_flex()
    .id('components-search-empty')
    .w_full()
    .p(t.space.s16)
    .gap(t.space.s10)
    .bg(t.colors.surface)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.sm)
    .child(
      div()
        .id('components-search-empty-message')
        .text_size(t.fontSize.sm)
        .text_color(t.colors.muted)
        .child(`No component matches "${trimmedQuery}".`),
    )
    .child(actions);
}
