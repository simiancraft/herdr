import type { NativeElement } from 'gpui-kit';
import { renderGalaxyScale, renderUniverseScale } from './galaxy.ts';
import type { UniverseCanvasProps } from './layout.ts';
import { renderPlanetScale } from './planet.ts';
import { renderSystemScale } from './system.ts';

/** Main Universe / Galaxy / System / Planet canvas renderer. */
export function renderUniverseCanvas(props: UniverseCanvasProps): NativeElement {
  const { scale } = props;
  switch (scale) {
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
