/**
 * What a screen needs to browse `KIT_CATALOGUE`: the browser's state (kind, page, density, and
 * search), groupings and counts, ranked search, and one page of entries at a time, so that no
 * screen has to draw every scene at once.
 */

import { window as herdrWindow } from 'herdr';
import {
  KIT_CATEGORY_LABELS,
  KIT_COMPONENT_CATEGORIES,
  type KitCatalogueEntry,
  type KitComponentCategory,
} from './components/scene-types.ts';
import { definePrimitive, type PrimitiveBaseOptions } from './define-primitive.ts';
import type { KitDensity } from './skins/contract.ts';

export const DEFAULT_KITCHEN_SINK_PAGE_SIZE = 4;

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
  readonly searchRecords: readonly IndexedCatalogueSearchRecord[];
  readonly getPageTitles: (
    category: KitComponentCategory | 'all',
    pageSize: number,
  ) => readonly string[];
}

/**
 * Memoizes static catalogue groupings, scene counts, lazy search text, and page hover
 * titles per `entries` reference so no static structure is re-scanned on `notify()`.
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
  let searchRecords: readonly IndexedCatalogueSearchRecord[] | undefined;
  let totalScenes = 0;

  for (const entry of entries) {
    totalScenes += entry.scenes.length;
    kinds.add(entry.category);
    const bucket = buckets[entry.category] ?? [];
    bucket.push(entry);
    buckets[entry.category] = bucket;
    entryById.set(entry.id, entry);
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
