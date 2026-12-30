import type { VirtualListScrollHandle } from 'gpui-base';
import { Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import type { ScrollAreaPadding } from './scroll-area.ts';
import { SPACE } from './tokens.ts';

export type VirtualListScrollbar = 'visible' | 'hidden';

export type VirtualListSizing =
  | {
      /** Uniform pixel height shared by every item in the virtualized list. */
      readonly itemExtent: number;
      readonly itemSizes?: undefined;
    }
  | {
      /** Per-item pixel heights, matching `items.length` one-to-one. */
      readonly itemSizes: readonly number[];
      readonly itemExtent?: undefined;
    };

export interface VirtualListBaseOptions<T> {
  /** Stable id for `v_virtual_list` and default name paired with `Scrollbar`. */
  readonly id: string;
  /** Optional id for the outer viewport wrapper that frames the list and scrollbar. */
  readonly viewportId?: string | undefined;
  /** Optional scrollbar pairing id; defaults to `id` so GPUI binds the bar to this list. */
  readonly scrollbarId?: string | undefined;
  /** Whether to mount a vertical `Scrollbar` overlay beside the list. Defaults to `'visible'`. */
  readonly scrollbar?: VirtualListScrollbar | undefined;
  /** Ordered items rendered on demand within the visible viewport. */
  readonly items: readonly T[];
  /** Definite pixel height for the viewport; omit with `fill: true` to flex-fill parent height. */
  readonly height?: number | undefined;
  /** When true (or when `height` is omitted), expands the viewport with `flex_1().min_h(SPACE.s0)`. */
  readonly fill?: boolean | undefined;
  /** Optional virtual list scroll handle created in view init and attached via `track_scroll`. */
  readonly handle?: VirtualListScrollHandle | null | undefined;
  /** Optional spacing in pixels applied to the virtual list element. */
  readonly gap?: number | undefined;
  /** Optional padding in pixels applied to the viewport container. */
  readonly padding?: ScrollAreaPadding | undefined;
  /** Stable key extractor per item; returned keys are reported by `onItemClick`. Defaults to `String(index)`. */
  readonly getKey?: ((item: T, index: number) => string) | undefined;
  /** Row click callback invoked with the clicked item's key; propagation is stopped automatically. */
  readonly onItemClick?: ((key: string, cx: Context) => void) | undefined;
  /** Rendered element shown instead of the virtual list when `items` is empty. */
  readonly emptyZone?: NativeElement | null | undefined;
  /** Collection-tier row callback returning one item element for each visible entry. */
  readonly renderItem: (item: T, index: number) => NativeElement;
}

export type VirtualListOptions<T> = VirtualListBaseOptions<T> & VirtualListSizing;

const SCROLLBAR_OVERLAY: Record<
  VirtualListScrollbar,
  (viewport: NativeElement, barId: string) => NativeElement
> = {
  visible: (viewport, barId) => viewport.child(Scrollbar.vertical(barId).absolute().inset_0()),
  hidden: (viewport) => viewport,
};

/**
 * Domain-free virtualized vertical list pairing `v_virtual_list`, optional
 * `VirtualListScrollHandle`, and a name-matched vertical `Scrollbar` inside a
 * definite-height container. Owns the single allowed virtualized `renderItem` callback.
 */
export function virtualList<T>(options: VirtualListOptions<T>): NativeElement {
  const { items, renderItem, getKey, onItemClick } = options;

  if (items.length === 0 && options.emptyZone !== undefined && options.emptyZone !== null) {
    return options.emptyZone;
  }

  const resolvedSizes: number | number[] =
    options.itemSizes !== undefined
      ? normalizeItemSizes(options.itemSizes, items.length)
      : options.itemExtent;

  let list = v_virtual_list(
    options.id,
    items.length,
    resolvedSizes,
    (idx) => {
      const item = items[idx];
      if (item !== undefined && getKey !== undefined) {
        return getKey(item, idx);
      }
      return String(idx);
    },
    (range) => {
      const rendered: NativeElement[] = [];
      for (let idx = range.start; idx < range.end; idx += 1) {
        const item = items[idx];
        if (item !== undefined) {
          rendered.push(renderItem(item, idx));
        }
      }
      return rendered;
    },
  ).size_full();

  if (options.gap !== undefined) {
    list = list.gap(options.gap);
  }

  if (options.handle !== undefined && options.handle !== null) {
    list = list.track_scroll(options.handle);
  }

  if (onItemClick !== undefined) {
    list = list.on_item_click((key, cx) => {
      cx.stop_propagation();
      onItemClick(key, cx);
    });
  }

  let viewport = v_flex().relative().w_full();

  if (options.viewportId !== undefined && options.viewportId.length > 0) {
    viewport = viewport.id(options.viewportId);
  }

  if (options.height !== undefined) {
    viewport = viewport.h(options.height);
  } else if (options.fill !== false) {
    viewport = viewport.flex_1().min_h(SPACE.s0);
  }

  if (options.padding !== undefined) {
    viewport = applyViewportPadding(viewport, options.padding);
  }

  viewport = viewport.child(list);

  const scrollbarMode: VirtualListScrollbar = options.scrollbar ?? 'visible';
  const scrollbarId = options.scrollbarId ?? options.id;
  return SCROLLBAR_OVERLAY[scrollbarMode](viewport, scrollbarId);
}

function normalizeItemSizes(sizes: readonly number[], count: number): number[] {
  const out: number[] = [];
  const fallback = sizes[sizes.length - 1] ?? SPACE.s1;
  for (let idx = 0; idx < count; idx += 1) {
    out.push(sizes[idx] ?? fallback);
  }
  return out;
}

function applyViewportPadding(container: NativeElement, padding: ScrollAreaPadding): NativeElement {
  if (typeof padding === 'number') {
    return container.p(padding);
  }
  let next = container;
  if (padding.x !== undefined) next = next.px(padding.x);
  if (padding.y !== undefined) next = next.py(padding.y);
  if (padding.top !== undefined) next = next.pt(padding.top);
  if (padding.right !== undefined) next = next.pr(padding.right);
  if (padding.bottom !== undefined) next = next.pb(padding.bottom);
  if (padding.left !== undefined) next = next.pl(padding.left);
  return next;
}
