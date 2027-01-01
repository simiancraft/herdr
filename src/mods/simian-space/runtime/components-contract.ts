/**
 * What `main.js` and `components.js` agree on.
 *
 * Each file holds its own copy of the kit, so nothing of the kit may cross here: no host, no
 * instance, no skin. What crosses is what this file names, and both files carry the mark of the
 * build they came from, so that two files of different builds are noticed before they are used.
 */

import type { ScrollHandle } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import type { ComponentsNeeds } from '../views/components/space.ts';

declare const SIMIAN_BUILD_MARK: string;

/** One mark for the whole build, written by `scripts/build.ts`; the sources run as one build. */
export const BUILD_MARK = typeof SIMIAN_BUILD_MARK === 'string' ? SIMIAN_BUILD_MARK : 'source';

/** The open Components screen: it draws itself and keeps the focus of its own parts. */
export interface ComponentsScreen {
  renderCanvas(
    reducedMotion: boolean,
    canvasWidth: number,
    scroll: ScrollHandle | null,
  ): NativeElement;
  syncScroll(cx?: Context): boolean;
  hasFocus(): boolean;
  /** True while a part has the keyboard that needs none of the page's own keys. */
  leavesPageKeys(): boolean;
  hasActiveModal(): boolean;
  handleEscape(cx: Context): boolean;
  clearFocus(): void;
  focusBoundary(edge: 'first' | 'last', cx: Context): boolean;
  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult;
  close(): void;
}

/** What `components.js` exports. */
export interface ComponentsFile {
  readonly buildMark: string;
  readonly openComponents: (needs: ComponentsNeeds) => ComponentsScreen;
}
