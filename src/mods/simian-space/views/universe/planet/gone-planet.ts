import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { DOORS } from '../../../model/nav/way-in.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { HEADING_FONT, ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { UniverseCanvasProps } from '../types.ts';

/**
 * Stands where the picture and the facts of an agent were that is no longer there: its name where
 * that is known, and the way back to the others.
 */
export function renderGonePlanet(props: UniverseCanvasProps, former: Body | null): NativeElement {
  const { t } = props;
  const box = v_flex()
    .id('planet-gone')
    .size_full()
    .min_w(SPACE.s0)
    .items_center()
    .justify_center()
    .gap(SPACE.s14);
  if (former !== null) {
    box.child(
      div()
        .id('planet-name')
        .max_w_full()
        .truncate()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.displayLg)
        .font_semibold()
        .text_color(t.text)
        .child(
          iconWord({
            ...ROLE_ICON[former.role],
            word: former.label,
            color: t.text,
            size: ICON_SIZE.lg,
          }),
        ),
    );
  }
  return box
    .child(
      div()
        .id('planet-gone-words')
        .max_w_full()
        .whitespace_normal()
        .text_center()
        .text_size(TEXT_SIZE.subhead)
        .text_color(t.textMuted)
        .child(describeGone(former, props.index)),
    )
    .child(renderWayBack(props));
}

// Only a machine that answers tells that an agent has ended.
export function describeGone(
  former: Pick<Body, 'machineId'> | null,
  { machineById }: SnapshotIndex,
): string {
  switch (former === null ? undefined : machineById.get(former.machineId)?.connection) {
    case 'connected':
      return 'This agent has ended.';
    case 'unavailable':
      return 'The machine of this agent is away.';
    case 'loading':
      return 'The machine of this agent is connecting.';
    default:
      return 'This agent is not listed now.';
  }
}

// To its system, or to the next larger place that is still there.
function renderWayBack({
  t,
  index,
  systemId,
  machineId,
  handlers,
  planetScreen,
}: UniverseCanvasProps): NativeElement {
  const system = systemId === null ? undefined : index.systemById.get(systemId);
  const machine = machineId === null ? undefined : index.machineById.get(machineId);
  const { icon, label } =
    system !== undefined
      ? DOORS.system
      : machine !== undefined
        ? DOORS.machine
        : { icon: ICONS.universe, label: 'Universe' };
  return button(t, {
    id: 'planet-gone-back',
    icon,
    label,
    tooltip: `Back to ${system?.name ?? machine?.displayName ?? 'the universe'}`,
    size: 'sm',
    focused: planetScreen?.focusedId === 'planet-gone-back',
    onClick: (cx) => {
      if (system !== undefined) handlers.onZoomSystem(system.id, cx);
      else if (machine !== undefined) handlers.onZoomMachine(machine.id, cx);
      else handlers.onZoomUniverse(cx);
    },
  });
}
