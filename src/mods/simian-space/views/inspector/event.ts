import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatEventDisplay } from '../../model/format/event.ts';
import { formatEventInspectorTime } from '../../model/format/time.ts';
import { eventBadgePresentation } from '../../model/mode.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { separator } from '../../ui/separator.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';

export function renderEventInspector(props: InspectorProps, ev: TimelineEvent): NativeElement {
  const { t, index, nowMs, handlers, eventsPresentation } = props;
  const timeInfo = formatEventInspectorTime(
    ev.atMs,
    nowMs,
    eventsPresentation.inspectorSubtitleKind,
  );
  const linkedBody = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId) ?? null) : null;
  const placedSystem = ev.systemId !== null ? (index.systemById.get(ev.systemId) ?? null) : null;
  const bodyStatus = linkedBody?.status ?? null;
  const badge = eventBadgePresentation(ev, bodyStatus, eventsPresentation);
  const eventText = formatEventDisplay(ev, linkedBody, placedSystem);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, eventsPresentation.inspectorKindLabel, badge.label, badge.tone === 'unknown'))
      .child(kvRow(t, eventsPresentation.inspectorTimeLabel, timeInfo.value, timeInfo.muted)),
    separator(t),
    div().text_size(14).text_color(t.text).child(eventText.detail),
  ];

  const footer =
    ev.bodyId !== null
      ? actionButton(t, {
          id: 'ev-goto-agent',
          label: 'Inspect agent',
          onClick: (cx) => {
            if (ev.bodyId) handlers.onSelectPlanet(ev.bodyId, cx);
          },
        })
      : undefined;

  return inspectorFrame(props, eventText.title, timeInfo.subtitle, body, footer);
}
