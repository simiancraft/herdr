/** Bottom observation and event strip and dismissible terminal action notice bar. */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { formatEventTitle } from '../../model/format/event.ts';
import { formatClock } from '../../model/format/time.ts';
import { recentEventsAsc } from '../../model/select/snapshot-index.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { type DotTone, dot } from '../../ui/dot.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { CONTROL, ICON_SIZE, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { BOTTOM_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

const MOTION_TOGGLE_W = 64;
const EVENT_PIP_MAX_W = 140;
const FOOTER_EVENT_LIMIT = 6;

const EVENT_PIP_DOT_TONE: Record<TimelineEvent['kind'], DotTone> = {
  attention: 'blocked',
  completion: 'done',
  exchange: 'link',
  transition: 'muted',
  gap: 'error',
};

/** Dismissible shell banner shown when a terminal action (Peek, Assist, Focus, or Pin) fails. */
export function renderActionNoticeBar(
  t: UiTokens,
  message: string,
  onDismiss: (cx: Context) => void,
  focused = false,
): NativeElement {
  return h_flex()
    .id('action-notice-bar')
    .w_full()
    .flex_none()
    .px(SPACE.s14)
    .py(SPACE.s6)
    .gap(SPACE.s10)
    .items_center()
    .justify_between()
    .bg(t.errorFill)
    .border_t(RULE.hairline)
    .border_color(t.error)
    .child(
      div()
        .min_w(SPACE.s0)
        .flex_1()
        .whitespace_normal()
        .text_size(TEXT_SIZE.body)
        .text_color(t.error)
        .child(message),
    )
    .child(
      applyKeyboardFocusMark(
        div()
          .id('action-notice-dismiss')
          .flex_none()
          .px(SPACE.s8)
          .py(SPACE.s2)
          .bg(t.panelBg)
          .border(RULE.hairline)
          .border_color(t.borderStrong)
          .text_size(TEXT_SIZE.compact)
          .text_color(t.text)
          .cursor_pointer()
          .hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.cyan))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            onDismiss(cx);
          })
          .child('Dismiss'),
        t,
        focused,
      ),
    );
}

/** Bottom observation and event strip kept in one stable place across every view. */
export function renderBottomBar(props: ShellProps): NativeElement {
  const { t, index, replayEventId } = props;
  const focusedId = props.focusedMemberId ?? null;
  const replayEvent: TimelineEvent | null =
    replayEventId !== null ? (index.eventById.get(replayEventId) ?? null) : null;
  const isInspectingEvent = replayEventId !== null;

  return h_flex()
    .w_full()
    .h(BOTTOM_BAR_H)
    .flex_none()
    .px(SPACE.s14)
    .gap(SPACE.s12)
    .items_center()
    .justify_between()
    .bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg)
    .border_t(RULE.hairline)
    .border_color(isInspectingEvent ? t.eventInspection : t.hairline)
    .child(renderObservationBadge(props, replayEvent, isInspectingEvent, focusedId))
    .child(renderTimelineStrip(props, focusedId))
    .child(renderFooterControls(props, focusedId));
}

function renderObservationBadge(
  props: ShellProps,
  replayEvent: TimelineEvent | null,
  isInspectingEvent: boolean,
  focusedId: string | null,
): NativeElement {
  const { t, modePresentation, handlers } = props;

  return h_flex()
    .items_center()
    .gap(SPACE.s8)
    .flex_none()
    .child(
      h_flex()
        .h(CONTROL.buttonSmH)
        .px(SPACE.s8)
        .gap(SPACE.s5)
        .items_center()
        .bg(isInspectingEvent ? t.eventInspection : t.workingFill)
        .border(RULE.hairline)
        .border_color(isInspectingEvent ? t.eventInspection : t.working)
        .text_size(TEXT_SIZE.compact)
        .font_semibold()
        .text_color(isInspectingEvent ? t.onAccent : t.working)
        .child(
          svg(isInspectingEvent ? ICONS.replay : ICONS.live)
            .size(ICON_SIZE.sm)
            .flex_none()
            .text_color(isInspectingEvent ? t.onAccent : t.working),
        )
        .child(
          isInspectingEvent
            ? replayEvent !== null && replayEvent.atMs !== null
              ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}`
              : 'INSPECTING EVENT'
            : modePresentation.modeBadgeLabel,
        ),
    )
    .when(isInspectingEvent, (el) =>
      el.child(
        applyKeyboardFocusMark(
          h_flex()
            .id('return-to-live')
            .h(CONTROL.buttonSmH)
            .px(SPACE.s8)
            .gap(SPACE.s5)
            .items_center()
            .bg(t.panelDenseBg)
            .border(RULE.hairline)
            .border_color(t.borderStrong)
            .text_size(TEXT_SIZE.compact)
            .font_medium()
            .text_color(t.text)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg).border_color(t.text))
            .on_click((_e, cx) => handlers.onReturnToLive(cx))
            .child(svg(ICONS.live).size(ICON_SIZE.sm).flex_none().text_color(t.working))
            .child(modePresentation.returnFromEventLabel),
          t,
          focusedId === 'return-to-live',
        ),
      ),
    );
}

function renderTimelineStrip(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, index, modePresentation } = props;
  const footerEvents = recentEventsAsc(index.eventsDesc, FOOTER_EVENT_LIMIT);

  return h_flex()
    .flex_1()
    .min_w(SPACE.s0)
    .items_center()
    .gap(SPACE.s6)
    .overflow_hidden()
    .children(
      footerEvents.length > 0
        ? footerEvents.map((ev) => renderTimelinePip(props, ev, focusedId))
        : [
            div()
              .text_size(TEXT_SIZE.compact)
              .text_color(t.textDim)
              .child(modePresentation.footerEmptyText),
          ],
    );
}

function renderTimelinePip(
  props: ShellProps,
  ev: TimelineEvent,
  focusedId: string | null,
): NativeElement {
  const { t, replayEventId, modePresentation, handlers } = props;
  const selected = replayEventId === ev.id;
  const eventTitle = formatEventTitle(ev);

  return applyKeyboardFocusMark(
    h_flex()
      .id(`tl-pip-${ev.id}`)
      .h(CONTROL.buttonSmH)
      .px(SPACE.s8)
      .gap(SPACE.s6)
      .items_center()
      .when(selected, (el) => el.bg(t.cyanFill).border(RULE.hairline).border_color(t.cyan))
      .when(!selected, (el) => el.border(RULE.hairline).border_color(t.transparent))
      .text_size(TEXT_SIZE.compact)
      .text_color(selected ? t.cyan : t.textMuted)
      .cursor_pointer()
      .tooltip(
        ev.atMs !== null
          ? `${modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${eventTitle}`
          : `${modePresentation.footerTimePrefix}: not reported · ${eventTitle}`,
      )
      .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text)))
      .on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx))
      .child(dot(t, { tone: EVENT_PIP_DOT_TONE[ev.kind] }))
      .child(div().max_w(EVENT_PIP_MAX_W).truncate().child(eventTitle)),
    t,
    focusedId === `tl-pip-${ev.id}`,
  );
}

function renderFooterControls(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, reducedMotion, nowMs, handlers } = props;

  return h_flex()
    .items_center()
    .gap(SPACE.s10)
    .flex_none()
    .child(
      applyKeyboardFocusMark(
        h_flex()
          .id('toggle-reduced-motion')
          .w(MOTION_TOGGLE_W)
          .h(CONTROL.buttonSmH)
          .items_center()
          .justify_center()
          .bg(reducedMotion ? t.cyanFill : t.panelBg)
          .border(RULE.hairline)
          .border_color(reducedMotion ? t.cyan : t.hairline)
          .text_size(TEXT_SIZE.compact)
          .text_color(reducedMotion ? t.cyan : t.textDim)
          .cursor_pointer()
          .tooltip('Toggle static alternative to motion (M)')
          .hover((s) =>
            reducedMotion
              ? s.bg(t.cyanFill)
              : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.textMuted),
          )
          .on_click((_e, cx) => handlers.onToggleReducedMotion(cx))
          .child(reducedMotion ? 'Static' : 'Motion'),
        t,
        focusedId === 'toggle-reduced-motion',
      ),
    )
    .child(div().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(formatClock(nowMs)));
}
