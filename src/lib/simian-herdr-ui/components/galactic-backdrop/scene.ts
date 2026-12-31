/**
 * Blank kitchen-sink catalogue entry for the hollow `galactic-backdrop` scaffold.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderGalacticBackdrop } from './galactic-backdrop.ts';

export const GALACTIC_BACKDROP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'galactic-backdrop',
  title: 'Galactic Backdrop',
  category: 'canvas-and-charts',
  summary: 'Backdrop surface scaffold; its rendering is not designed yet.',
  parts: ['root'],
  scenes: [
    {
      id: 'galactic-backdrop-blank',
      title: 'Blank scaffold',
      description: 'Hollow backdrop entry; its rendering is not designed yet.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderGalacticBackdrop(ctx, {
          id: 'sink-galactic-backdrop-blank',
        }),
    },
  ],
};
