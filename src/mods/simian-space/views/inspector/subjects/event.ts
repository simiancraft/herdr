import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatEventDisplay, formatEventRequest } from '../../../model/format/event.ts';
import { formatEventInspectorTime } from '../../../model/format/time.ts';
import { eventBadgePresentation } from '../../../model/mode.ts';
import type { TimelineEvent } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { separator } from '../../../ui/separator.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import type { InspectorProps } from '../types.ts';

export function renderEventInspector(props: InspectorProps, ev: TimelineEvent): NativeElement {
  const { t, index, nowMs, handlers, eventsPresentation } = props;
  const timeInfo = formatEventInspectorTime(
    ev.atMs,
    nowMs,
    eventsPresentation.inspectorSubtitleKind,
  );
  const linkedBody = ev.bodyId !== null ? (index.bodyById.get(ev.bodyId) ?? null) : null;
  const attentionItem =
    ev.bodyId !== null ? (index.attentionByBodyId.get(ev.bodyId) ?? null) : null;
  const placedSystem = ev.systemId !== null ? (index.systemById.get(ev.systemId) ?? null) : null;
  const bodyStatus = linkedBody?.status ?? null;
  const badge = eventBadgePresentation(ev, bodyStatus, eventsPresentation);
  const eventText = formatEventDisplay(ev, linkedBody, placedSystem);
  const request = formatEventRequest(ev, linkedBody, attentionItem);

  const detailNodes: NativeElement[] =
    request.text !== null
      ? [
          div()
            .id('ev-inspector-request')
            .whitespace_normal()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.subhead)
            .text_color(request.isReportedText ? t.text : t.textMuted)
            .child(request.text),
          ...(eventText.detail.length > 0
            ? [
                div()
                  .whitespace_normal()
                  .text_size(TEXT_SIZE.body)
                  .text_color(t.textMuted)
                  .child(eventText.detail),
              ]
            : []),
        ]
      : [
          div()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.subhead)
            .text_color(t.text)
            .child(eventText.detail),
        ];

  const body: NativeElement[] = [
    v_flex()
      .gap(SPACE.s6)
      .child(
        labelValue(t, {
          label: eventsPresentation.inspectorKindLabel,
          value: badge.label,
          muted: badge.tone === 'unknown',
        }),
      )
      .child(
        labelValue(t, {
          label: eventsPresentation.inspectorTimeLabel,
          value: timeInfo.value,
          muted: timeInfo.muted,
        }),
      ),
    separator(t),
    ...detailNodes,
  ];

  const footer =
    ev.bodyId !== null
      ? button(t, {
          variant: 'action',
          id: 'ev-goto-agent',
          icon: ICONS.info,
          label: 'Inspect',
          tooltip: 'Inspect agent',
          onClick: (cx) => {
            if (ev.bodyId) handlers.onSelectPlanet(ev.bodyId, cx);
          },
        })
      : undefined;

  return inspectorFrame(props, eventText.title, timeInfo.subtitle, body, footer);
}
