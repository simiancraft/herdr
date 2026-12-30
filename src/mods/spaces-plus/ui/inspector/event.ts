import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo, formatClock } from '../../model/format.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { EVENT_KIND_META } from '../meta.ts';
import { actionButton } from '../parts/button.ts';
import { hairlineH, kvRow } from '../parts/chrome.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';

export function renderEventInspector(props: InspectorProps, ev: TimelineEvent): NativeElement {
  const { t, nowMs, handlers, eventsPresentation } = props;
  const evAgo = formatAgeAgo(ev.atMs, nowMs);
  const obsText = evAgo !== null ? `${formatClock(ev.atMs)} (${evAgo})` : formatClock(ev.atMs);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Type', EVENT_KIND_META[ev.kind].label))
      .child(kvRow(t, eventsPresentation.inspectorTimeLabel, obsText)),
    hairlineH(t),
    div().text_size(14).text_color(t.text).child(ev.detail),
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

  return inspectorFrame(
    props,
    ev.title,
    `${eventsPresentation.inspectorSubtitleKind} · ${formatClock(ev.atMs)}`,
    body,
    footer,
  );
}
