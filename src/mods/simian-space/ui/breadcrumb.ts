/**
 * Domain-free breadcrumb trail primitive with independent closed tables for
 * size and crumb state (current, link, disabled, or static).
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, SPACE, TEXT_SIZE } from './tokens.ts';

export type BreadcrumbSize = 'sm' | 'md';

export interface BreadcrumbItem {
  id?: string;
  label: string;
  current?: boolean;
  disabled?: boolean;
  focused?: boolean;
  shrinkable?: boolean;
  tooltip?: string;
  onClick?: (cx: Context) => void;
}

export interface BreadcrumbOptions {
  id?: string;
  items: readonly BreadcrumbItem[];
  separator?: string;
  size?: BreadcrumbSize;
  role?: 'navigation' | null;
  tooltip?: string;
}

interface BreadcrumbSizeSpec {
  gap: number;
  textSize: number;
}

type BreadcrumbItemState = 'current' | 'disabled' | 'link' | 'static';

interface BreadcrumbStateSpec {
  textColor: ((t: UiTokens) => Color) | null;
  medium: boolean;
  interactive: boolean;
  opacity: number | null;
}

const BREADCRUMB_SIZE_TABLE: Readonly<Record<BreadcrumbSize, BreadcrumbSizeSpec>> = {
  sm: { gap: SPACE.s4, textSize: TEXT_SIZE.compact },
  md: { gap: SPACE.s6, textSize: TEXT_SIZE.body },
};

const BREADCRUMB_STATE_TABLE: Readonly<Record<BreadcrumbItemState, BreadcrumbStateSpec>> = {
  current: {
    textColor: (t) => t.text,
    medium: true,
    interactive: false,
    opacity: null,
  },
  disabled: {
    textColor: (t) => t.textDim,
    medium: false,
    interactive: false,
    opacity: OPACITY.disabled,
  },
  link: {
    textColor: null,
    medium: false,
    interactive: true,
    opacity: null,
  },
  static: {
    textColor: (t) => t.textMuted,
    medium: false,
    interactive: false,
    opacity: null,
  },
};

/**
 * Renders a horizontal breadcrumb navigation trail separated by `separator`
 * (defaults to `'/'`). Deeper crumbs truncate first so surrounding controls
 * keep their fixed positions.
 */
export function breadcrumb(t: UiTokens, options: BreadcrumbOptions): NativeElement {
  const size = options.size ?? 'md';
  const sizeSpec = BREADCRUMB_SIZE_TABLE[size];
  const separator = options.separator ?? '/';

  const container = h_flex();
  if (options.role !== null) {
    container.role(options.role ?? 'navigation');
  }
  container
    .flex_1()
    .min_w(SPACE.s0)
    .overflow_hidden()
    .items_center()
    .gap(sizeSpec.gap)
    .text_size(sizeSpec.textSize)
    .text_color(t.textMuted);

  if (options.id !== undefined) {
    container.id(options.id);
  }
  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    container.tooltip(options.tooltip);
  }

  for (let i = 0; i < options.items.length; i += 1) {
    const item = options.items[i];
    if (item === undefined) continue;
    if (i > 0) {
      container.child(div().flex_none().text_color(t.textDim).child(separator));
    }
    container.child(renderCrumbItem(t, item, i));
  }

  return container;
}

function resolveCrumbState(item: BreadcrumbItem): BreadcrumbItemState {
  if (item.current === true) return 'current';
  if (item.disabled === true) return 'disabled';
  if (item.onClick !== undefined) return 'link';
  return 'static';
}

function renderCrumbItem(t: UiTokens, item: BreadcrumbItem, index: number): NativeElement {
  const state = resolveCrumbState(item);
  const spec = BREADCRUMB_STATE_TABLE[state];
  const shrinkable = item.shrinkable ?? index > 0;

  const el = div();
  if (item.id !== undefined) {
    el.id(item.id);
  }
  if (shrinkable) {
    el.min_w(SPACE.s0).truncate();
  } else {
    el.flex_none();
  }
  if (spec.textColor !== null) {
    el.text_color(spec.textColor(t));
  }
  if (spec.medium) {
    el.font_medium();
  }
  if (spec.opacity !== null) {
    el.opacity(spec.opacity);
  }

  if (item.tooltip !== undefined && item.tooltip.trim().length > 0) {
    el.tooltip(item.tooltip);
  }

  if (spec.interactive) {
    const onClick = item.onClick;
    el.cursor_pointer().hover((s) => s.text_color(t.text));
    onPressClick(el, item.id ?? `breadcrumb:${item.label}`, (_e, cx) => onClick?.(cx));
  }

  el.child(item.label);
  return applyKeyboardFocusMark(el, t, item.focused === true, 'link');
}
