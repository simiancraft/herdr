/** Bottom observation & event strip and dismissible terminal action notice bar. */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { formatEventTitle } from '../../model/format/event.ts';
import { formatClock } from '../../model/format/time.ts';
import { EVENT_KIND_PRESENTATION } from '../../model/presentation.ts';
import { recentEventsAsc } from '../../model/select/snapshot-index.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { toneColor, type UiTokens } from '../../ui/tokens.ts';
import { BOTTOM_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

/** Dismissible shell banner shown when a terminal action (Peek, Assist, Focus, Pin) fails. */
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
    .px(14)
    .py(6)
    .gap(10)
    .items_center()
    .justify_between()
    .bg(t.errorFill)
    .border_t(1)
    .border_color(t.error)
    .child(
      div().min_w(0).flex_1().whitespace_normal().text_size(12).text_color(t.error).child(message),
    )
    .child(
      applyKeyboardFocusMark(
        div()
          .id('action-notice-dismiss')
          .flex_none()
          .px(8)
          .py(2)
          .bg(t.panelBg)
          .border(1)
          .border_color(t.borderStrong)
          .text_size(11.5)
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

/** Bottom observation & event strip kept in one stable place across every view. */
export function renderBottomBar(props: ShellProps): NativeElement {
  const { t, index, replayEventId, reducedMotion, nowMs, handlers } = props;
  const focusedId = props.focusedMemberId ?? null;
  const replayEvent: TimelineEvent | null =
    replayEventId !== null ? (index.eventById.get(replayEventId) ?? null) : null;
  const isInspectingEvent = replayEventId !== null;
  const footerEvents = recentEventsAsc(index.eventsDesc, 6);

  return (
    h_flex()
      .w_full()
      .h(BOTTOM_BAR_H)
      .flex_none()
      .px(14)
      .gap(12)
      .items_center()
      .justify_between()
      .bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg)
      .border_t(1)
      .border_color(isInspectingEvent ? t.eventInspection : t.hairline)
      // Live / Inspecting Event status pill
      .child(
        h_flex()
          .items_center()
          .gap(8)
          .flex_none()
          .child(
            h_flex()
              .h(26)
              .px(8)
              .gap(5)
              .items_center()
              .bg(isInspectingEvent ? t.eventInspection : t.workingFill)
              .border(1)
              .border_color(isInspectingEvent ? t.eventInspection : t.working)
              .text_size(11.5)
              .font_semibold()
              .text_color(isInspectingEvent ? t.onAccent : t.working)
              .child(
                svg(isInspectingEvent ? ICONS.replay : ICONS.live)
                  .size(14)
                  .flex_none()
                  .text_color(isInspectingEvent ? t.onAccent : t.working),
              )
              .child(
                isInspectingEvent
                  ? replayEvent !== null && replayEvent.atMs !== null
                    ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}`
                    : 'INSPECTING EVENT'
                  : props.modePresentation.modeBadgeLabel,
              ),
          )
          .when(isInspectingEvent, (el) =>
            el.child(
              applyKeyboardFocusMark(
                h_flex()
                  .id('return-to-live')
                  .h(26)
                  .px(8)
                  .gap(5)
                  .items_center()
                  .bg(t.panelDenseBg)
                  .border(1)
                  .border_color(t.borderStrong)
                  .text_size(11.5)
                  .font_medium()
                  .text_color(t.text)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hoverBg).border_color(t.text))
                  .on_click((_e, cx) => handlers.onReturnToLive(cx))
                  .child(svg(ICONS.live).size(14).flex_none().text_color(t.working))
                  .child(props.modePresentation.returnFromEventLabel),
                t,
                focusedId === 'return-to-live',
              ),
            ),
          ),
      )
      // Event pips strip (quiet when no events are recorded; never implies fake replay)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .items_center()
          .gap(6)
          .overflow_hidden()
          .children(
            footerEvents.length > 0
              ? footerEvents.map((ev) => {
                  const selected = replayEventId === ev.id;
                  const dotColor = toneColor(t, EVENT_KIND_PRESENTATION[ev.kind].tone);
                  const eventTitle = formatEventTitle(ev);
                  return applyKeyboardFocusMark(
                    h_flex()
                      .id(`tl-pip-${ev.id}`)
                      .h(26)
                      .px(8)
                      .gap(6)
                      .items_center()
                      .when(selected, (el) => el.bg(t.cyanFill).border(1).border_color(t.cyan))
                      .when(!selected, (el) => el.border(1).border_color(t.transparent))
                      .text_size(11.5)
                      .text_color(selected ? t.cyan : t.textMuted)
                      .cursor_pointer()
                      .tooltip(
                        ev.atMs !== null
                          ? `${props.modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${eventTitle}`
                          : `${props.modePresentation.footerTimePrefix}: not reported · ${eventTitle}`,
                      )
                      .hover((s) =>
                        selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text),
                      )
                      .on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx))
                      .child(div().w(6).h(6).rounded(3).flex_none().bg(dotColor))
                      .child(div().max_w(140).truncate().child(eventTitle)),
                    t,
                    focusedId === `tl-pip-${ev.id}`,
                  );
                })
              : [
                  div()
                    .text_size(11.5)
                    .text_color(t.textDim)
                    .child(props.modePresentation.footerEmptyText),
                ],
          ),
      )
      // Right controls: Static/Motion toggle + Now timestamp
      .child(
        h_flex()
          .items_center()
          .gap(10)
          .flex_none()
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('toggle-reduced-motion')
                .w(64)
                .h(26)
                .items_center()
                .justify_center()
                .bg(reducedMotion ? t.cyanFill : t.panelBg)
                .border(1)
                .border_color(reducedMotion ? t.cyan : t.hairline)
                .text_size(11.5)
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
          .child(div().text_size(11.5).text_color(t.textDim).child(formatClock(nowMs))),
      )
  );
}
