import { v_flex } from 'gpui-base';
import { closeOrbit, type SystemPictures } from '../../../bodies/close-orbit.ts';
import { ICONS } from '../../../model/assets.ts';
import { INSPECTOR_BODY_PAD } from '../../../model/geometry.ts';
import { stretchInSight } from '../../../model/in-sight.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { CONTROL, SPACE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';

export function bodySystem(
  props: InspectorProps,
  planet: Body,
  parent: Body | null,
  moons: readonly Body[],
  pictures: SystemPictures,
) {
  const { handlers, t } = props;
  const stage = v_flex().items_center().w_full().gap(SPACE.s4);
  if (parent)
    stage.child(
      button(t, {
        id: `orbit-up-${planet.id}`,
        icon: ICONS.back,
        label: 'Parent',
        tooltip: `Inspect parent · ${parent.label}`,
        onClick: (cx) => handlers.onSelectPlanet(parent.id, cx),
      }),
    );
  const size = Math.round(Math.min(256, Math.max(160, props.canvasHeight * 0.32)));
  const top = INSPECTOR_BODY_PAD + (parent ? CONTROL.actionButtonH + SPACE.s4 : 0);
  const inSight = stretchInSight(props.inspectorScrollHandle, top, top + size);
  return stage.child(
    closeOrbit(
      t,
      planet,
      moons,
      size,
      pictures.within?.(inSight) ?? pictures,
      handlers.onSelectPlanet,
      'inspector',
      handlers.onZoomPlanet,
    ),
  );
}
