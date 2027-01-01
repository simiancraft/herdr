/** Bottom observation and event strip and dismissible terminal action notice bar. */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ABOUT_TITLE, ABOUT_TRIGGER_ID } from '../../model/about.ts';
import { ICONS } from '../../model/assets.ts';
import { formatEventTitle } from '../../model/format/event.ts';
import { formatClock } from '../../model/format/time.ts';
import { eventBadgePresentation } from '../../model/mode.ts';
import { recentEventsAsc } from '../../model/select/snapshot-index.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { alert } from '../../ui/alert.ts';
import { badge } from '../../ui/badge.ts';
import { button } from '../../ui/button.ts';
import { dot } from '../../ui/dot.ts';
import { emptyState } from '../../ui/empty.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { toggleChip } from '../../ui/toggle.ts';
import {
  CONTROL,
  ICON_SIZE,
  RULE,
  SPACE,
  TEXT_SIZE,
  toneColor,
  type UiTokens,
} from '../../ui/tokens.ts';
import { BOTTOM_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

const MOTION_TOGGLE_W = 64;
const EVENT_PIP_MAX_W = 140;
const FOOTER_EVENT_LIMIT = 6;

/** Dismissible shell banner shown when a terminal action (Peek, Assist, Focus, or Pin) fails. */
export function renderActionNoticeBar(
  t: UiTokens,
  message: string,
  onDismiss: (cx: Context) => void,
  focused = false,
): NativeElement {
  return alert(t, {
    id: 'action-notice-bar',
    tone: 'danger',
    variant: 'strip',
    contentZone: div()
      .min_w(SPACE.s0)
      .flex_1()
      .whitespace_normal()
      .text_size(TEXT_SIZE.body)
      .text_color(t.error)
      .child(message),
    actionZone: button(t, {
      id: 'action-notice-dismiss',
      icon: ICONS.close,
      label: 'Dismiss',
      tone: 'surface',
      size: 'pill',
      focused,
      onClick: onDismiss,
    }),
  });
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

  const badgeLabel = isInspectingEvent
    ? replayEvent !== null && replayEvent.atMs !== null
      ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}`
      : 'INSPECTING EVENT'
    : modePresentation.modeBadgeLabel;

  return h_flex()
    .items_center()
    .gap(SPACE.s8)
    .flex_none()
    .child(
      badge(t, {
        tone: isInspectingEvent ? 'indigo' : 'success',
        variant: isInspectingEvent ? 'solid' : 'subtle',
        size: 'bar',
        icon: isInspectingEvent ? ICONS.replay : ICONS.live,
        label: badgeLabel,
      }),
    )
    .when(isInspectingEvent, (el) =>
      el.child(
        button(t, {
          id: 'return-to-live',
          label: modePresentation.returnFromEventLabel,
          icon: ICONS.live,
          iconTone: 'success',
          tone: 'dense',
          size: 'sm',
          layout: 'intrinsic',
          align: 'start',
          focused: focusedId === 'return-to-live',
          onClick: (cx) => handlers.onReturnToLive(cx),
        }),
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
            emptyState(t, {
              variant: 'inline',
              tone: 'dim',
              size: 'sm',
              title: modePresentation.footerEmptyText,
            }),
          ],
    );
}

function renderTimelinePip(
  props: ShellProps,
  ev: TimelineEvent,
  focusedId: string | null,
): NativeElement {
  const { t, index, replayEventId, modePresentation, handlers } = props;
  const selected = replayEventId === ev.id;
  const eventTitle = formatEventTitle(ev);
  const status = ev.bodyId === null ? null : (index.bodyById.get(ev.bodyId)?.status ?? null);
  const { icon, ink, label } = eventBadgePresentation(ev, status, modePresentation);
  const id = `tl-pip-${ev.id}`;

  return button(t, {
    id,
    tone: 'ghost-clear',
    size: 'pip',
    layout: 'intrinsic',
    align: 'start',
    selected,
    focused: focusedId === id,
    tooltip:
      ev.atMs !== null
        ? `${modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${eventTitle}`
        : `${modePresentation.footerTimePrefix}: not reported · ${eventTitle}`,
    leadingZone:
      icon === null
        ? dot(t, { tone: 'muted', hollow: true })
        : svg(icon)
            .size(ICON_SIZE.xs)
            .flex_none()
            .text_color(toneColor(t, ink))
            .accessibility_label(label),
    trailingZone: div().max_w(EVENT_PIP_MAX_W).truncate().child(eventTitle),
    onClick: (cx) => handlers.onSelectReplayEvent(ev.id, cx),
  });
}

function renderFooterControls(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, tab, settingsSection, reducedMotion, nowMs, handlers } = props;
  const infoOpen = tab === 'settings' && settingsSection === 'about';

  const aboutBtn = applyKeyboardFocusMark(
    onPressClick(
      h_flex()
        .id(ABOUT_TRIGGER_ID)
        .w(CONTROL.iconButtonSize)
        .h(CONTROL.iconButtonSize)
        .flex_none()
        .items_center()
        .justify_center()
        .text_color(infoOpen ? t.cyan : t.textDim)
        .cursor_pointer()
        .tooltip(ABOUT_TITLE)
        .hover((s) => s.bg(t.hoverBg).text_color(infoOpen ? t.cyan : t.text))
        .active((s) => s.bg(t.pressBg)),
      ABOUT_TRIGGER_ID,
      (_e, cx) => handlers.onOpenAbout(cx),
    ).child(svg(ICONS.info).size(ICON_SIZE.sm).flex_none()),
    t,
    focusedId === ABOUT_TRIGGER_ID,
    'button',
  );

  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .flex_none()
    .child(
      toggleChip(t, {
        id: 'toggle-reduced-motion',
        label: reducedMotion ? 'Static' : 'Motion',
        active: reducedMotion,
        size: 'sm-plain',
        tone: 'cyan-dim',
        width: MOTION_TOGGLE_W,
        focused: focusedId === 'toggle-reduced-motion',
        tooltip: 'Toggle static alternative to motion (M)',
        onClick: (cx) => handlers.onToggleReducedMotion(cx),
      }),
    )
    .child(
      div()
        .pl(SPACE.s4)
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .child(formatClock(nowMs)),
    )
    .child(aboutBtn);
}
