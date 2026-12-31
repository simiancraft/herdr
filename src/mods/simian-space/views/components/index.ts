/**
 * Chassis for the Components screen (`views/components/`).
 *
 * Domain entity: `catalogue`; children: `entries`.
 * Flat-branches empty catalogue vs hydrated paged catalogue and arranges
 * resolved zones through `componentsScreenLayout`.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { KitHost } from '../../../../lib/simian-herdr-ui/adapter/host.ts';
import {
  type KitRenderContext,
  resolveRenderEnvironment,
} from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { KIT_CATALOGUE } from '../../../../lib/simian-herdr-ui/catalogue.ts';
import type {
  KitCatalogueEntry,
  KitComponentCategory,
} from '../../../../lib/simian-herdr-ui/components/scene-types.ts';
import {
  DEFAULT_KITCHEN_SINK_PAGE_SIZE,
  getCatalogueIndex,
  kitchenSinkBrowserPrimitive,
  sliceCataloguePage,
} from '../../../../lib/simian-herdr-ui/kitchen-sink.ts';
import type { KitDensity, KitSkin } from '../../../../lib/simian-herdr-ui/skins/contract.ts';
import type { KitTokens } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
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
  readonly host?: KitHost | undefined;
  readonly skin?: KitSkin | undefined;
  readonly tokens?: KitTokens | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly pageSize?: number | undefined;
  readonly platformLabel?: string | undefined;
  readonly entries?: readonly KitCatalogueEntry[] | undefined;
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
  const activeDensity: KitDensity = props?.density ?? browserState?.density ?? 'regular';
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
  const { categoryEntries, pageEntries, pageIndex, totalPages } = sliceCataloguePage(
    entries,
    activeCategory,
    selectedId,
    requestedPage,
    pageSize,
  );
  const selectedEntry = selectedId !== null ? catalogueIndex.entryById.get(selectedId) : undefined;
  const totalMatching =
    selectedId === null
      ? categoryEntries.length
      : selectedEntry !== undefined &&
          (activeCategory === 'all' || selectedEntry.category === activeCategory)
        ? 1
        : 0;
  const totalScenes = catalogueIndex.totalScenes;

  const onSelectCategory =
    browserInstance !== null
      ? (cat: KitComponentCategory | 'all') => browserInstance.api.setCategory(cat)
      : undefined;
  const onSelectComponent =
    browserInstance !== null
      ? (id: string | null) => browserInstance.api.setSelectedId(id)
      : undefined;
  const onPageChange =
    browserInstance !== null ? (page: number) => browserInstance.api.setPage(page) : undefined;
  const onDensityChange =
    browserInstance !== null
      ? (density: KitDensity) => browserInstance.api.setDensity(density)
      : undefined;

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

  const controlsZone = renderComponentsToolbar({
    ctx,
    tokens: baseEnv.tokens,
    entries,
    catalogueIndex,
    activeCategory,
    activeDensity,
    onSelectCategory,
    onDensityChange,
  });

  const paginationZone =
    totalPages > 1
      ? renderComponentsPagination({
          ctx,
          tokens: baseEnv.tokens,
          pageIndex,
          totalPages,
          pageTitles: catalogueIndex.getPageTitles(activeCategory, pageSize),
          mountedCount: pageEntries.length,
          totalMatching,
          onPageChange,
        })
      : null;

  const jumpBarZone = renderComponentsJumpBar({
    ctx,
    tokens: baseEnv.tokens,
    categoryEntries: catalogueIndex.alphabeticalEntriesByCategory[activeCategory],
    jumpLabelById: catalogueIndex.jumpLabelById,
    selectedId,
    onSelectComponent,
  });

  const entriesZone = v_flex()
    .id('components-entries-list')
    .w_full()
    .gap(baseEnv.tokens.space.s12)
    .children(
      pageEntries.map((entry) =>
        renderComponentsEntryCard({
          ctx,
          tokens: baseEnv.tokens,
          skin: baseEnv.skin,
          entry,
          // Keep multi-card canvas pages light. A direct jump still mounts every example.
          onShowAll:
            pageEntries.length > 1 &&
            entry.category === 'canvas-and-charts' &&
            entry.scenes.length > 1 &&
            onSelectComponent
              ? () => onSelectComponent(entry.id)
              : undefined,
        }),
      ),
    );

  return componentsScreenLayout({
    headerZone,
    controlsZone,
    jumpBarZone,
    paginationZone,
    entriesZone,
  });
}
