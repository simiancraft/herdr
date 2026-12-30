/**
 * Render budget ledger for virtualized Agents and Events list tabs.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only by architect decision).
 */

import {
  type BudgetRow,
  evPres,
  LIST_HANDLERS,
  LIST_NOW_MS,
  LIST_VIEWPORT,
  registerBudgetSuite,
  renderAgentsTab,
  renderEventsTab,
  scaledLists,
  t,
} from './harness.ts';

const LIST_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Agents tab wide (1280px, 48 rows)',
    scene: '48 synthetic bodies (30 blocked, 18 working, 3 pinned), virtualized 760px + 2 overscan',
    measuredElements: 345,
    ceilingElements: 374,
    measuredHostCalls: 2011,
    ceilingHostCalls: 2197,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 1280,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Agents tab compact (760px, 48 rows)',
    scene: '48 synthetic bodies at compact 760px width, virtualized 760px + 2 overscan',
    measuredElements: 126,
    ceilingElements: 134,
    measuredHostCalls: 867,
    ceilingHostCalls: 939,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderAgentsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 760,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Events tab wide (1280px, 50 rows)',
    scene: '50 synthetic events at 1280px width, virtualized 760px + 2 overscan',
    measuredElements: 107,
    ceilingElements: 132,
    measuredHostCalls: 838,
    ceilingHostCalls: 965,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation: evPres,
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 1280,
        canvasHeight: 874,
      }),
  },
  {
    name: 'Events tab compact (650px, 50 rows)',
    scene: '50 synthetic events at compact 650px width, virtualized 760px + 2 overscan',
    measuredElements: 120,
    ceilingElements: 147,
    measuredHostCalls: 929,
    ceilingHostCalls: 1065,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderEventsTab({
        t,
        index: scaledLists.index,
        selection: { kind: 'none' },
        filterKind: 'all',
        presentation: evPres,
        nowMs: LIST_NOW_MS,
        handlers: LIST_HANDLERS,
        canvasWidth: 650,
        canvasHeight: 874,
      }),
  },
];

registerBudgetSuite('render budgets: virtualized lists', LIST_BUDGETS);
