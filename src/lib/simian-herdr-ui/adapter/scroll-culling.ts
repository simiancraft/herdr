/**
 * Vertical scroll-viewport anchor visibility tracker (`createScrollAnchorTracker`).
 *
 * GPUI's `Popup.new(id, trigger)` paints its `.content(surface)` in a window-level
 * overlay layer outside scroll-container clipping and clamps it to the window edges.
 * When an open anchored popup sits inside a scrollable column and its trigger is
 * scrolled above or below the visible scroll viewport, clamping pins the detached
 * surface over unrelated content near the top or bottom of the window.
 *
 * This tracker measures stacked scroll bands via `on_size_change` (after layout)
 * and reads `ScrollHandle` offsets only inside event handlers or tasks (never during
 * `render`), notifying the view exclusively when an anchor band crosses into or out
 * of the visible scroll viewport.
 */

import type { Context, NativeElement } from 'gpui-kit';

interface ScrollHandleReader {
  offset(): { readonly x: number; readonly y: number };
  content_size(): { readonly width: number; readonly height: number };
  viewport_size(): { readonly width: number; readonly height: number };
}

interface AnchorBandGeometry {
  readonly bandKey: string;
  readonly headerKey?: string | undefined;
  readonly topChromePx?: number | undefined;
  readonly bottomChromePx?: number | undefined;
  readonly innerInsetPx?: number | undefined;
}

type PassStep =
  | { readonly kind: 'advance'; readonly deltaPx: number }
  | { readonly kind: 'chrome'; readonly key: string; readonly gapAfterPx: number }
  | {
      readonly kind: 'anchor';
      readonly geometry: AnchorBandGeometry;
      readonly renderedVisible: boolean;
    };

export interface ScrollAnchorTracker {
  readonly beginPass: (paddingTopPx: number) => void;
  readonly advance: (deltaPx: number) => void;
  readonly observeChromeBand: (
    key: string,
    element: NativeElement,
    gapAfterPx: number,
    handle?: ScrollHandleReader | null,
  ) => void;
  readonly resolveAnchorBandVisible: (geometry: AnchorBandGeometry) => boolean;
  readonly attachAnchorHeaderObserver: (
    geometry: AnchorBandGeometry,
    headerElement: NativeElement,
    handle?: ScrollHandleReader | null,
  ) => void;
  readonly attachAnchorBandObserver: (
    geometry: AnchorBandGeometry,
    bandElement: NativeElement,
    handle?: ScrollHandleReader | null,
  ) => void;
  readonly recordViewportWindowHeight: (
    windowHeightPx: number,
    handle: ScrollHandleReader | null | undefined,
    cx?: Context,
  ) => boolean;
  readonly syncScroll: (
    handle: ScrollHandleReader | null | undefined,
    cx?: { notify(): void },
  ) => boolean;
  readonly resetScrollOffset: () => void;
}

const SIZE_EPSILON_PX = 0.5;
const DEFAULT_MAX_INSET_PX = 12;
const INSET_RATIO = 0.25;
const MAX_EDGE_MARGIN_PX = 8;
const EDGE_MARGIN_RATIO = 0.05;

/**
 * Creates a retained vertical scroll-viewport visibility tracker for anchored overlays.
 */
export function createScrollAnchorTracker(): ScrollAnchorTracker {
  const rawHeights = new Map<string, number>();
  const passSteps: PassStep[] = [];
  let viewportWindowHeight = 0;
  let scrollOffsetY = 0;
  let scrollViewportHeight = 0;
  let passCursorY = 0;
  let passCursorKnown = true;

  const resolveScale = (): number => {
    if (scrollViewportHeight > 0 && viewportWindowHeight > 0) {
      const ratio = viewportWindowHeight / scrollViewportHeight;
      return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    }
    return 1;
  };

  const resolveViewportHeight = (): number =>
    scrollViewportHeight > 0 ? scrollViewportHeight : viewportWindowHeight;

  const readLogicalHeight = (key: string, scale: number): number | undefined => {
    const raw = rawHeights.get(key);
    if (raw === undefined) {
      return undefined;
    }
    return raw / scale;
  };

  const evaluateAnchorAt = (
    geometry: AnchorBandGeometry,
    bandTop: number,
    cursorKnown: boolean,
    scale: number,
    viewportHeight: number,
  ): {
    readonly visible: boolean;
    readonly nextCursorY: number;
    readonly nextCursorKnown: boolean;
  } => {
    const bandHeight = readLogicalHeight(geometry.bandKey, scale);
    if (viewportHeight <= 0) {
      return {
        visible: true,
        nextCursorY: bandTop + (bandHeight ?? 0),
        nextCursorKnown: cursorKnown && bandHeight !== undefined,
      };
    }

    const viewTop = scrollOffsetY;
    const viewBottom = scrollOffsetY + viewportHeight;
    const edgeMargin = Math.min(MAX_EDGE_MARGIN_PX, viewportHeight * EDGE_MARGIN_RATIO);

    if (!cursorKnown) {
      return {
        visible: true,
        nextCursorY: bandTop + (bandHeight ?? 0),
        nextCursorKnown: false,
      };
    }

    if (bandTop >= viewBottom - edgeMargin) {
      return {
        visible: false,
        nextCursorY: bandTop + (bandHeight ?? 0),
        nextCursorKnown: bandHeight !== undefined,
      };
    }

    if (bandHeight === undefined) {
      return {
        visible: true,
        nextCursorY: bandTop,
        nextCursorKnown: false,
      };
    }

    const bandBottom = bandTop + bandHeight;
    if (bandBottom <= viewTop + edgeMargin) {
      return {
        visible: false,
        nextCursorY: bandBottom,
        nextCursorKnown: true,
      };
    }

    const headHeight =
      geometry.headerKey !== undefined ? (readLogicalHeight(geometry.headerKey, scale) ?? 0) : 0;
    const bodyTop = bandTop + (geometry.topChromePx ?? 0) + headHeight;
    const bodyBottom = Math.max(bodyTop, bandBottom - (geometry.bottomChromePx ?? 0));
    const bodySpan = bodyBottom - bodyTop;
    const maxInset = geometry.innerInsetPx ?? DEFAULT_MAX_INSET_PX;
    const inset = Math.min(maxInset, bodySpan * INSET_RATIO);
    const triggerTop = bodyTop + inset;
    const triggerBottom = bodyBottom - inset;
    const visible = triggerBottom > viewTop + edgeMargin && triggerTop < viewBottom - edgeMargin;

    return {
      visible,
      nextCursorY: bandBottom,
      nextCursorKnown: true,
    };
  };

  const hasVisibilityDrift = (): boolean => {
    const viewportHeight = resolveViewportHeight();
    if (viewportHeight <= 0) {
      return false;
    }
    const scale = resolveScale();
    let cursorY = 0;
    let cursorKnown = true;

    for (const step of passSteps) {
      if (step.kind === 'advance') {
        cursorY += step.deltaPx;
      } else if (step.kind === 'chrome') {
        const h = readLogicalHeight(step.key, scale);
        if (h === undefined) {
          cursorKnown = false;
        } else {
          cursorY += h + step.gapAfterPx;
        }
      } else {
        const evaluated = evaluateAnchorAt(
          step.geometry,
          cursorY,
          cursorKnown,
          scale,
          viewportHeight,
        );
        if (evaluated.visible !== step.renderedVisible) {
          return true;
        }
        cursorY = evaluated.nextCursorY;
        cursorKnown = evaluated.nextCursorKnown;
      }
    }
    return false;
  };

  const pullHandleMetrics = (handle: ScrollHandleReader | null | undefined): boolean => {
    if (handle === undefined || handle === null) {
      return false;
    }
    const rawOffset = handle.offset().y;
    const vpHeight = handle.viewport_size().height;
    const contentHeight = handle.content_size().height;
    const maxOffset =
      vpHeight > 0 && contentHeight > vpHeight ? contentHeight - vpHeight : rawOffset;
    const clampedOffset = Math.max(0, Math.min(rawOffset, maxOffset));

    const changed =
      Math.abs(clampedOffset - scrollOffsetY) >= SIZE_EPSILON_PX ||
      (vpHeight > 0 && Math.abs(vpHeight - scrollViewportHeight) >= SIZE_EPSILON_PX);

    scrollOffsetY = clampedOffset;
    if (vpHeight > 0) {
      scrollViewportHeight = vpHeight;
    }
    return changed;
  };

  const recordBandSize = (
    key: string,
    rawHeightPx: number,
    handle: ScrollHandleReader | null | undefined,
    cx?: Context,
  ): void => {
    if (!Number.isFinite(rawHeightPx) || rawHeightPx < 0) {
      return;
    }
    const prev = rawHeights.get(key);
    const heightChanged = prev === undefined || Math.abs(prev - rawHeightPx) >= SIZE_EPSILON_PX;
    if (heightChanged) {
      rawHeights.set(key, rawHeightPx);
    }
    const scrollChanged = pullHandleMetrics(handle);
    if ((heightChanged || scrollChanged) && hasVisibilityDrift()) {
      cx?.notify();
    }
  };

  return {
    beginPass: (paddingTopPx: number) => {
      passSteps.length = 0;
      passCursorY = paddingTopPx;
      passCursorKnown = true;
      if (paddingTopPx !== 0) {
        passSteps.push({ kind: 'advance', deltaPx: paddingTopPx });
      }
    },
    advance: (deltaPx: number) => {
      if (deltaPx === 0) {
        return;
      }
      passCursorY += deltaPx;
      passSteps.push({ kind: 'advance', deltaPx });
    },
    observeChromeBand: (key, element, gapAfterPx, handle) => {
      element.on_size_change((size, cx) => {
        recordBandSize(key, size.height, handle, cx);
      });
      passSteps.push({ kind: 'chrome', key, gapAfterPx });
      const scale = resolveScale();
      const h = readLogicalHeight(key, scale);
      if (h === undefined) {
        passCursorKnown = false;
      } else {
        passCursorY += h + gapAfterPx;
      }
    },
    resolveAnchorBandVisible: (geometry) => {
      const scale = resolveScale();
      const viewportHeight = resolveViewportHeight();
      const evaluated = evaluateAnchorAt(
        geometry,
        passCursorY,
        passCursorKnown,
        scale,
        viewportHeight,
      );
      passSteps.push({
        kind: 'anchor',
        geometry,
        renderedVisible: evaluated.visible,
      });
      passCursorY = evaluated.nextCursorY;
      passCursorKnown = evaluated.nextCursorKnown;
      return evaluated.visible;
    },
    attachAnchorHeaderObserver: (geometry, headerElement, handle) => {
      if (geometry.headerKey !== undefined) {
        const headerKey = geometry.headerKey;
        headerElement.on_size_change((size, cx) => {
          recordBandSize(headerKey, size.height, handle, cx);
        });
      }
    },
    attachAnchorBandObserver: (geometry, bandElement, handle) => {
      bandElement.on_size_change((size, cx) => {
        recordBandSize(geometry.bandKey, size.height, handle, cx);
      });
    },
    recordViewportWindowHeight: (windowHeightPx, handle, cx) => {
      if (!Number.isFinite(windowHeightPx) || windowHeightPx <= 0) {
        return false;
      }
      const viewportChanged = Math.abs(windowHeightPx - viewportWindowHeight) >= SIZE_EPSILON_PX;
      viewportWindowHeight = windowHeightPx;
      const scrollChanged = pullHandleMetrics(handle);
      if ((viewportChanged || scrollChanged) && hasVisibilityDrift()) {
        cx?.notify();
        return true;
      }
      return false;
    },
    syncScroll: (handle, cx) => {
      pullHandleMetrics(handle);
      if (hasVisibilityDrift()) {
        cx?.notify();
        return true;
      }
      return false;
    },
    resetScrollOffset: () => {
      scrollOffsetY = 0;
    },
  };
}
