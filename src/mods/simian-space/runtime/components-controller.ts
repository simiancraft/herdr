import { KIT_CATALOGUE } from '../../../lib/simian-herdr-ui/catalogue.ts';
import { getCatalogueIndex } from '../../../lib/simian-herdr-ui/kitchen-sink.ts';
import { type ComponentsNeeds, withSpaceCatalogue } from '../views/components/space.ts';
/**
 * Retained lifecycle controller for the Components catalogue screen.
 * Owns one `KitHost` instance so interactive component state, focus handles,
 * density selection, and pagination persist across redraws and dispose cleanly on close.
 */

import { ScrollHandle } from 'gpui-base';
import type { Context, NativeElement, Task } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import {
  createScrollAnchorTracker,
  type ScrollAnchorTracker,
} from '../../../lib/simian-herdr-ui/adapter/scroll-culling.ts';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { renderComponentsTab } from '../views/components/index.ts';
import type { ComponentsScreen } from './components-contract.ts';

const SCROLL_SYNC_DELAY_MS = 16;

export class ComponentsController implements ComponentsScreen {
  private readonly host: KitHost;
  private readonly tokens = simianSpaceTokens();
  private readonly scrollTracker: ScrollAnchorTracker = createScrollAnchorTracker();
  private scrollHandle: ScrollHandle | null = null;
  private scrollFollowUpTask: Task | null = null;

  private readonly entries: typeof KIT_CATALOGUE;
  constructor(needs?: ComponentsNeeds) {
    this.host = createKitHost(needs?.drawing, needs?.onKeysGone);
    this.entries = needs
      ? withSpaceCatalogue(KIT_CATALOGUE, needs.worlds, needs.meter)
      : KIT_CATALOGUE;
  }

  init(): void {
    if (this.scrollHandle === null) {
      this.scrollHandle = ScrollHandle.new();
      getCatalogueIndex(this.entries);
    }
  }

  private renderContext(reducedMotion: boolean, canvasWidth?: number): KitRenderContext {
    return {
      host: this.host,
      tokens: this.tokens,
      skin: SIMIAN_SPACE_SKIN,
      reducedMotion,
      canvasWidth,
    };
  }

  private visitScroll: ScrollHandle | null = null;
  renderCanvas(
    reducedMotion: boolean,
    canvasWidth?: number,
    scroll: ScrollHandle | null = null,
  ): NativeElement {
    if (this.visitScroll !== scroll) {
      this.visitScroll = scroll;
      this.scrollTracker.resetScrollOffset();
      this.syncScroll();
    }
    return renderComponentsTab({
      entries: this.entries,
      ...this.renderContext(reducedMotion, canvasWidth),
      scrollHandle: this.visitScroll ?? this.scrollHandle,
      scrollTracker: this.scrollTracker,
      onScrollActivity: (cx) => this.handleScrollActivity(cx),
    });
  }

  syncScroll(cx?: Context): boolean {
    // The look after a press ends with the next drawing, also when Herdr cuts that one short.
    if (cx !== undefined) this.host.returnGoneKeys();
    return this.scrollTracker.syncScroll(this.visitScroll ?? this.scrollHandle, cx);
  }

  private handleScrollActivity(cx: Context): void {
    this.syncScroll(cx);
    if (typeof cx.spawn !== 'function') {
      return;
    }
    this.scrollFollowUpTask?.cancel();
    const task = cx.spawn(async (asyncCx) => {
      await asyncCx.sleep(SCROLL_SYNC_DELAY_MS);
      if (this.scrollFollowUpTask === task) {
        this.scrollFollowUpTask = null;
        this.syncScroll(asyncCx);
      }
    });
    this.scrollFollowUpTask = task;
  }

  hasFocus(): boolean {
    return this.host.hasFocusedPart();
  }

  leavesPageKeys(): boolean {
    const { host } = this;
    return host.hasFocusedPart() && !host.isTextFieldFocused() && !host.hasActiveModalLayer();
  }

  hasActiveModal(): boolean {
    return this.host.hasActiveModalLayer();
  }

  handleEscape(cx: Context): boolean {
    // Examples of dialogs stand open on the page, often out of sight; the search comes first.
    if (this.host.focusedPartAddress()?.startsWith('components-search:'))
      return this.host.handlePartEscape();
    return this.host.handleEscape(cx);
  }

  clearFocus(): void {
    this.visitScroll = null;
    this.host.clearFocus();
  }

  focusBoundary(edge: 'first' | 'last', cx: Context): boolean {
    return this.host.focusBoundary(edge, cx);
  }

  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult {
    const res = this.host.moveFocus(direction, cx);
    this.handleScrollActivity(cx);
    return res;
  }

  close(): void {
    this.scrollFollowUpTask?.cancel();
    this.scrollFollowUpTask = null;
    this.scrollHandle?.release();
    this.scrollHandle = null;
    this.host.dispose();
  }
}
