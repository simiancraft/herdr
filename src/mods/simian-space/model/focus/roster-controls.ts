const layouts = { combined: 'Combined', list: 'List', tiles: 'Tiles' } as const;
const orders = {
  priority: 'Priority',
  status: 'Status',
  type: 'Type',
  provider: 'Provider',
  model: 'Model',
  turns: 'Turns',
  waiting: 'Waiting',
} as const;
export type AgentLayout = keyof typeof layouts;
export type AgentOrder = keyof typeof orders;
export type AgentControl = AgentLayout | AgentOrder | '30m' | '24h' | '14d' | 'next' | 'reverse';

export const orderKeys = Object.keys(orders) as AgentOrder[];
const layoutKeys = Object.keys(layouts) as AgentLayout[];
export const compactSortWidth = 594;

export function rosterToolbar(width: number, order: AgentOrder) {
  const controls: AgentControl[] = [...layoutKeys];
  if (width < compactSortWidth) controls.push('next', 'reverse');
  else controls.push(...orderKeys);
  controls.push('30m', '24h', '14d');
  return controls.map((control) => {
    if (control === '30m' || control === '24h' || control === '14d')
      return {
        control,
        id: `flow-range-${control}`,
        label: control === '30m' ? '30 min' : control === '24h' ? '24 h' : '14 days',
        mode: false,
        disabled: false,
        hint: 'Flow interval',
      };
    if (control === 'combined' || control === 'list' || control === 'tiles')
      return {
        control,
        id: `agents-view-${control}`,
        hint:
          control === 'combined' ? 'Carousel and list' : `Show ${layouts[control].toLowerCase()}`,
        label: layouts[control],
        mode: true,
        disabled: false,
      };
    const hint =
      control === 'next'
        ? 'Cycle through sort fields'
        : control === 'reverse'
          ? 'Reverse sort direction'
          : control === 'priority'
            ? 'Pinned first, then urgency'
            : `Sort by ${control === 'type' ? 'agent software' : control}. Activate again to reverse.`;
    return {
      control,
      id: `agents-sort-${control}`,
      mode: false,
      hint,
      disabled: control === 'reverse' && order === 'priority',
      label:
        control === 'next'
          ? `Sort: ${orders[order]}`
          : control === 'reverse'
            ? ''
            : orders[control],
    };
  });
}

export function agentGrid(width: number, height: number) {
  const available = width - (width < 306 ? 16 : 48);
  const columns = Math.max(1, Math.min(5, Math.floor((available + 8) / 266)));
  const rows = Math.max(1, Math.min(3, Math.floor((height - 176) / (width < 306 ? 248 : 204))));
  return { columns, count: columns * rows };
}
