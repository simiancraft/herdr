import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { renderSkeleton } from '../../../../../lib/simian-herdr-ui/components/skeleton/skeleton.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import { PHASE_HEADER_H, STATION_ROW_H } from '../../../model/factory/layout.ts';
import { formatFactoryRefreshAge } from '../../../model/format/time.ts';
import type { DiagramBox } from '../../../model/geometry.ts';
import type { Factory, Phase, Station } from '../../../model/types.ts';
import { alert } from '../../../ui/alert.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderEmptyStationStrip } from '../stations/station-card.ts';
import type { FactoryViewProps } from '../types.ts';

const tokens = simianSpaceTokens();
export function previewHeader(props: FactoryViewProps, factory: Factory) {
  const { t, nowMs, loadState, handlers } = props;
  const age = formatFactoryRefreshAge(factory.refreshedAtMs, nowMs);
  const failed = loadState.kind === 'failed';
  const head = v_flex()
    .id('factory-preview')
    .w_full()
    .gap(SPACE.s6)
    .child(
      h_flex()
        .gap(SPACE.s10)
        .flex_wrap()
        .items_center()
        .child(div().text_color(t.text).text_size(TEXT_SIZE.title).child('Production flow'))
        .child(
          div()
            .text_color(t.link)
            .text_size(TEXT_SIZE.body)
            .child(`Counts${age ? ` from ${age}` : ''}${failed ? '' : ' · reading cards'}`),
        ),
    );
  if (failed)
    head.child(
      alert(t, {
        tone: 'amber',
        variant: 'strip',
        titleZone: div()
          .flex_1()
          .min_w(SPACE.s0)
          .text_size(TEXT_SIZE.body)
          .whitespace_normal()
          .text_color(t.text)
          .child(loadState.failure),
        actionZone: button(t, {
          id: 'preview-retry',
          icon: ICONS.refresh,
          label: 'Retry',
          variant: 'compact',
          onClick: (cx) => {
            if (handlers.onRetryFactory) handlers.onRetryFactory(factory.id, cx);
            else handlers.onRefreshBoard(cx);
          },
        }),
      }),
    );
  if (!factory.stations.length)
    for (const [phase, count] of Object.entries(factory.summary?.phases ?? {})) {
      head.child(
        card(t, {
          surface: 'dense',
          padding: 'sm',
          contentZone: div().text_color(t.text).child(`${phase} ${count}`),
        }),
      );
    }
  return head;
}

export function previewPhase(
  t: UiTokens,
  phase: Phase,
  stations: readonly Station[],
  box: DiagramBox,
  collapsed: boolean,
  decisions: number,
) {
  const people = stations.some((s) => s.role === 'decision' || s.role === 'parked');
  const total = stations.reduce((n, s) => n + (s.previewCount ?? 0), 0);
  const panel = card(t, {
    id: `preview-${phase.id}`,
    surface: 'dense',
    tone: 'muted',
    overflowHidden: true,
  })
    .p(SPACE.s0)
    .gap(SPACE.s0)
    .absolute()
    .left(box.left)
    .top(box.top)
    .w(box.width)
    .h(box.height)
    .child(
      h_flex()
        .px(SPACE.s10)
        .h(PHASE_HEADER_H)
        .flex_none()
        .items_center()
        .justify_between()
        .child(div().text_color(t.text).text_size(TEXT_SIZE.body).child(phase.label))
        .child(
          h_flex()
            .items_center()
            .gap(SPACE.s6)
            .flex_none()
            .when(
              decisions > 0 &&
                stations.some((s) => s.role === 'decision' && s.presence !== 'blueprint-only'),
              (row) =>
                row.child(
                  div()
                    .text_size(TEXT_SIZE.body)
                    .text_color(t.decision)
                    .child(`${decisions} to decide ·`),
                ),
            )
            .child(
              div()
                .text_color(people ? t.text : t.link)
                .child(people ? `${total} ${total === 1 ? 'card' : 'cards'}` : String(total)),
            ),
        ),
    );
  if (collapsed) return panel;
  const empty: Station[] = [];
  for (const station of stations) {
    if (!station.previewCount) {
      empty.push(station);
      continue;
    }
    panel.child(
      h_flex()
        .h(STATION_ROW_H)
        .flex_none()
        .px(SPACE.s8)
        .items_center()
        .gap(SPACE.s6)
        .child(
          div()
            .flex_1()
            .min_w(SPACE.s0)
            .text_color(t.textMuted)
            .text_size(TEXT_SIZE.body)
            .truncate()
            .child(`${station.code} ${station.label}`),
        )
        .child(
          div()
            .w(SPACE.s28)
            .h(SPACE.s16)
            .overflow_hidden()
            .child(
              renderSkeleton(
                { skin: SIMIAN_SPACE_SKIN, tokens, reducedMotion: true, density: 'compact' },
                {
                  id: `preview-status-${station.id}`,
                  status: 'loading',
                  showTitle: true,
                  showImage: false,
                  showValue: false,
                },
              ),
            ),
        )
        .child(div().text_color(t.text).child(String(station.previewCount))),
    );
  }
  if (empty.length) panel.child(renderEmptyStationStrip(t, 'preview', empty, null));
  return panel;
}
