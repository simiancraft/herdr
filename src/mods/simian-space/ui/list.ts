import { v_flex } from 'gpui-base';
import type { NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { ScrollAreaPadding } from './scroll-area.ts';
import type { UiTokens } from './tokens.ts';
import { RULE } from './tokens.ts';

export interface StaticListOptions {
  /** Optional element id on the vertical list container. */
  readonly id?: string | undefined;
  /** Ordered row elements stacked vertically. */
  readonly itemZones: readonly NativeElement[];
  /** Spacing in pixels between adjacent items. */
  readonly gap?: number | undefined;
  /** Inner padding in pixels on the list container. */
  readonly padding?: ScrollAreaPadding | undefined;
  /** Inserts a hairline divider between adjacent items when true. */
  readonly divider?: boolean | undefined;
  /** Optional accessibility role for the container (for example `'list'`). */
  readonly ariaRole?: Role | undefined;
  /** Rendered element shown instead of an empty stack when `itemZones` is empty. */
  readonly emptyZone?: NativeElement | null | undefined;
}

/**
 * Non-virtualized vertical stack of prebuilt item zones with optional gap, padding,
 * hairline dividers between adjacent rows, and an optional empty zone.
 */
export function staticList(t: UiTokens, options: StaticListOptions): NativeElement {
  if (
    options.itemZones.length === 0 &&
    options.emptyZone !== undefined &&
    options.emptyZone !== null
  ) {
    return options.emptyZone;
  }

  let stack = v_flex().w_full();

  if (options.id !== undefined && options.id.length > 0) {
    stack = stack.id(options.id);
  }

  if (options.ariaRole !== undefined) {
    stack = stack.role(options.ariaRole);
  }

  if (options.padding !== undefined) {
    stack = applyListPadding(stack, options.padding);
  }

  if (options.gap !== undefined) {
    stack = stack.gap(options.gap);
  }

  if (options.divider === true) {
    const withDividers: NativeElement[] = [];
    for (let idx = 0; idx < options.itemZones.length; idx += 1) {
      const zone = options.itemZones[idx];
      if (zone === undefined) continue;
      if (idx > 0) {
        withDividers.push(div().w_full().h(RULE.hairline).flex_none().bg(t.hairline));
      }
      withDividers.push(zone);
    }
    return stack.children(withDividers);
  }

  return stack.children([...options.itemZones]);
}

function applyListPadding(container: NativeElement, padding: ScrollAreaPadding): NativeElement {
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
