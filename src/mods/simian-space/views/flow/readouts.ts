import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type FlowSummary, formatFlowTurns, formatFlowWaiting } from '../../model/flow/summary.ts';
import { toggleChip } from '../../ui/toggle.ts';
import { FLOW_SLOT, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import { flowChart, flowTrend } from './charts.ts';

const ranges = { '30m': '30 min', '24h': '24 h', '14d': '14 days' } as const;
export function readout(
  t: UiTokens,
  data: FlowSummary,
  id: string,
  style: 'card' | 'cell' | 'detail',
  change: (range: FlowSummary['range']) => void,
  note = 'Recorded while Simian Space was open.',
): NativeElement {
  const detail = style === 'detail';
  const cell = style === 'cell';
  const col = v_flex().gap(SPACE.s3).min_w(0).flex_none();
  const turns = formatFlowTurns(data.finishedTurns);
  const wait = formatFlowWaiting(data.waitingSeconds);
  const missing = data.finishedTurns === null;
  const caption = div().text_size(TEXT_SIZE.caption).text_color(t.textMuted);
  if (detail) {
    const controls = h_flex()
      .items_center()
      .gap(SPACE.s4)
      .child(div().text_size(TEXT_SIZE.caption).text_color(t.cyan).child('FLOW'))
      .child(div().flex_1());
    for (const range of Object.keys(ranges) as FlowSummary['range'][])
      controls.child(
        toggleChip(t, {
          id: id + range,
          size: 'sm',
          label: ranges[range],
          active: data.range === range,
          onClick(cx) {
            change(range);
            cx.notify();
          },
        }),
      );
    col.child(controls);
  }
  if (!detail) col.h(FLOW_SLOT[style]);
  if (missing) {
    if (style === 'card') col.px(SPACE.s10).pb(SPACE.s4);
    if (cell) col.w(186);
    if (!detail)
      return col.child(
        caption
          .truncate()
          .tooltip(data.readFailure ?? note)
          .child(data.readFailure ? 'History unavailable' : 'No data'),
      );
    if (data.readFailure)
      return col.child(caption.tooltip(data.readFailure).child('History unavailable'));
    const text = note.startsWith('Recorded while') ? 'No observations' : note;
    return col.child(caption.whitespace_normal().child(text));
  }
  const row = h_flex()
    .items_center()
    .gap(SPACE.s6)
    .text_size(cell ? TEXT_SIZE.caption : TEXT_SIZE.body)
    .when(!detail, (el) =>
      el
        .h(FLOW_SLOT[cell ? 'cellRow' : 'cardRow'])
        .line_height(`${FLOW_SLOT[cell ? 'cellRow' : 'cardRow']}px`),
    )
    .child(
      div()
        .text_color(t.cyan)
        .child(detail ? turns.replace('turn', 'finished turn') : turns),
    )
    .child(div().text_color(t.textDim).child('·'))
    .child(
      div()
        .text_color(data.waitingSeconds ? t.attentionBeacon : t.textMuted)
        .truncate()
        .child(
          cell && wait.length + turns.length > 20
            ? wait.replace(' min', 'm').replace(' h ', 'h').replace(' waiting', ' wait')
            : wait,
        ),
    );
  if (!data.complete || data.readFailure)
    row.child(
      div()
        .text_color(t.textMuted)
        .child('*')
        .tooltip(
          data.readFailure
            ? `${data.readFailure} Only observed intervals are counted.`
            : 'Only observed intervals are counted',
        ),
    );
  if (detail) {
    return col
      .child(row)
      .child(flowChart(t, data, id, 302))
      .child(caption.whitespace_normal().child('Recorded while Simian Space was open.'));
  }
  if (cell) col.w(186);
  else col.px(SPACE.s10).pb(SPACE.s4);
  return col
    .child(row)
    .child(flowTrend(t, data, id, cell ? 180 : 210))
    .tooltip(
      `${turns} · ${wait} in ${ranges[data.range]}${data.readFailure ? ` · ${data.readFailure}` : data.complete ? '' : ' · Partial coverage'}`,
    );
}
