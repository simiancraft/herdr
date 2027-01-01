/**
 * One planet or moon on a screen of its own: its picture at the largest size, what it is and does
 * beside it, and under the first screen its record over time, all in one scroll area.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { stretchInSight } from '../../../model/in-sight.ts';
import { openBody } from '../../../model/select/planet-steps.ts';
import type { Body } from '../../../model/types.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { SPACE } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps } from '../types.ts';
import { renderPlanetFacts } from './facts.ts';
import { focusBand, SECTION_GAP } from './focus-band.ts';
import { renderGonePlanet } from './gone-planet.ts';
import { type PlanetLayout, pictureEnd, planetLayout } from './layout.ts';
import { renderPictureSlot, renderPlanetPicture } from './picture.ts';
import type { PlanetScreen } from './types.ts';

const MAP_H = 150;
/** The child of the page that stands over the stretch to bring into view. */
export const FOCUS_BAND_AT = 2;

/** Where the small map stands in the place kept for it, or null where there is no such place. */
export function planetMapPlace(
  width: number,
  height: number,
): { readonly right: number; readonly bottom: number } | null {
  const layout = planetLayout({ width, height, mapHeight: MAP_H });
  return layout.showsMap ? { right: 0, bottom: 0 } : null;
}

export function renderPlanetScale(props: UniverseCanvasProps): NativeElement {
  const { index, planetId, planetScreen } = props;
  const planet = planetId === null ? null : openBody(index, planetId);
  if (planet === null || planetScreen === undefined) return renderGonePlanet(props, null);
  const { focusedId, scroll } = planetScreen;
  const layout = planetLayout({
    width: props.canvasWidth,
    height: props.canvasHeight,
    mapHeight: MAP_H,
  });
  const first = (layout.side === 'beside' ? h_flex().items_start() : v_flex().items_center())
    .id('planet-first-screen')
    .w_full()
    .h(layout.firstHeight)
    .flex_none()
    .p(layout.pad)
    .gap(layout.gap);
  if (index.bodyById.has(planet.id)) fillFirstScreen(first, props, planet, planetScreen, layout);
  else first.child(renderGonePlanet(props, planet));
  const band =
    focusedId === null || focusedId === undefined
      ? null
      : focusBand(layout, props.canvasHeight, focusedId);
  return scrollArea({
    // Another planet begins at the top.
    id: `planet-scroll-${planet.id}`,
    fill: true,
    fullHeight: true,
    handle: scroll?.page,
    itemZones: [
      first,
      v_flex()
        .w_full()
        .flex_none()
        .items_center()
        .gap(SECTION_GAP)
        .pb(SECTION_GAP)
        .children([...planetScreen.sections(planet, layout.sectionWidth)]),
      ...(band === null
        ? []
        : [div().absolute().left(SPACE.s0).top(band.top).w(SPACE.s0).h(band.height)]),
    ],
  });
}

// The picture, and beside or below it the facts and the small map.
function fillFirstScreen(
  first: NativeElement,
  props: UniverseCanvasProps,
  planet: Body,
  planetScreen: PlanetScreen,
  layout: PlanetLayout,
): void {
  const { t, index, handlers, pictures } = props;
  const { focusedId, scroll } = planetScreen;
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const picture =
    pictures === undefined
      ? renderPictureSlot(layout.picture)
      : renderPlanetPicture({
          t,
          planet,
          moons,
          index,
          frame: layout.picture,
          pictures:
            pictures.within?.(stretchInSight(scroll?.page, 0, pictureEnd(layout))) ?? pictures,
          onZoom: handlers.onZoomPlanet,
        });
  const facts = renderPlanetFacts({
    t,
    planet,
    moons,
    index,
    usage: props.snapshot.usage ?? 'on',
    nowMs: props.nowMs,
    layout,
    pictures,
    actions: planetScreen.actions(planet),
    places: layout.showsMap ? undefined : props.places,
    onTerminal: planetScreen.onTerminal,
    onFocus: planetScreen.onFocus,
    onPin: planetScreen.onPin,
    onZoom: handlers.onZoomPlanet,
    focusedId,
    moonRows: scroll?.moons,
  });
  if (layout.side === 'beside') {
    first.child(h_flex().flex_1().h_full().items_center().justify_center().child(picture)).child(
      v_flex()
        .h_full()
        .flex_none()
        .justify_between()
        .child(facts)
        .children(
          layout.showsMap
            ? [
                div()
                  .id('planet-map')
                  .relative()
                  .w(layout.factsWidth)
                  .h(MAP_H)
                  .flex_none()
                  .children(planetScreen.map ? [planetScreen.map] : []),
              ]
            : [],
        ),
    );
  } else {
    first.child(picture).child(facts);
  }
}
