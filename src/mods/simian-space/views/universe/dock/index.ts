import type { NativeElement } from 'gpui-kit';
import type { Body, ExchangeItem, SelectionTarget, WorkstationItem } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';
import { demoDockLayout } from './layout.ts';
import { renderAssignmentColumn } from './parts/assignment-list.ts';
import { renderExchangeColumn } from './parts/exchange-list.ts';
import { renderWorkstationColumn } from './parts/workstation-list.ts';

interface SystemDemoDockProps {
  t: UiTokens;
  width: number;
  sysExchanges: readonly ExchangeItem[];
  assignedPeers: readonly Body[];
  sysWorkstations: readonly WorkstationItem[];
  expandedLists: ReadonlySet<string>;
  selection: SelectionTarget;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

/** Renders the system dock: exchanges, linked assignments, and workstations. */
export function renderSystemDemoDock(props: SystemDemoDockProps): NativeElement {
  const {
    t,
    width,
    sysExchanges,
    assignedPeers,
    sysWorkstations,
    expandedLists,
    selection,
    nowMs,
    handlers,
  } = props;

  return demoDockLayout({
    width,
    exchangesZone: renderExchangeColumn({
      t,
      exchanges: sysExchanges,
      expanded: expandedLists.has('dock-exchanges'),
      selection,
      nowMs,
      onSelectExchange: (exchangeId, cx) => handlers.onSelectExchange(exchangeId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-exchanges', cx),
    }),
    assignmentsZone: renderAssignmentColumn({
      t,
      assignedPeers,
      expanded: expandedLists.has('dock-assignments'),
      onJumpToIssue: (factoryId, cardKey, cx) => handlers.onJumpToIssue(factoryId, cardKey, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-assignments', cx),
    }),
    workstationsZone: renderWorkstationColumn({
      t,
      workstations: sysWorkstations,
      expanded: expandedLists.has('dock-workstations'),
      selection,
      onSelectWorkstation: (workstationId, cx) => handlers.onSelectWorkstation(workstationId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-workstations', cx),
    }),
  });
}
