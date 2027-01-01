import type { ScrollHandle } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from './tokens.ts';

export type ScrollAxis = 'y' | 'x';
export type ScrollBarVisibility = 'visible' | 'hidden';
export type ScrollAreaAlign = 'stretch' | 'start' | 'center';
export type ScrollAreaJustify = 'start' | 'center';

export interface ScrollAreaPaddingEdges {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

export type ScrollAreaPadding = number | ScrollAreaPaddingEdges;

export interface ScrollAreaOptions {
  /**
   * Stable element id for scrolling, testing, and focus targeting. Without one, the host tells the
   * area by its place in the drawing. That moves when something before it comes or goes, and a popup
   * that hangs in the area then misses presses.
   */
  readonly id: string;
  /** Primary scroll axis; `'y'` stacks vertically and `'x'` flows horizontally. Defaults to `'y'`. */
  readonly axis?: ScrollAxis | undefined;
  /** Whether GPUI paints its built-in scrollbar (`'visible'`) or scrolls without one (`'hidden'`). Defaults to `'visible'`. */
  readonly scrollbar?: ScrollBarVisibility | undefined;
  /** Optional scroll handle created in view init and attached via `track_scroll`. */
  readonly handle?: ScrollHandle | null | undefined;
  /** Definite pixel width when the scroll container does not fill its parent horizontally. */
  readonly width?: number | undefined;
  /** Definite pixel height when the scroll container does not flex-fill vertically. */
  readonly height?: number | undefined;
  /** When true and no definite height is set, applies `h_full()` on the container. */
  readonly fullHeight?: boolean | undefined;
  /** When true and no definite extent is set along the scroll axis, fills remaining flex space (`flex_1` + `min_h(0)` or `min_w(0)`). */
  readonly fill?: boolean | undefined;
  /** Cross-axis alignment for scrolled items. Defaults to `'stretch'`. */
  readonly align?: ScrollAreaAlign | undefined;
  /** Main-axis justification for scrolled items. Defaults to `'start'`. */
  readonly justify?: ScrollAreaJustify | undefined;
  /** Spacing in pixels between direct children inside the scroll container. */
  readonly gap?: number | undefined;
  /** Inner padding in pixels (uniform number or per-edge object). */
  readonly padding?: ScrollAreaPadding | undefined;
  /** Single scrollable body element mounted inside the container. */
  readonly contentZone?: NativeElement | null | undefined;
  /** Ordered sequence of scrollable elements mounted inside the container. */
  readonly itemZones?: readonly NativeElement[] | undefined;
}

const CONTAINER_FACTORY: Record<ScrollAxis, () => NativeElement> = {
  y: () => v_flex(),
  x: () => h_flex(),
};

const OVERFLOW_APPLIER: Record<
  ScrollAxis,
  Record<ScrollBarVisibility, (container: NativeElement) => NativeElement>
> = {
  y: {
    visible: (container) => container.overflow_y_scrollbar(),
    hidden: (container) => container.overflow_y_scroll(),
  },
  x: {
    visible: (container) => container.overflow_x_scrollbar(),
    hidden: (container) => container.overflow_x_scroll(),
  },
};

const FILL_APPLIER: Record<ScrollAxis, (container: NativeElement) => NativeElement> = {
  y: (container) => container.flex_1().min_h(SPACE.s0),
  x: (container) => container.flex_1().min_w(SPACE.s0),
};

const ALIGN_APPLIER: Record<ScrollAreaAlign, (container: NativeElement) => NativeElement> = {
  stretch: (container) => container,
  start: (container) => container.items_start(),
  center: (container) => container.items_center(),
};

const JUSTIFY_APPLIER: Record<ScrollAreaJustify, (container: NativeElement) => NativeElement> = {
  start: (container) => container,
  center: (container) => container.justify_center(),
};

/**
 * Domain-free scrollable container primitive supporting vertical or horizontal scrolling,
 * visible or hidden built-in scrollbars, optional scroll-handle tracking, and named zones.
 */
export function scrollArea(options: ScrollAreaOptions): NativeElement {
  const axis: ScrollAxis = options.axis ?? 'y';
  const scrollbar: ScrollBarVisibility = options.scrollbar ?? 'visible';
  const align: ScrollAreaAlign = options.align ?? 'stretch';
  const justify: ScrollAreaJustify = options.justify ?? 'start';

  let container = applyDimensions(
    CONTAINER_FACTORY[axis]().id(options.id),
    axis,
    options.width,
    options.height,
    options.fill === true,
    options.fullHeight === true,
  );
  container = OVERFLOW_APPLIER[axis][scrollbar](container);
  container = ALIGN_APPLIER[align](container);
  container = JUSTIFY_APPLIER[justify](container);

  if (options.handle !== undefined && options.handle !== null) {
    container = container.track_scroll(options.handle);
  }

  if (options.padding !== undefined) {
    container = applyPadding(container, options.padding);
  }

  if (options.gap !== undefined) {
    container = container.gap(options.gap);
  }

  if (options.contentZone !== undefined && options.contentZone !== null) {
    container = container.child(options.contentZone);
  }

  if (options.itemZones !== undefined && options.itemZones.length > 0) {
    container = container.children([...options.itemZones]);
  }

  return container;
}

function applyDimensions(
  container: NativeElement,
  axis: ScrollAxis,
  width: number | undefined,
  height: number | undefined,
  fill: boolean,
  fullHeight: boolean,
): NativeElement {
  let next = container;

  if (width !== undefined) {
    next = next.w(width);
    if (fullHeight && height === undefined) {
      next = next.h_full();
    }
    if (axis === 'y' || !fill) {
      next = next.flex_none();
    }
  } else {
    if (axis === 'y') {
      next = next.w_full();
    }
    if (fullHeight && height === undefined) {
      next = next.h_full();
    }
  }

  if (height !== undefined) {
    next = next.h(height);
    if (axis === 'x' || !fill) {
      next = next.flex_none();
    }
  }

  const hasAxisExtent = axis === 'y' ? height !== undefined : width !== undefined;
  if (fill && !hasAxisExtent) {
    next = FILL_APPLIER[axis](next);
  }

  return next;
}

function applyPadding(container: NativeElement, padding: ScrollAreaPadding): NativeElement {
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
