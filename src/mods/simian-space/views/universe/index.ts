import type { NativeElement } from 'gpui-kit';
import { renderGalaxyScale, renderUniverseScale } from './galaxy.ts';
import { renderPlanetScale } from './planet/screen.ts';
import { renderSystemScale } from './system.ts';
import type { UniverseCanvasProps } from './types.ts';

/** Main Universe, Galaxy, System, and Planet canvas chassis. */
export function renderUniverseCanvas(props: UniverseCanvasProps): NativeElement {
  switch (props.scale) {
    case 'all':
      return renderUniverseScale(props);
    case 'galaxy':
      return renderGalaxyScale(props);
    case 'system':
      return renderSystemScale(props);
    case 'planet':
      return renderPlanetScale(props);
  }
}
