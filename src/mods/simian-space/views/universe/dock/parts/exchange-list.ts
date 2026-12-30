import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo } from '../../../../model/format/time.ts';
import type { ExchangeItem, SelectionTarget } from '../../../../model/types.ts';
import type { UiTokens } from '../../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../../ui/tokens.ts';
import { renderDockColumn } from './dock-column.ts';

const MAX_DOCK_EXCHANGES = 3;

interface ExchangeColumnProps {
  t: UiTokens;
  exchanges: readonly ExchangeItem[];
  expanded: boolean;
  selection: SelectionTarget;
  nowMs: number;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onToggleExpand: (cx: Context) => void;
}

/** Recent observed exchanges column for the system dock. */
export function renderExchangeColumn(props: ExchangeColumnProps): NativeElement {
  const { t, exchanges, expanded, selection, nowMs, onSelectExchange, onToggleExpand } = props;
  const visible = expanded ? exchanges : exchanges.slice(0, MAX_DOCK_EXCHANGES);

  return renderDockColumn(t, {
    title: 'Recent Exchanges',
    totalCount: exchanges.length,
    visibleLimit: MAX_DOCK_EXCHANGES,
    expanded,
    emptyText: 'No observed exchanges yet',
    toggleId: 'dock-ex-toggle',
    items: visible.map((ex) =>
      renderExchangeCard(
        t,
        ex,
        selection.kind === 'exchange' && selection.exchangeId === ex.id,
        nowMs,
        onSelectExchange,
      ),
    ),
    onToggleExpand,
  });
}

function renderExchangeCard(
  t: UiTokens,
  ex: ExchangeItem,
  selected: boolean,
  nowMs: number,
  onSelectExchange: (exchangeId: string, cx: Context) => void,
): NativeElement {
  return v_flex()
    .id(`dock-ex-${ex.id}`)
    .p(SPACE.s8)
    .gap(SPACE.s3)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(selected ? t.cyan : t.hairline)
    .cursor_pointer()
    .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onSelectExchange(ex.id, cx);
    })
    .child(
      h_flex()
        .justify_between()
        .text_size(TEXT_SIZE.compact)
        .child(
          div()
            .font_semibold()
            .text_color(t.cyanMuted)
            .truncate()
            .child(`${ex.fromLabel} -> ${ex.toLabel}`),
        )
        .child(
          div()
            .text_color(t.textDim)
            .child(formatAgeAgo(ex.atMs, nowMs) ?? 'Unknown'),
        ),
    )
    .child(div().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(ex.summary));
}
