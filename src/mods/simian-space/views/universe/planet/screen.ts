/**
 * One planet or moon on a screen of its own: its picture at the largest size, what it is and does
 * beside it, and under the first screen its record over time, all in one scroll area.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { stretchInSight } from '../../../model/in-sight.ts';
import { openBody } from '../../../model/select/planet-steps.ts';
import type { Body } from '../../../model/types.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { SPACE } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps } from '../types.ts';
import { renderPlanetFacts } from './facts.ts';
import { focusBand, SECTION_GAP } from './focus-band.ts';
import { describeGone, renderGonePlanet } from './gone-planet.ts';
import { type PlanetLayout, pictureEnd, planetLayout } from './layout.ts';
import { renderPictureSlot, renderPlanetPicture } from './picture.ts';
import type { PlanetScreen } from './types.ts';

/** The child of the page that stands over the stretch to bring into view. */
export const FOCUS_BAND_AT = 2;

export function renderPlanetScale(props: UniverseCanvasProps): NativeElement {
  const { index, planetId, planetScreen } = props;
  const planet = planetId === null ? null : openBody(index, planetId);
  if (planet === null || planetScreen === undefined) return renderGonePlanet(props, null);
  const { focusedId, scroll } = planetScreen;
  const layout = planetLayout({ width: props.canvasWidth, height: props.canvasHeight });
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

// The picture, and beside or below it the facts.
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
  const inspected = planetScreen.inspectedMoon;
  const subject = inspected === undefined ? planet : index.bodyById.get(inspected.id);
  if (inspected)
    first.relative().child(
      onPressClick(
        div()
          .id('planet-sky')
          .absolute()
          .top(SPACE.s0)
          .left(SPACE.s0)
          .w(
            layout.side === 'beside'
              ? props.canvasWidth - layout.factsWidth - layout.pad
              : props.canvasWidth,
          )
          .h(layout.side === 'beside' ? layout.firstHeight : layout.picture + layout.pad),
        'planet-sky',
        (_event, cx) => handlers.onSelectPlanet(planet.id, cx),
      ),
    );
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
          inspectedId: inspected?.id,
          onClick: handlers.onClickPlanet,
        });
  const facts = renderPlanetFacts({
    t,
    planet: subject ?? planet,
    root: planet,
    ended:
      subject === undefined && inspected
        ? `${inspected.label} · ${describeGone(inspected, index)}`
        : undefined,
    onClick: handlers.onClickPlanet,
    onReturn: (cx) => handlers.onSelectPlanet(planet.id, cx),
    moons,
    index,
    usage: props.snapshot.usage ?? 'on',
    nowMs: props.nowMs,
    layout,
    pictures,
    actions: planetScreen.actions(subject ?? planet),
    onTerminal: planetScreen.onTerminal,
    onFocus: planetScreen.onFocus,
    onPin: planetScreen.onPin,
    onZoom: handlers.onZoomPlanet,
    focusedId,
    moonRows: scroll?.moons,
  });
  if (layout.side === 'beside') {
    first
      .child(h_flex().flex_1().h_full().items_center().justify_center().child(picture))
      .child(facts);
  } else {
    first.child(picture).child(facts);
  }
}
