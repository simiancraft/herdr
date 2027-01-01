import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatAgeAgo, formatClock } from '../../../model/format/time.ts';
import type { ExchangeItem } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import type { InspectorProps } from '../types.ts';

/** Renders the inspector panel for an observed inter-agent shuttle exchange. */
export function renderExchangeInspector(props: InspectorProps, ex: ExchangeItem): NativeElement {
  const { t, nowMs, handlers } = props;
  const obsAgo = formatAgeAgo(ex.atMs, nowMs);
  const obsText = obsAgo !== null ? `${formatClock(ex.atMs)} (${obsAgo})` : formatClock(ex.atMs);

  const body: NativeElement[] = [
    v_flex()
      .gap(SPACE.s6)
      .child(labelValue(t, { label: 'From', value: ex.fromLabel }))
      .child(labelValue(t, { label: 'To', value: ex.toLabel }))
      .child(labelValue(t, { label: 'Observed', value: obsText })),
    separator(t),
    v_flex()
      .gap(SPACE.s6)
      .child(sectionEyebrow(t, 'Summary'))
      .child(
        div()
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.subhead)
          .text_color(t.text)
          .child(ex.summary),
      ),
    separator(t),
    v_flex()
      .gap(SPACE.s6)
      .child(sectionEyebrow(t, 'Payload'))
      .child(
        div()
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.lead)
          .text_color(ex.body ? t.textMuted : t.textDim)
          .child(ex.body ?? 'Text is not read'),
      ),
  ];

  const fromAvailable = props.index.bodyById.has(ex.fromId);
  const toAvailable = props.index.bodyById.has(ex.toId);

  const footer = h_flex()
    .w_full()
    .gap(SPACE.s6)
    .child(
      button(t, {
        variant: 'action',
        id: 'ex-goto-from',
        icon: ICONS.planet,
        label: 'Sender',
        tooltip: 'Inspect sender',
        disabled: !fromAvailable,
        onClick: (cx) => handlers.onSelectPlanet(ex.fromId, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: 'ex-goto-to',
        icon: ICONS.planet,
        label: 'Recipient',
        tooltip: 'Inspect recipient',
        disabled: !toAvailable,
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
