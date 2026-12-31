/**
 * Kitchen-sink view for `simian-herdr-ui`.
 *
 * Renders the live host/token/skin diagnostic strip (surfacing host runtime
 * capabilities and token health directly on screen across Linux, macOS, and
 * Windows), category group filters, compact/regular density switch, direct
 * jump-to-component buttons, headless vs skinned markers, and paged component
 * cards so 70+ components stay responsive without mounting every scene at once.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type KeyEvent, type NativeElement } from 'gpui-kit';
import { window as herdrWindow } from 'herdr';
import { applySkinStyle, hasVectorPaintSupport } from './adapter/apply-skin.ts';
import { clearClickGesture, onPressClick } from './adapter/click-gesture.ts';
import type { KitHost } from './adapter/host.ts';
import {
  armKeyboardActivationGuard,
  clearSuppressedKeyboardClicks,
  consumeSuppressedKeyboardClick,
  type KitRenderContext,
  releaseHeldKeyboardActivation,
  resolveRenderEnvironment,
} from './adapter/render-part.ts';
import { KIT_CATALOGUE } from './catalogue.ts';
import { renderButton } from './components/button/button.ts';
import {
  KIT_CATEGORY_LABELS,
  KIT_COMPONENT_CATEGORIES,
  type KitCatalogueEntry,
  type KitComponentCategory,
  type KitComponentScene,
  resolveEntrySkinStatus,
} from './components/scene-types.ts';
import { definePrimitive, type PrimitiveBaseOptions } from './define-primitive.ts';
import {
  type KitDensity,
  type KitSkin,
  resolvePartStyle,
  type SkinPartStyle,
} from './skins/contract.ts';
import { NEUTRAL_SKIN } from './skins/neutral.ts';
import { auditKitTokens, type KitTokens } from './skins/tokens.ts';

export const DEFAULT_KITCHEN_SINK_PAGE_SIZE = 4;

export interface KitchenSinkOptions {
  readonly tokens?: KitTokens | undefined;
  readonly skin?: KitSkin | undefined;
  readonly host?: KitHost | undefined;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly platformLabel?: string | undefined;
  readonly selectedCategory?: KitComponentCategory | 'all' | undefined;
  readonly onSelectCategory?: ((category: KitComponentCategory | 'all') => void) | undefined;
  readonly selectedComponentId?: string | null | undefined;
  readonly onSelectComponent?: ((componentId: string | null) => void) | undefined;
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
  readonly onPageChange?: ((page: number) => void) | undefined;
  readonly onDensityChange?: ((density: KitDensity) => void) | undefined;
  readonly entries?: readonly KitCatalogueEntry[] | undefined;
}

interface SinkBrowserPreSearchSnapshot {
  readonly category: KitComponentCategory | 'all';
  readonly selectedId: string | null;
  readonly page: number;
  readonly scrollItemIndex: number | null;
}

interface SinkBrowserState {
  readonly category: KitComponentCategory | 'all';
  readonly selectedId: string | null;
  readonly page: number;
  readonly density: KitDensity;
  readonly query: string;
  readonly preSearch: SinkBrowserPreSearchSnapshot | null;
  readonly expandedEntryIds: readonly string[];
}

export const kitchenSinkBrowserPrimitive = definePrimitive({
  name: 'kitchen-sink-browser',
  state: (_options: PrimitiveBaseOptions): SinkBrowserState => ({
    category: 'all',
    selectedId: null,
    page: 0,
    density: 'regular',
    query: '',
    preSearch: null,
    expandedEntryIds: [],
  }),
  api: (context) => {
    const setQuery = (
      nextQuery: string,
      captureScrollItemIndex?: () => number | null,
      onRestoreScroll?: (index: number) => void,
    ): void => {
      const prev = context.store.get();
      const hadQuery = prev.query.trim().length > 0;
      const hasQuery = nextQuery.trim().length > 0;

      if (!hadQuery && hasQuery) {
        context.store.set({
          query: nextQuery,
          selectedId: null,
          page: 0,
          expandedEntryIds: [],
          preSearch: {
            category: prev.category,
            selectedId: prev.selectedId,
            page: prev.page,
            scrollItemIndex: captureScrollItemIndex?.() ?? null,
          },
        });
        return;
      }

      if (hadQuery && hasQuery) {
        context.store.set({ query: nextQuery, selectedId: null, page: 0, expandedEntryIds: [] });
        return;
      }

      if (hadQuery && !hasQuery) {
        const saved = prev.preSearch;
        context.store.set({
          query: '',
          category: saved?.category ?? prev.category,
          selectedId: saved?.selectedId ?? null,
          page: saved?.page ?? 0,
          preSearch: null,
          expandedEntryIds: [],
        });
        if (saved?.scrollItemIndex !== null && saved?.scrollItemIndex !== undefined) {
          onRestoreScroll?.(saved.scrollItemIndex);
        }
        return;
      }

      if (prev.query !== nextQuery) {
        context.store.set({ query: nextQuery });
      }
    };

    return {
      getState: () => context.store.get(),
      setCategory: (category: KitComponentCategory | 'all') => {
        context.store.set({ category, selectedId: null, page: 0, expandedEntryIds: [] });
      },
      setSelectedId: (selectedId: string | null) => {
        context.store.set({ selectedId, page: 0, expandedEntryIds: [] });
      },
      setPage: (page: number) => {
        context.store.set({ page: Math.max(0, page), expandedEntryIds: [] });
      },
      expandEntry: (entryId: string) => {
        const prev = context.store.get().expandedEntryIds;
        if (!prev.includes(entryId)) {
          context.store.set({ expandedEntryIds: [...prev, entryId] });
        }
      },
      setDensity: (density: KitDensity) => {
        context.store.set({ density });
      },
      setQuery,
      clearQuery: (onRestoreScroll?: (index: number) => void) => {
        setQuery('', undefined, onRestoreScroll);
      },
    };
  },
  slots: (slot) => ({
    root: slot({}),
  }),
});

export function categoryLabel(category: KitComponentCategory): string {
  return KIT_CATEGORY_LABELS[category] ?? category.slice('custom:'.length);
}

/**
 * Resolves the active host platform string (`linux`, `macos`, `windows`, or `headless`).
 */
export function detectKitchenSinkPlatform(): string {
  try {
    const info = herdrWindow();
    if (info !== null && typeof info.platform === 'string') {
      return info.platform;
    }
  } catch {
    // Headless check or unit test environment without an active window.
  }
  return 'headless';
}

interface IndexedCatalogueSearchRecord {
  readonly entry: KitCatalogueEntry;
  readonly titleSpaced: string;
  readonly titleCompact: string;
  readonly idSpaced: string;
  readonly idCompact: string;
  readonly allSpaced: string;
  readonly allCompact: string;
}

export interface CatalogueSearchResult {
  readonly allMatches: readonly KitCatalogueEntry[];
  readonly categoryCounts: Readonly<Record<KitComponentCategory, number>>;
  readonly activeMatches: readonly KitCatalogueEntry[];
}

export interface PrecomputedCatalogueIndex {
  readonly totalScenes: number;
  readonly populatedCategories: readonly KitComponentCategory[];
  readonly categoryCounts: Readonly<Record<KitComponentCategory, number>>;
  readonly entriesByCategory: Readonly<
    Record<KitComponentCategory | 'all', readonly KitCatalogueEntry[]>
  >;
  readonly alphabeticalEntriesByCategory: Readonly<
    Record<KitComponentCategory | 'all', readonly KitCatalogueEntry[]>
  >;
  readonly entryById: ReadonlyMap<string, KitCatalogueEntry>;
  readonly jumpLabelById: ReadonlyMap<string, string>;
  readonly searchRecords: readonly IndexedCatalogueSearchRecord[];
  readonly getPageTitles: (
    category: KitComponentCategory | 'all',
    pageSize: number,
  ) => readonly string[];
}

interface CatalogueJumpPillStyleSet {
  readonly rest: SkinPartStyle;
  readonly selected: SkinPartStyle;
  readonly focused: SkinPartStyle;
  readonly selectedFocused: SkinPartStyle;
  readonly reducedMotion: boolean;
}

/**
 * Memoizes static catalogue groupings, scene counts, jump labels, lazy
 * search text, and page hover titles per `entries` reference so no static
 * structure is re-scanned on `notify()`.
 */
export function getCatalogueIndex(
  entries: readonly KitCatalogueEntry[],
): PrecomputedCatalogueIndex {
  const existing = CATALOGUE_INDEX_CACHE.get(entries);
  if (existing !== undefined) {
    return existing;
  }
  const built = buildCatalogueIndex(entries);
  CATALOGUE_INDEX_CACHE.set(entries, built);
  return built;
}

/**
 * Filters and ranks catalogue entries using the precomputed `searchRecords`
 * built once on the first non-empty query.
 *
 * Matching rules:
 * - Case-insensitive; spaces, hyphens, underscores, and collapsed compounds
 *   ("flowgraph", "flow graph", "flow-graph") match identically.
 * - Multi-word queries require every word to match somewhere across name,
 *   kind, part names, description, and example titles/descriptions.
 * - Order: name starts with query, name contains query, then other matches;
 *   alphabetical by title inside each group.
 */
export function searchCatalogueIndex(
  index: PrecomputedCatalogueIndex,
  rawQuery: string,
  activeCategory: KitComponentCategory | 'all',
): CatalogueSearchResult {
  const spacedQuery = normalizeQuerySpaced(rawQuery);
  if (spacedQuery.length === 0) {
    return {
      allMatches: index.entriesByCategory.all,
      categoryCounts: index.categoryCounts,
      activeMatches: index.entriesByCategory[activeCategory] ?? [],
    };
  }

  const cached = CATALOGUE_SEARCH_CACHE.get(index);
  if (cached !== undefined && cached.query === spacedQuery && cached.category === activeCategory) {
    return cached.result;
  }

  const tokens = spacedQuery.split(' ');
  const compactQuery = spacedQuery.replace(/ /g, '');
  const nameStarts: KitCatalogueEntry[] = [];
  const nameContains: KitCatalogueEntry[] = [];
  const rest: KitCatalogueEntry[] = [];

  for (const rec of index.searchRecords) {
    if (!tokens.every((tok) => rec.allSpaced.includes(tok) || rec.allCompact.includes(tok))) {
      continue;
    }
    if (
      rec.titleSpaced.startsWith(spacedQuery) ||
      rec.titleCompact.startsWith(compactQuery) ||
      rec.idSpaced.startsWith(spacedQuery) ||
      rec.idCompact.startsWith(compactQuery)
    ) {
      nameStarts.push(rec.entry);
    } else if (
      rec.titleSpaced.includes(spacedQuery) ||
      rec.titleCompact.includes(compactQuery) ||
      rec.idSpaced.includes(spacedQuery) ||
      rec.idCompact.includes(compactQuery) ||
      tokens.every((tok) => rec.titleSpaced.includes(tok) || rec.titleCompact.includes(tok))
    ) {
      nameContains.push(rec.entry);
    } else {
      rest.push(rec.entry);
    }
  }

  const byTitle = (a: KitCatalogueEntry, b: KitCatalogueEntry) =>
    a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
  nameStarts.sort(byTitle);
  nameContains.sort(byTitle);
  rest.sort(byTitle);

  const allMatches: readonly KitCatalogueEntry[] = [...nameStarts, ...nameContains, ...rest];
  const categoryCounts: Record<KitComponentCategory, number> = {
    basics: 0,
    'text-entry': 0,
    'layers-and-collections': 0,
    'canvas-and-charts': 0,
  };
  for (const kind of index.populatedCategories) categoryCounts[kind] = 0;
  for (const entry of allMatches) {
    categoryCounts[entry.category] = (categoryCounts[entry.category] ?? 0) + 1;
  }
  const activeMatches =
    activeCategory === 'all'
      ? allMatches
      : allMatches.filter((entry) => entry.category === activeCategory);

  const result: CatalogueSearchResult = { allMatches, categoryCounts, activeMatches };
  CATALOGUE_SEARCH_CACHE.set(index, { query: spacedQuery, category: activeCategory, result });
  return result;
}

/**
 * Slices filtered catalogue entries into one bounded page so large catalogues
 * never mount all scenes simultaneously.
 */
export function sliceCataloguePage(
  entries: readonly KitCatalogueEntry[],
  category: KitComponentCategory | 'all',
  selectedId: string | null,
  requestedPage: number,
  pageSize: number,
): {
  readonly categoryEntries: readonly KitCatalogueEntry[];
  readonly pageEntries: readonly KitCatalogueEntry[];
  readonly pageIndex: number;
  readonly totalPages: number;
} {
  const index = getCatalogueIndex(entries);
  const categoryEntries = index.entriesByCategory[category] ?? [];
  let matching: readonly KitCatalogueEntry[];
  if (selectedId === null) {
    matching = categoryEntries;
  } else {
    const found = index.entryById.get(selectedId);
    matching =
      found !== undefined && (category === 'all' || found.category === category) ? [found] : [];
  }
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(matching.length / safeSize));
  const pageIndex = Math.min(Math.max(0, requestedPage), totalPages - 1);
  const start = pageIndex * safeSize;
  return {
    categoryEntries,
    pageEntries: matching.slice(start, start + safeSize),
    pageIndex,
    totalPages,
  };
}

/**
 * Renders the complete `simian-herdr-ui` kitchen sink from `KIT_CATALOGUE`.
 */
export function renderKitchenSink(options?: KitchenSinkOptions): NativeElement {
  const baseEnv = resolveRenderEnvironment({
    tokens: options?.tokens,
    skin: options?.skin,
    host: options?.host,
    density: options?.density,
    reducedMotion: options?.reducedMotion,
  });
  baseEnv.host?.beginTabOrderPass();
  const t = baseEnv.tokens;
  const entries = options?.entries ?? KIT_CATALOGUE;
  const pageSize = options?.pageSize ?? DEFAULT_KITCHEN_SINK_PAGE_SIZE;

  const browserInstance =
    baseEnv.host !== undefined
      ? baseEnv.host.use(kitchenSinkBrowserPrimitive, { id: 'sink-browser-state' })
      : null;
  const browserState = browserInstance?.api.getState();

  const activeCategory: KitComponentCategory | 'all' =
    options?.selectedCategory ?? browserState?.category ?? 'all';
  const selectedId: string | null =
    options?.selectedComponentId !== undefined
      ? options.selectedComponentId
      : (browserState?.selectedId ?? null);
  const requestedPage = options?.page ?? browserState?.page ?? 0;
  const activeDensity: KitDensity = options?.density ?? browserState?.density ?? 'regular';

  const ctx: KitRenderContext = {
    tokens: baseEnv.tokens,
    skin: baseEnv.skin,
    host: baseEnv.host,
    density: activeDensity,
    reducedMotion: baseEnv.reducedMotion,
  };

  const handleSelectCategory =
    options?.onSelectCategory ??
    (browserInstance !== null
      ? (nextCat: KitComponentCategory | 'all') => browserInstance.api.setCategory(nextCat)
      : undefined);

  const handleSelectComponent =
    options?.onSelectComponent ??
    (browserInstance !== null
      ? (nextId: string | null) => browserInstance.api.setSelectedId(nextId)
      : undefined);

  const handlePageChange =
    options?.onPageChange ??
    (browserInstance !== null
      ? (nextPage: number) => browserInstance.api.setPage(nextPage)
      : undefined);

  const handleDensityChange =
    options?.onDensityChange ??
    (browserInstance !== null
      ? (nextDensity: KitDensity) => browserInstance.api.setDensity(nextDensity)
      : undefined);

  const catalogueIndex = getCatalogueIndex(entries);
  const { pageEntries, pageIndex, totalPages } = sliceCataloguePage(
    entries,
    activeCategory,
    selectedId,
    requestedPage,
    pageSize,
  );

  const totalScenes = catalogueIndex.totalScenes;
  const resolvedPlatform = options?.platformLabel ?? detectKitchenSinkPlatform();

  const pagerBar =
    totalPages > 1
      ? renderPaginationBar(ctx, t, pageIndex, totalPages, pageEntries.length, handlePageChange)
      : null;

  return v_flex()
    .id('simian-kit-kitchen-sink')
    .w_full()
    .gap(t.space.s12)
    .child(
      renderDiagnosticBanner(
        t,
        baseEnv.skin,
        baseEnv.host,
        entries.length,
        totalScenes,
        activeDensity,
        resolvedPlatform,
      ),
    )
    .child(
      renderCategoryAndDensityBar(
        ctx,
        t,
        entries,
        catalogueIndex,
        activeCategory,
        activeDensity,
        handleSelectCategory,
        handleDensityChange,
      ),
    )
    .child(
      renderFilterBar(
        ctx,
        t,
        catalogueIndex.alphabeticalEntriesByCategory[activeCategory] ?? [],
        catalogueIndex.jumpLabelById,
        selectedId,
        handleSelectComponent,
      ),
    )
    .when(pagerBar !== null, (el) => (pagerBar !== null ? el.child(pagerBar) : el))
    .children(pageEntries.map((entry) => renderCatalogueEntryCard(ctx, t, baseEnv.skin, entry)));
}

const CATALOGUE_INDEX_CACHE = new WeakMap<
  readonly KitCatalogueEntry[],
  PrecomputedCatalogueIndex
>();
const CATALOGUE_SEARCH_CACHE = new WeakMap<
  PrecomputedCatalogueIndex,
  {
    readonly query: string;
    readonly category: KitComponentCategory | 'all';
    readonly result: CatalogueSearchResult;
  }
>();

function normalizeSearchSpaced(raw: string): string {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ')
    .trim();
}

function normalizeQuerySpaced(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ')
    .trim();
}

function indexSearchRecord(entry: KitCatalogueEntry): IndexedCatalogueSearchRecord {
  const titleSpaced = normalizeSearchSpaced(entry.title);
  const idSpaced = normalizeSearchSpaced(entry.id);
  const allSpaced = normalizeSearchSpaced(
    [
      entry.title,
      entry.id,
      categoryLabel(entry.category),
      entry.category,
      ...entry.parts,
      entry.summary,
      ...entry.scenes.flatMap((scene) => [scene.title, scene.description]),
    ].join(' '),
  );
  return {
    entry,
    titleSpaced,
    titleCompact: titleSpaced.replace(/ /g, ''),
    idSpaced,
    idCompact: idSpaced.replace(/ /g, ''),
    allSpaced,
    allCompact: allSpaced.replace(/ /g, ''),
  };
}

function buildCatalogueIndex(entries: readonly KitCatalogueEntry[]): PrecomputedCatalogueIndex {
  const kinds = new Set(KIT_COMPONENT_CATEGORIES);
  const buckets: Record<KitComponentCategory, KitCatalogueEntry[]> = {
    basics: [],
    'text-entry': [],
    'layers-and-collections': [],
    'canvas-and-charts': [],
  };
  const entryById = new Map<string, KitCatalogueEntry>();
  const jumpLabelById = new Map<string, string>();
  let searchRecords: readonly IndexedCatalogueSearchRecord[] | undefined;
  let totalScenes = 0;

  for (const entry of entries) {
    totalScenes += entry.scenes.length;
    kinds.add(entry.category);
    const bucket = buckets[entry.category] ?? [];
    bucket.push(entry);
    buckets[entry.category] = bucket;
    entryById.set(entry.id, entry);
    jumpLabelById.set(entry.id, `${entry.title} (${entry.scenes.length})`);
  }

  const categoryCounts: Record<KitComponentCategory, number> = {
    basics: buckets.basics.length,
    'text-entry': buckets['text-entry'].length,
    'layers-and-collections': buckets['layers-and-collections'].length,
    'canvas-and-charts': buckets['canvas-and-charts'].length,
  };
  for (const kind of kinds) categoryCounts[kind] = buckets[kind]?.length ?? 0;
  const populatedCategories = [...kinds].filter((cat) => (categoryCounts[cat] ?? 0) > 0);
  const entriesByCategory: Record<KitComponentCategory | 'all', readonly KitCatalogueEntry[]> = {
    all: entries,
    ...buckets,
  };
  const sortAlphabetical = (list: readonly KitCatalogueEntry[]): readonly KitCatalogueEntry[] =>
    [...list].sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  const alphabeticalEntriesByCategory: Record<
    KitComponentCategory | 'all',
    readonly KitCatalogueEntry[]
  > = {
    all: sortAlphabetical(entries),
    basics: sortAlphabetical(buckets.basics),
    'text-entry': sortAlphabetical(buckets['text-entry']),
    'layers-and-collections': sortAlphabetical(buckets['layers-and-collections']),
    'canvas-and-charts': sortAlphabetical(buckets['canvas-and-charts']),
  };
  for (const kind of populatedCategories)
    alphabeticalEntriesByCategory[kind] ??= sortAlphabetical(buckets[kind] ?? []);
  const pageTitleCache = new Map<string, readonly string[]>();

  return {
    totalScenes,
    populatedCategories,
    categoryCounts,
    entriesByCategory,
    alphabeticalEntriesByCategory,
    entryById,
    jumpLabelById,
    // Browsing by page or category never reads the full scene text.
    get searchRecords() {
      searchRecords ??= entries.map(indexSearchRecord);
      return searchRecords;
    },
    getPageTitles: (category, pageSize) => {
      const safeSize = Math.max(1, pageSize);
      const key = `${category}:${safeSize}`;
      const cached = pageTitleCache.get(key);
      if (cached !== undefined) {
        return cached;
      }
      const list = entriesByCategory[category] ?? [];
      const pages = Math.max(1, Math.ceil(list.length / safeSize));
      const titles = Array.from({ length: pages }, (_unused, idx) =>
        list
          .slice(idx * safeSize, (idx + 1) * safeSize)
          .map((e) => e.title)
          .join(' · '),
      );
      pageTitleCache.set(key, titles);
      return titles;
    },
  };
}

function renderDiagnosticBanner(
  t: KitTokens,
  skin: KitSkin,
  host: KitHost | undefined,
  componentCount: number,
  sceneCount: number,
  density: KitDensity,
  platformLabel: string,
): NativeElement {
  const tokenAudit = auditKitTokens(t);
  const vectorPaint = hasVectorPaintSupport();
  const interactions = host?.interactions();

  const tokenStatus = tokenAudit.ok
    ? `tokens: ${tokenAudit.colorCount}/${tokenAudit.colorCount} hex ok`
    : `tokens: INVALID [${tokenAudit.invalidKeys.join(', ')}]`;
  const vectorStatus = vectorPaint ? 'vector-paint: ok' : 'vector-paint: unavailable';
  const platformStatus = `host: ${platformLabel}`;
  const interactionStatus =
    interactions !== undefined
      ? `interactions: ${interactions.count}${interactions.lastTarget !== null ? ` (${interactions.lastTarget} via ${interactions.lastSource ?? 'unknown'})` : ''}`
      : 'interactions: stateless';

  return v_flex()
    .id('simian-kit-diagnostics')
    .w_full()
    .p(t.space.s12)
    .gap(t.space.s4)
    .bg(t.colors.surface)
    .border(t.stroke.hairline)
    .border_color(tokenAudit.ok ? t.colors.border : t.colors.danger)
    .rounded(t.radius.sm)
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .gap(t.space.s8)
        .flex_wrap()
        .child(
          div()
            .text_size(t.fontSize.md)
            .font_weight(t.fontWeight.semibold)
            .text_color(t.colors.foreground)
            .child('Simian Herdr UI · Headless Primitives & Skin Catalogue'),
        )
        .child(
          div()
            .text_size(t.fontSize.xs)
            .text_color(t.colors.accent)
            .child(
              `${componentCount} components · ${sceneCount} scenes · skin: ${skin.name} · density: ${density}`,
            ),
        ),
    )
    .child(
      div()
        .id('simian-kit-host-status')
        .text_size(t.fontSize.xs)
        .text_color(tokenAudit.ok ? t.colors.muted : t.colors.danger)
        .child(
          `${platformStatus} · theme: ${t.appearance} · ${tokenStatus} · ${vectorStatus} · ${interactionStatus}`,
        ),
    );
}

function renderCategoryAndDensityBar(
  ctx: KitRenderContext,
  t: KitTokens,
  entries: readonly KitCatalogueEntry[],
  catalogueIndex: PrecomputedCatalogueIndex,
  activeCategory: KitComponentCategory | 'all',
  activeDensity: KitDensity,
  onSelectCategory: ((category: KitComponentCategory | 'all') => void) | undefined,
  onDensityChange: ((density: KitDensity) => void) | undefined,
): NativeElement {
  const populatedCategories = catalogueIndex.populatedCategories;

  return h_flex()
    .id('simian-kit-category-bar')
    .w_full()
    .justify_between()
    .items_center()
    .gap(t.space.s8)
    .flex_wrap()
    .child(
      h_flex()
        .gap(t.space.s6)
        .items_center()
        .flex_wrap()
        .child(
          renderButton(ctx, {
            id: 'simian-kit-cat-all',
            label: `All kinds (${entries.length})`,
            size: 'xs',
            variant: 'subtle',
            selected: activeCategory === 'all',
            onPress: onSelectCategory !== undefined ? () => onSelectCategory('all') : undefined,
          }),
        )
        .children(
          populatedCategories.map((cat) => {
            const count = catalogueIndex.categoryCounts[cat];
            return renderButton(ctx, {
              id: `simian-kit-cat-${cat}`,
              label: `${categoryLabel(cat)} (${count})`,
              size: 'xs',
              variant: 'subtle',
              selected: activeCategory === cat,
              onPress: onSelectCategory !== undefined ? () => onSelectCategory(cat) : undefined,
            });
          }),
        ),
    )
    .child(
      h_flex()
        .gap(t.space.s4)
        .items_center()
        .children([
          renderButton(ctx, {
            id: 'simian-kit-density-regular',
            label: 'Regular',
            size: 'xs',
            variant: 'outline',
            selected: activeDensity === 'regular',
            onPress: onDensityChange !== undefined ? () => onDensityChange('regular') : undefined,
          }),
          renderButton(ctx, {
            id: 'simian-kit-density-compact',
            label: 'Compact',
            size: 'xs',
            variant: 'outline',
            selected: activeDensity === 'compact',
            onPress: onDensityChange !== undefined ? () => onDensityChange('compact') : undefined,
          }),
        ]),
    );
}

function renderFilterBar(
  ctx: KitRenderContext,
  t: KitTokens,
  entries: readonly KitCatalogueEntry[],
  jumpLabelById: ReadonlyMap<string, string>,
  selectedId: string | null,
  onSelect: ((componentId: string | null) => void) | undefined,
): NativeElement {
  const pillStyles = resolveCatalogueJumpPillStyles(ctx);
  const pillIds = ['simian-kit-filter-all', ...entries.map((e) => `simian-kit-filter-${e.id}`)];
  const focusedAddr = ctx.host?.focusedPartAddress() ?? null;
  const selectedPillId =
    selectedId !== null && pillIds.includes(`simian-kit-filter-${selectedId}`)
      ? `simian-kit-filter-${selectedId}`
      : 'simian-kit-filter-all';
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
    .id('simian-kit-filter-bar')
    .w_full()
    .gap(t.space.s6)
    .items_center()
    .flex_wrap()
    .child(
      renderCatalogueJumpPill({
        id: 'simian-kit-filter-all',
        label: `Paged (${entries.length})`,
        selected: selectedId === null,
        isTabStop: activeTabStopId === 'simian-kit-filter-all',
        styles: pillStyles,
        host: ctx.host,
        onPress: onSelect !== undefined ? () => onSelect(null) : undefined,
        onMoveFocus: (step, cx) => moveJumpFocus(0, step, cx),
      }),
    )
    .children(
      entries.map((entry, idx) => {
        const pillId = `simian-kit-filter-${entry.id}`;
        return renderCatalogueJumpPill({
          id: pillId,
          label: jumpLabelById.get(entry.id) ?? `${entry.title} (${entry.scenes.length})`,
          selected: selectedId === entry.id,
          isTabStop: activeTabStopId === pillId,
          styles: pillStyles,
          host: ctx.host,
          onPress: onSelect !== undefined ? () => onSelect(entry.id) : undefined,
          onMoveFocus: (step, cx) => moveJumpFocus(idx + 1, step, cx),
        });
      }),
    );
}

/**
 * Resolves the `button` `subtle`/`sm` skin styles once per jump bar (`rest` and `selected`)
 * so dozens of jump pills share two cached `SkinPartStyle` records per render.
 */
function resolveCatalogueJumpPillStyles(ctx: KitRenderContext): CatalogueJumpPillStyleSet {
  const env = resolveRenderEnvironment(ctx);
  return {
    rest: resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'button',
        part: 'root',
        variant: 'subtle',
        size: 'sm',
        density: env.density,
      },
      NEUTRAL_SKIN,
    ),
    selected: resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'button',
        part: 'root',
        variant: 'subtle',
        size: 'sm',
        density: env.density,
        states: ['selected'],
      },
      NEUTRAL_SKIN,
    ),
    focused: resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'button',
        part: 'root',
        variant: 'subtle',
        size: 'sm',
        density: env.density,
        states: ['focused'],
      },
      NEUTRAL_SKIN,
    ),
    selectedFocused: resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'button',
        part: 'root',
        variant: 'subtle',
        size: 'sm',
        density: env.density,
        states: ['selected', 'focused'],
      },
      NEUTRAL_SKIN,
    ),
    reducedMotion: env.reducedMotion,
  };
}

/**
 * Renders one lightweight, keyboard-focusable jump pill directly from a
 * pre-resolved `CatalogueJumpPillStyleSet` without allocating a `PrimitiveInstance`.
 */
function renderCatalogueJumpPill(options: {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
  readonly isTabStop?: boolean | undefined;
  readonly styles: CatalogueJumpPillStyleSet;
  readonly host?: KitHost | undefined;
  readonly onPress?: (() => void) | undefined;
  readonly onMoveFocus?:
    | ((step: 'prev' | 'next' | 'first' | 'last', cx: Context) => void)
    | undefined;
}): NativeElement {
  const isFocused = options.host?.isPartFocused(options.id) === true;
  const isTabStop = options.isTabStop ?? true;
  const style = options.selected
    ? isFocused
      ? options.styles.selectedFocused
      : options.styles.selected
    : isFocused
      ? options.styles.focused
      : options.styles.rest;
  const pill = h_flex()
    .id(options.id)
    .role('button')
    .tab_index(isTabStop ? 0 : -1)
    .tab_stop(isTabStop)
    .pressed(options.selected);

  if (options.host !== undefined) {
    if (isTabStop) {
      options.host.registerTabStop({ address: options.id });
    }
    const existingHandle = options.host.getFocusHandle(options.id);
    if (existingHandle !== undefined) {
      pill.track_focus(existingHandle);
    }
  }

  applySkinStyle(pill, style, options.id, { reducedMotion: options.styles.reducedMotion });
  pill.child(options.label);

  const canTakeKeyboard = isTabStop || isFocused;
  const onPress = options.onPress;
  const onMoveFocus = options.onMoveFocus;
  if (onPress !== undefined) {
    onPressClick(
      pill,
      options.id,
      (_ev, cx: Context) => {
        options.host?.focusPart(options.id, cx);
        options.host?.recordInteraction(options.id, 'pointer');
        onPress();
        if (typeof cx.notify === 'function') {
          cx.notify();
        }
      },
      {
        suppressNativeClick: () => consumeSuppressedKeyboardClick(options.id),
        onMouseDown: canTakeKeyboard
          ? () => {
              clearSuppressedKeyboardClicks(options.id);
            }
          : undefined,
      },
    );
    if (canTakeKeyboard) {
      pill.on_key_up((keyEv: KeyEvent) => {
        releaseHeldKeyboardActivation(keyEv.key, options.id);
      });
    }
  }
  if (onPress !== undefined || onMoveFocus !== undefined) {
    pill.on_key_down((keyEv: KeyEvent, cx: Context) => {
      clearClickGesture();
      const lower = keyEv.key.toLowerCase();
      if (
        onPress !== undefined &&
        (lower === 'enter' || lower === 'return' || lower === 'space' || lower === ' ')
      ) {
        const alreadyHeld = armKeyboardActivationGuard(options.id, keyEv);
        cx.stop_propagation();
        if (alreadyHeld !== true) {
          options.host?.focusPart(options.id, cx);
          options.host?.recordInteraction(options.id, 'keyboard');
          onPress();
          if (typeof cx.notify === 'function') {
            cx.notify();
          }
        }
        return;
      }
      if (onMoveFocus !== undefined) {
        if (lower === 'left' || lower === 'arrowleft' || lower === 'up' || lower === 'arrowup') {
          cx.stop_propagation();
          onMoveFocus('prev', cx);
        } else if (
          lower === 'right' ||
          lower === 'arrowright' ||
          lower === 'down' ||
          lower === 'arrowdown'
        ) {
          cx.stop_propagation();
          onMoveFocus('next', cx);
        } else if (lower === 'home') {
          cx.stop_propagation();
          onMoveFocus('first', cx);
        } else if (lower === 'end') {
          cx.stop_propagation();
          onMoveFocus('last', cx);
        }
      }
    });
  }

  return pill;
}

function renderPaginationBar(
  ctx: KitRenderContext,
  t: KitTokens,
  pageIndex: number,
  totalPages: number,
  mountedCount: number,
  onPageChange: ((page: number) => void) | undefined,
): NativeElement {
  return h_flex()
    .id('simian-kit-pagination-bar')
    .w_full()
    .justify_between()
    .items_center()
    .gap(t.space.s8)
    .child(
      div()
        .id('simian-kit-page-label')
        .text_size(t.fontSize.xs)
        .text_color(t.colors.muted)
        .child(
          `Page ${pageIndex + 1} of ${totalPages} · ${mountedCount} mounted (paged to keep frame cost bounded)`,
        ),
    )
    .child(
      h_flex()
        .gap(t.space.s6)
        .items_center()
        .children([
          renderButton(ctx, {
            id: 'simian-kit-page-prev',
            label: 'Prev',
            size: 'xs',
            variant: 'outline',
            disabled: pageIndex <= 0,
            onPress:
              onPageChange !== undefined && pageIndex > 0
                ? () => onPageChange(pageIndex - 1)
                : undefined,
          }),
          renderButton(ctx, {
            id: 'simian-kit-page-next',
            label: 'Next',
            size: 'xs',
            variant: 'outline',
            disabled: pageIndex >= totalPages - 1,
            onPress:
              onPageChange !== undefined && pageIndex < totalPages - 1
                ? () => onPageChange(pageIndex + 1)
                : undefined,
          }),
        ]),
    );
}

function renderCatalogueEntryCard(
  ctx: KitRenderContext,
  t: KitTokens,
  skin: KitSkin,
  entry: KitCatalogueEntry,
): NativeElement {
  const skinStatus = resolveEntrySkinStatus(skin, entry.id);

  return v_flex()
    .id(`simian-kit-entry-${entry.id}`)
    .w_full()
    .p(t.space.s12)
    .gap(t.space.s10)
    .bg(t.colors.surface)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.sm)
    .child(
      v_flex()
        .gap(t.space.s3)
        .child(
          h_flex()
            .justify_between()
            .items_center()
            .gap(t.space.s8)
            .flex_wrap()
            .child(
              h_flex()
                .gap(t.space.s8)
                .items_center()
                .child(
                  div()
                    .text_size(t.fontSize.md)
                    .font_weight(t.fontWeight.semibold)
                    .text_color(t.colors.foreground)
                    .child(entry.title),
                )
                .child(
                  div()
                    .id(`simian-kit-skin-badge-${entry.id}`)
                    .px(t.space.s6)
                    .py(t.space.s2)
                    .rounded(t.radius.xs)
                    .border(t.stroke.hairline)
                    .border_color(skinStatus.skinned ? t.colors.accent : t.colors.border)
                    .bg(skinStatus.skinned ? t.colors.accentSubtle : t.colors.raised)
                    .text_size(t.fontSize.xs)
                    .text_color(skinStatus.skinned ? t.colors.accent : t.colors.soft)
                    .child(skinStatus.label),
                ),
            )
            .child(
              div()
                .text_size(t.fontSize.xs)
                .text_color(t.colors.dim)
                .whitespace_normal()
                .child(`${categoryLabel(entry.category)} · parts: ${entry.parts.join(', ')}`),
            ),
        )
        .child(div().text_size(t.fontSize.xs).text_color(t.colors.muted).child(entry.summary)),
    )
    .children(entry.scenes.map((scene) => renderSceneBlock(ctx, t, scene)));
}

function renderSceneBlock(
  ctx: KitRenderContext,
  t: KitTokens,
  scene: KitComponentScene,
): NativeElement {
  return v_flex()
    .id(`simian-kit-scene-${scene.id}`)
    .w_full()
    .p(t.space.s10)
    .gap(t.space.s8)
    .bg(t.colors.canvas)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.xs)
    .child(
      v_flex()
        .gap(t.space.s2)
        .child(
          div()
            .text_size(t.fontSize.sm)
            .font_weight(t.fontWeight.medium)
            .text_color(t.colors.foreground)
            .child(scene.title),
        )
        .child(div().text_size(t.fontSize.xs).text_color(t.colors.dim).child(scene.description)),
    )
    .child(scene.render(ctx));
}
