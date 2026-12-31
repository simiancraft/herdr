/**
 * Retained lifecycle controller for the Components catalogue screen.
 * Owns one `KitHost` instance so interactive component state, focus handles,
 * density selection, and pagination persist across redraws and dispose cleanly on close.
 */

import { ScrollHandle } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { renderComponentsTab } from '../views/components/index.ts';

export class ComponentsController {
  private readonly host: KitHost = createKitHost();
  private readonly tokens = simianSpaceTokens();
  private scrollHandle: ScrollHandle | null = null;

  init(): void {
    if (this.scrollHandle === null) {
      this.scrollHandle = ScrollHandle.new();
    }
  }

  renderContext(reducedMotion: boolean, canvasWidth?: number): KitRenderContext {
    return {
      host: this.host,
      tokens: this.tokens,
      skin: SIMIAN_SPACE_SKIN,
      reducedMotion,
      canvasWidth,
    };
  }

  renderCanvas(reducedMotion: boolean, canvasWidth?: number): NativeElement {
    return renderComponentsTab({
      ...this.renderContext(reducedMotion, canvasWidth),
      scrollHandle: this.scrollHandle,
    });
  }

  hasFocus(): boolean {
    return this.host.hasFocusedPart();
  }

  hasActiveModal(): boolean {
    return this.host.hasActiveModalLayer();
  }

  handleEscape(cx: Context): boolean {
    return this.host.handleEscape(cx);
  }

  clearFocus(): void {
    this.host.clearFocus();
  }

  focusBoundary(edge: 'first' | 'last', cx: Context): boolean {
    return this.host.focusBoundary(edge, cx);
  }

  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult {
    return this.host.moveFocus(direction, cx);
  }

  close(): void {
    this.scrollHandle?.release();
    this.scrollHandle = null;
    this.host.dispose();
  }
}
