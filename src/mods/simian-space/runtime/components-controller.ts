/**
 * Retained lifecycle controller for the Components catalogue screen.
 * Owns one `KitHost` instance so interactive component state, focus handles,
 * density selection, and pagination persist across redraws and dispose cleanly on close.
 */

import type { NativeElement } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import { renderComponentsTab } from '../views/components/index.ts';

export class ComponentsController {
  private readonly host: KitHost = createKitHost();

  renderCanvas(reducedMotion: boolean): NativeElement {
    return renderComponentsTab({
      host: this.host,
      reducedMotion,
    });
  }

  close(): void {
    this.host.dispose();
  }
}
