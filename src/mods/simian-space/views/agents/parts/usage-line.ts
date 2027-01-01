import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { bodyWords } from '../../../model/format/agent.ts';
import type { usageSummary } from '../../../model/format/usage.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../../ui/tokens.ts';

// The longest texts the line can hold. The widths come from these and never from the numbers of
// the moment, so new numbers cannot add or remove a row and move the agents below.
const LONGEST_TOTALS = 'Read at least 999.9M · Written at least 999.9M / min';
const LONGEST_SHARE = 'Of which helpers >99% of read · >99% of written';
const LONGEST_BUTTONS = 'Most tokens · twelve chars 999 nearly full';
const BUTTONS_PADDING = 36;

const totalsWidth = textWidth(LONGEST_TOTALS, TEXT_SIZE.body);
const shareWidth = totalsWidth + SPACE.s6 + textWidth(LONGEST_SHARE, TEXT_SIZE.body);
const rowWidth =
  shareWidth + SPACE.s6 + textWidth(LONGEST_BUTTONS, TEXT_SIZE.tag) + BUTTONS_PADDING;

interface UsageLineProps {
  readonly totals: ReturnType<typeof usageSummary>;
  readonly agents: number;
  /** The width inside the margins of the tab. */
  readonly width: number;
  readonly focusedMemberId: string | null;
  readonly onOpen: (body: Body, cx: Context) => void;
  readonly onFull: (cx: Context) => void;
}

/** What all agents use together. The number of its rows depends on the width alone. */
export function renderUsageLine(t: UiTokens, props: UsageLineProps): NativeElement {
  const { totals, width } = props;
  const share = width >= shareWidth ? totals.helpers : null;
  const hidden = share === null && totals.helpers !== null ? `${totals.helpers}\n` : '';
  const numbers = h_flex()
    .items_center()
    .min_w(SPACE.s0)
    .gap(SPACE.s6)
    .child(
      width >= totalsWidth
        ? text(totalsText(totals).join(' · '))
        : v_flex().min_w(SPACE.s0).children(totalsText(totals).map(text)),
    );
  if (share !== null) numbers.child(text(share).text_color(t.textMuted));
  return (width >= rowWidth ? h_flex().items_center() : v_flex())
    .id('agents-usage-line')
    .w_full()
    .gap(SPACE.s6)
    .text_color(t.text)
    .text_size(TEXT_SIZE.body)
    .tooltip(
      `${hidden}Tokens per minute over five minutes, including helpers.\n${totals.reported} of ${props.agents} agents reported. Read includes cached input.`,
    )
    .child(numbers)
    .child(buttons(t, props));
}

function totalsText(totals: UsageLineProps['totals']): string[] {
  return totals.reported
    ? [`Read ${totals.read}`, `Written ${totals.written} / min`]
    : ['Tokens/min', 'Not reported'];
}

function text(value: string): NativeElement {
  return div().min_w(SPACE.s0).truncate().child(value);
}

function buttons(t: UiTokens, props: UsageLineProps): NativeElement {
  const { totals, focusedMemberId } = props;
  const row = h_flex().items_center().min_w(SPACE.s0).gap(SPACE.s6);
  const top = totals.highest;
  if (top) {
    const label = `Most tokens · ${bodyWords(top)}`;
    row.child(
      button(t, {
        id: 'agents-most-tokens',
        focused: focusedMemberId === 'agents-most-tokens',
        size: 'xs',
        layout: 'intrinsic',
        leadingZone: text(label),
        tooltip: label,
        onClick: (cx) => props.onOpen(top, cx),
      }).min_w(SPACE.s0),
    );
  }
  return row.child(
    button(t, {
      id: 'agents-full',
      focused: focusedMemberId === 'agents-full',
      size: 'xs',
      label: `${totals.full} nearly full`,
      tooltip: 'At least 90% context used. Show highest first.',
      onClick: props.onFull,
    }),
  );
}
