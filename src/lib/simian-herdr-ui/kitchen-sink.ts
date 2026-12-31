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
import { div, type NativeElement } from 'gpui-kit';
import { window as herdrWindow } from 'herdr';
import { hasVectorPaintSupport } from './adapter/apply-skin.ts';
import type { KitHost } from './adapter/host.ts';
import { type KitRenderContext, resolveRenderEnvironment } from './adapter/render-part.ts';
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
import type { KitDensity, KitSkin } from './skins/contract.ts';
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

interface SinkBrowserState {
  readonly category: KitComponentCategory | 'all';
  readonly selectedId: string | null;
  readonly page: number;
  readonly density: KitDensity;
}

export const kitchenSinkBrowserPrimitive = definePrimitive({
  name: 'kitchen-sink-browser',
  state: (_options: PrimitiveBaseOptions): SinkBrowserState => ({
    category: 'all',
    selectedId: null,
    page: 0,
    density: 'regular',
  }),
  api: (context) => ({
    getState: () => context.store.get(),
    setCategory: (category: KitComponentCategory | 'all') => {
      context.store.set({ category, selectedId: null, page: 0 });
    },
    setSelectedId: (selectedId: string | null) => {
      context.store.set({ selectedId, page: 0 });
    },
    setPage: (page: number) => {
      context.store.set({ page: Math.max(0, page) });
    },
    setDensity: (density: KitDensity) => {
      context.store.set({ density });
    },
  }),
  slots: (slot) => ({
    root: slot({}),
  }),
});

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
  const categoryEntries =
    category === 'all' ? entries : entries.filter((entry) => entry.category === category);
  const matching =
    selectedId === null
      ? categoryEntries
      : categoryEntries.filter((entry) => entry.id === selectedId);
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

  const { categoryEntries, pageEntries, pageIndex, totalPages } = sliceCataloguePage(
    entries,
    activeCategory,
    selectedId,
    requestedPage,
    pageSize,
  );

  const totalScenes = entries.reduce((sum, entry) => sum + entry.scenes.length, 0);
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
        activeCategory,
        activeDensity,
        handleSelectCategory,
        handleDensityChange,
      ),
    )
    .child(renderFilterBar(ctx, t, categoryEntries, selectedId, handleSelectComponent))
    .when(pagerBar !== null, (el) => (pagerBar !== null ? el.child(pagerBar) : el))
    .children(pageEntries.map((entry) => renderCatalogueEntryCard(ctx, t, baseEnv.skin, entry)));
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
  activeCategory: KitComponentCategory | 'all',
  activeDensity: KitDensity,
  onSelectCategory: ((category: KitComponentCategory | 'all') => void) | undefined,
  onDensityChange: ((density: KitDensity) => void) | undefined,
): NativeElement {
  const populatedCategories = KIT_COMPONENT_CATEGORIES.filter((cat) =>
    entries.some((entry) => entry.category === cat),
  );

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
            const count = entries.filter((entry) => entry.category === cat).length;
            return renderButton(ctx, {
              id: `simian-kit-cat-${cat}`,
              label: `${KIT_CATEGORY_LABELS[cat]} (${count})`,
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
  selectedId: string | null,
  onSelect: ((componentId: string | null) => void) | undefined,
): NativeElement {
  return h_flex()
    .id('simian-kit-filter-bar')
    .w_full()
    .gap(t.space.s6)
    .items_center()
    .flex_wrap()
    .child(
      renderButton(ctx, {
        id: 'simian-kit-filter-all',
        label: `Paged (${entries.length})`,
        size: 'sm',
        variant: 'subtle',
        selected: selectedId === null,
        onPress: onSelect !== undefined ? () => onSelect(null) : undefined,
      }),
    )
    .children(
      entries.map((entry) =>
        renderButton(ctx, {
          id: `simian-kit-filter-${entry.id}`,
          label: `${entry.title} (${entry.scenes.length})`,
          size: 'sm',
          variant: 'subtle',
          selected: selectedId === entry.id,
          onPress: onSelect !== undefined ? () => onSelect(entry.id) : undefined,
        }),
      ),
    );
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
                .child(`${KIT_CATEGORY_LABELS[entry.category]} · parts: ${entry.parts.join(', ')}`),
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
