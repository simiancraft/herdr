import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import {
  computeStationExitWindow,
  STATION_EXIT_ROW_GAP_H,
  STATION_EXIT_ROW_H,
  STATION_EXITS_HEADER_GAP_H,
  STATION_EXITS_HEADER_H,
} from '../../../model/factory/layout.ts';
import { isReviewReworkExit, resolveStationExitTarget } from '../../../model/factory/routes.ts';
import { formatExitCondition, formatExitConditionTooltip } from '../../../model/format/station.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Factory, Station } from '../../../model/types.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { listItem } from '../../../ui/list-item.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';

type StationExit = Station['exits'][number];
type ExitWindow = ReturnType<typeof computeStationExitWindow>;

export interface StationExitsSectionInput {
  readonly props: InspectorProps;
  readonly factory: Factory;
  readonly factoryIndex: FactoryIndex;
  readonly station: Station;
  readonly visibleExitRows: number;
}

/** Builds the paged legal exits header and exit-link rows for a station summary. */
export function renderStationExitsSection(input: StationExitsSectionInput): NativeElement {
  const { props, factory, factoryIndex, station, visibleExitRows } = input;
  const { t, handlers } = props;

  const exitWindow = computeStationExitWindow(
    props.stationExitStart ?? 0,
    visibleExitRows,
    station.exits.length,
  );
  const visibleExits = station.exits.slice(exitWindow.start, exitWindow.end);
  const exitRows = visibleExits.map((exit, offset) =>
    renderExitRow(props, factory, factoryIndex, station, exit, exitWindow.start + offset),
  );

  const exitsHeader = renderExitsHeader(t, station.exits.length, exitWindow, handlers);
  const exitsList = v_flex()
    .id('station-exits-list')
    .w_full()
    .gap(STATION_EXIT_ROW_GAP_H)
    .when(exitWindow.paged, (el) =>
      el.on_scroll_wheel((event, cx) => {
        const dy = event.delta.y;
        if (dy === 0) return;
        cx.stop_propagation();
        handlers.onStepStationExits(dy < 0 ? 1 : -1, 'row', exitWindow.count, exitWindow.total, cx);
      }),
    )
    .children(exitRows);

  return v_flex()
    .id('station-exits-section')
    .gap(STATION_EXITS_HEADER_GAP_H)
    .child(exitsHeader)
    .child(exitsList);
}

function renderExitsHeader(
  t: UiTokens,
  totalExits: number,
  exitWindow: ExitWindow,
  handlers: InspectorProps['handlers'],
): NativeElement {
  return h_flex()
    .id('station-exits-header')
    .w_full()
    .h(STATION_EXITS_HEADER_H)
    .flex_none()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.textDim)
        .child(`LEGAL EXITS (${totalExits})`),
    )
    .when(exitWindow.paged, (el) =>
      el.child(
        h_flex()
          .flex_none()
          .items_center()
          .gap(SPACE.s6)
          .child(
            div()
              .id('station-exits-range')
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textDim)
              .child(exitWindow.rangeText ?? ''),
          )
          .child(
            renderExitPageButton(t, {
              id: 'station-exits-prev',
              label: 'Prev',
              tooltip: 'Previous exits',
              enabled: exitWindow.canPrev,
              direction: -1,
              exitWindow,
              handlers,
            }),
          )
          .child(
            renderExitPageButton(t, {
              id: 'station-exits-next',
              label: 'Next',
              tooltip: 'Next exits',
              enabled: exitWindow.canNext,
              direction: 1,
              exitWindow,
              handlers,
            }),
          ),
      ),
    );
}

function renderExitPageButton(
  t: UiTokens,
  options: {
    readonly id: string;
    readonly label: string;
    readonly tooltip: string;
    readonly enabled: boolean;
    readonly direction: -1 | 1;
    readonly exitWindow: ExitWindow;
    readonly handlers: InspectorProps['handlers'];
  },
): NativeElement {
  const { id, label, tooltip, enabled, direction, exitWindow, handlers } = options;
  return button(t, {
    id,
    icon: direction < 0 ? ICONS.chevronLeft : ICONS.chevronRight,
    label,
    tone: 'muted',
    size: 'xs',
    layout: 'none',
    disabled: !enabled,
    tooltip,
    onClick: (cx) =>
      handlers.onStepStationExits(direction, 'page', exitWindow.count, exitWindow.total, cx),
  });
}

function renderExitRow(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  station: Station,
  exit: StationExit,
  absIdx: number,
): NativeElement {
  const { t, handlers } = props;
  const target = resolveStationExitTarget(exit, factoryIndex.stationById);
  const conditionLabel = formatExitCondition(exit.condition);
  const conditionTooltip = formatExitConditionTooltip(exit.condition);
  const conditionEl = div()
    .min_w(SPACE.s0)
    .text_color(t.textDim)
    .truncate()
    .tooltip(conditionTooltip)
    .child(conditionLabel);

  const rowId = `exit-link-${station.id}-${absIdx}`;

  if (target.kind === 'station') {
    const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
    const targetStationId = target.station.id;
    return listItem(t, {
      id: rowId,
      kind: 'inline',
      surface: 'plain',
      height: STATION_EXIT_ROW_H,
      onClick: (cx) => handlers.onFollowStationExit(factory.id, targetStationId, cx),
      titleZone: isRework
        ? h_flex()
            .flex_none()
            .items_center()
            .gap(SPACE.s5)
            .child(div().text_color(t.link).child(`-> ${exit.label}`))
            .child(renderReworkBadge(t))
        : div().flex_none().text_color(t.link).child(`-> ${exit.label}`),
      metaZone: conditionEl,
    });
  }

  if (target.kind === 'unavailable') {
    const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
    return listItem(t, {
      id: rowId,
      kind: 'inline',
      surface: 'plain',
      height: STATION_EXIT_ROW_H,
      titleZone: h_flex()
        .flex_none()
        .items_center()
        .gap(SPACE.s5)
        .child(div().text_color(t.textDim).child(`-> ${exit.label}`))
        .when(isRework, (el) => el.child(renderReworkBadge(t)))
        .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child('(Unavailable)')),
      metaZone: conditionEl,
    });
  }

  return listItem(t, {
    id: rowId,
    kind: 'inline',
    surface: 'plain',
    height: STATION_EXIT_ROW_H,
    titleZone: div().flex_none().text_color(t.textMuted).child(`-> ${exit.label}`),
    metaZone: conditionEl,
  });
}

function renderReworkBadge(t: UiTokens): NativeElement {
  return badge(t, {
    tone: 'cyan',
    variant: 'subtle',
    size: 'micro',
    label: 'Rework',
  });
}
