export type AgentRowLayout = 'card' | 'row';

/** Below this width, a card of the roster puts its state and its task below the name. */
export const STACKED_CARD_BELOW_W = 400;

const ROW_H = 66;
const CARD_H = 128;
// The name, the place, the state, the task, and the two lines with bars for context and tokens.
const STACKED_CARD_WITH_USAGE_H = 156;

/** One height for all rows of a list, as the list draws only the rows in sight. */
export function agentRowHeight(layout: AgentRowLayout, stacked: boolean, usage: boolean): number {
  if (layout === 'row') return ROW_H;
  return stacked && usage ? STACKED_CARD_WITH_USAGE_H : CARD_H;
}
