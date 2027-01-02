import { herdrMock } from './kit-standin.ts';

export const NOW = 1_760_000_000_000;

/** One computer with one space and one agent that works, as Herdr reports them. */
export function seedLiveLead(terminalState: 'live' | 'finished' = 'live'): void {
  herdrMock.props = () => ({ overlay: 'ov-test' });
  herdrMock.machines = () => [{ name: null, layout: 'ready' }];
  herdrMock.spaces = () => [
    {
      id: 'sp-1',
      name: 'Alpha',
      named: true,
      folder: '/work/alpha',
      machine: null,
      branch: 'main',
      active: true,
    },
  ];
  herdrMock.panes = () => [
    {
      pane: 'p1',
      terminal: 't1',
      tab: 'tab-1',
      title: 'Lead',
      name: 'Lead',
      cwd: '/work/alpha',
      branch: 'main',
      focused: true,
    },
  ];
  herdrMock.terminals = () => [
    {
      address: 't1',
      state: terminalState,
      status: 'working',
      name: 'Lead',
      title: 'Lead',
      cwd: '/work/alpha',
      labels: { 'herdr.space': 'sp-1' },
      status_ms: NOW - 5_000,
    },
  ];
  herdrMock.agents = () => [
    {
      address: 't1',
      pane: 'p1',
      space: 'sp-1',
      space_name: 'Alpha',
      tab: 'tab-1',
      status: 'working',
      since: NOW - 5_000,
      app: 'claude',
      program: { name: 'claude' },
      title: 'Lead',
      pane_name: 'Lead',
      pinned: false,
      focused: true,
    },
  ];
}
