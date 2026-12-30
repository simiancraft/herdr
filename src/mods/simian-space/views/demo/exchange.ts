import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo, formatClock } from '../../model/format/time.ts';
import type { ExchangeItem } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { separator } from '../../ui/separator.ts';
import { SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { InspectorProps } from '../inspector/layout.ts';
import { inspectorFrame } from '../inspector/layout.ts';

/** Renders the inspector panel for an observed inter-agent shuttle exchange. */
export function renderExchangeInspector(props: InspectorProps, ex: ExchangeItem): NativeElement {
  const { t, nowMs, handlers } = props;
  const obsAgo = formatAgeAgo(ex.atMs, nowMs);
  const obsText = obsAgo !== null ? `${formatClock(ex.atMs)} (${obsAgo})` : formatClock(ex.atMs);

  const body: NativeElement[] = [
    v_flex()
      .gap(SPACE.s6)
      .child(kvRow(t, 'From', ex.fromLabel))
      .child(kvRow(t, 'To', ex.toLabel))
      .child(kvRow(t, 'Observed', obsText)),
    separator(t),
    v_flex()
      .gap(SPACE.s6)
      .child(sectionEyebrow(t, 'Summary'))
      .child(div().text_size(TEXT_SIZE.subhead).text_color(t.text).child(ex.summary)),
    separator(t),
    v_flex()
      .gap(SPACE.s6)
      .child(sectionEyebrow(t, 'Payload'))
      .child(
        div()
          .text_size(TEXT_SIZE.lead)
          .text_color(ex.body ? t.textMuted : t.textDim)
          .child(ex.body ?? 'Message body not retained under current recording policy.'),
      ),
  ];

  const footer = h_flex()
    .w_full()
    .gap(SPACE.s6)
    .child(
      actionButton(t, {
        id: 'ex-goto-from',
        label: 'Sender',
        onClick: (cx) => handlers.onSelectPlanet(ex.fromId, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'ex-goto-to',
        label: 'Recipient',
        onClick: (cx) => handlers.onSelectPlanet(ex.toId, cx),
      }),
    );

  return inspectorFrame(
    props,
    'Observed Shuttle',
    `${ex.fromLabel} -> ${ex.toLabel}`,
    body,
    footer,
  );
}
