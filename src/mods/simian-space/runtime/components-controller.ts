/**
 * Retained lifecycle controller for the Components catalogue screen.
 * Owns one `KitHost` instance so interactive component state, focus handles,
 * density selection, and pagination persist across redraws and dispose cleanly on close.
 */

import type { NativeElement } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { renderComponentsTab } from '../views/components/index.ts';

export class ComponentsController {
  private readonly host: KitHost = createKitHost();
  private readonly tokens = simianSpaceTokens();

  renderCanvas(reducedMotion: boolean, canvasWidth?: number): NativeElement {
    return renderComponentsTab({
      host: this.host,
      tokens: this.tokens,
      skin: SIMIAN_SPACE_SKIN,
      reducedMotion,
      canvasWidth,
    });
  }

  close(): void {
    this.host.dispose();
  }
}
