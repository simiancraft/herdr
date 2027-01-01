import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { drawWorld, type WorldPictures } from '../../../../bodies/spatial.ts';
import type { AgentLane, FactoryLane } from '../../../../model/activity/types.ts';
import { ICONS } from '../../../../model/assets.ts';
import { agentIdentity } from '../../../../model/body/agent-worlds.ts';
import type { ActivityTailText } from '../../../../model/format/activity.ts';
import type { Body } from '../../../../model/types.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../../../../ui/tokens.ts';

export interface LaneHeadProps {
  readonly t: UiTokens;
  readonly lane: AgentLane | FactoryLane;
  /** The agent as it is now; null for a factory or an agent that is gone. */
  readonly body: Body | null;
  readonly worlds: WorldPictures | undefined;
  readonly planetSize: number;
  /** False where name and tail share one line over the track. */
  readonly hasSubtitle: boolean;
}

/** Who a lane belongs to: its planet or icon, and its name. */
export function renderLaneHead(props: LaneHeadProps): NativeElement {
  const { t, lane, body, worlds, planetSize, hasSubtitle } = props;
  const picture =
    body !== null && worlds !== undefined
      ? drawWorld(worlds, body, planetSize, t, 'activity', false)
      : svg('factoryId' in lane ? ICONS.factory : ICONS.terminal)
          .size(ICON_SIZE.lg)
          .text_color(t.textMuted);
  const name = 'factoryId' in lane ? lane.name : lane.label;
  const subtitle = hasSubtitle ? laneSubtitle(lane, body) : null;
  return h_flex()
    .w_full()
    .items_center()
    .gap(SPACE.s8)
    .child(
      h_flex()
        .w(planetSize)
        .h(hasSubtitle ? planetSize : ICON_SIZE.xl)
        .flex_none()
        .items_center()
        .justify_center()
        .child(picture),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(SPACE.s0)
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .font_semibold()
            .text_color(t.text)
            .truncate()
            .child(name),
        )
        .children(
          subtitle === null
            ? []
            : [div().text_size(TEXT_SIZE.caption).text_color(t.textDim).truncate().child(subtitle)],
        ),
    );
}

/** What a lane comes to: a value and one detail; on one line where the name stands beside it. */
export function renderLaneTail(
  t: UiTokens,
  text: ActivityTailText,
  options: { readonly isAlert: boolean; readonly isBeside: boolean },
): NativeElement {
  const { isAlert, isBeside } = options;
  const value = div().text_color(isAlert ? t.attentionBeacon : t.text);
  if (!isBeside) {
    return value
      .whitespace_nowrap()
      .text_size(TEXT_SIZE.caption)
      .child(text.short ?? `${text.value} · ${text.detail}`);
  }
  return v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .pl(SPACE.s12)
    .child(value.truncate().text_size(TEXT_SIZE.bodyLg).font_semibold().child(text.value))
    .child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).truncate().child(text.detail));
}

function laneSubtitle(lane: AgentLane | FactoryLane, body: Body | null): string | null {
  if ('factoryId' in lane) return null;
  if (body !== null) return body.software ?? agentIdentity(body).providerLabel;
  return lane.machineName;
}
