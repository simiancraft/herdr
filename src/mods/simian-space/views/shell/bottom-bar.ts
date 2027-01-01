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
import { FOOTER, footerBadgeLabel, footerEvents } from './footer-events.ts';
import { BOTTOM_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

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
  const { t, replayEventId } = props;
  const focusedId = props.focusedMemberId ?? null;
  const isInspectingEvent = replayEventId !== null;

  return h_flex()
    .w_full()
    .h(BOTTOM_BAR_H)
    .flex_none()
    .px(FOOTER.padX)
    .gap(FOOTER.gap)
    .items_center()
    .justify_between()
    .bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg)
    .border_t(RULE.hairline)
    .border_color(isInspectingEvent ? t.eventInspection : t.hairline)
    .child(renderObservationBadge(props, isInspectingEvent, focusedId))
    .child(renderTimelineStrip(props, focusedId))
    .child(renderFooterControls(props, focusedId));
}

function renderObservationBadge(
  props: ShellProps,
  isInspectingEvent: boolean,
  focusedId: string | null,
): NativeElement {
  const { t, modePresentation, handlers } = props;

  return h_flex()
    .items_center()
    .gap(FOOTER.badgeGap)
    .flex_none()
    .child(
      badge(t, {
        tone: isInspectingEvent ? 'indigo' : 'success',
        variant: isInspectingEvent ? 'solid' : 'subtle',
        size: 'bar',
        icon: isInspectingEvent ? ICONS.replay : ICONS.live,
        label: footerBadgeLabel(props),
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
  const { t, modePresentation } = props;
  const { events, nameMaxWidth } = footerEvents(props);

  return h_flex()
    .flex_1()
    .min_w(SPACE.s0)
    .items_center()
    .gap(FOOTER.eventGap)
    .overflow_hidden()
    .children(
      events.length > 0
        ? events.map((ev) => renderTimelinePip(props, ev, nameMaxWidth, focusedId))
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
  nameMaxWidth: number,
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
    ...(nameMaxWidth > 0
      ? { trailingZone: div().max_w(nameMaxWidth).truncate().child(eventTitle) }
      : {}),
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
    .gap(FOOTER.controlGap)
    .flex_none()
    .child(
      toggleChip(t, {
        id: 'toggle-reduced-motion',
        label: reducedMotion ? 'Static' : 'Motion',
        active: reducedMotion,
        size: 'sm-plain',
        tone: 'cyan-dim',
        width: FOOTER.motionWidth,
        focused: focusedId === 'toggle-reduced-motion',
        tooltip: 'Toggle static alternative to motion (M)',
        onClick: (cx) => handlers.onToggleReducedMotion(cx),
      }),
    )
    .child(
      div()
        .pl(FOOTER.clockPadLeft)
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .child(formatClock(nowMs)),
    )
    .child(aboutBtn);
}
