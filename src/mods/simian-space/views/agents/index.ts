import type { VirtualListScrollHandle } from 'gpui-base';
import { v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { hasReportedContext } from '../../model/format/agent.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { SelectionTarget } from '../../model/types.ts';
import { emptyState } from '../../ui/empty.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { separator } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { RULE, SPACE } from '../../ui/tokens.ts';
import { agentsTabLayout } from './layout.ts';
import type { AgentRowLayout } from './parts/agent-row.ts';
import {
  AGENTS_COMPACT_BREAKPOINT_W,
  renderAgentsColumnHeader,
  renderAgentsRosterList,
  renderAgentsSummary,
} from './parts/roster-list.ts';

interface AgentsTabHandlers {
  readonly onClickAgentRow: (bodyId: string, cx: Context) => void;
}

interface AgentsTabProps {
  readonly t: UiTokens;
  readonly index: SnapshotIndex;
  readonly selection: SelectionTarget;
  readonly focusedBodyId?: string | null;
  readonly scrollHandle?: VirtualListScrollHandle | null;
  readonly nowMs: number;
  readonly handlers: AgentsTabHandlers;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
}

/**
 * Agents screen chassis: flat-branches on empty vs populated roster and composes
 * resolved header and body zones through `agentsTabLayout`.
 */
export function renderAgentsTab(props: AgentsTabProps): NativeElement {
  const { t, index, selection, nowMs, handlers, canvasWidth } = props;
  const layout: AgentRowLayout = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W ? 'card' : 'row';
  const compact = layout === 'card';
  const sorted = index.orderedBodies;
  const showContextCol = hasReportedContext(sorted);
  const headerZone = sectionEyebrow(
    t,
    'Agents',
    renderAgentsSummary(t, sorted, showContextCol, compact),
  );

  if (sorted.length === 0) {
    return agentsTabLayout({
      headerZone,
      bodyZone: renderEmptyRosterCard(t, compact, showContextCol),
    });
  }

  return agentsTabLayout({
    headerZone,
    bodyZone: renderPopulatedRosterCard(
      t,
      compact,
      showContextCol,
      renderAgentsRosterList({
        t,
        index,
        sorted,
        selection,
        focusedBodyId: props.focusedBodyId ?? null,
        scrollHandle: props.scrollHandle ?? null,
        nowMs,
        layout,
        showContextCol,
        onClickAgentRow: handlers.onClickAgentRow,
      }),
    ),
  });
}

function renderEmptyRosterCard(
  t: UiTokens,
  compact: boolean,
  showContextCol: boolean,
): NativeElement {
  return v_flex()
    .id('agents-table-card')
    .w_full()
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .when(!compact, (el) =>
      el.child(renderAgentsColumnHeader(t, showContextCol)).child(separator(t)),
    )
    .child(
      emptyState(t, {
        variant: 'panel',
        tone: 'muted',
        size: 'md',
        title: 'No live agents detected.',
      }),
    );
}

function renderPopulatedRosterCard(
  t: UiTokens,
  compact: boolean,
  showContextCol: boolean,
  listZone: NativeElement,
): NativeElement {
  return v_flex()
    .id('agents-table-card')
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .overflow_hidden()
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .when(!compact, (el) =>
      el.child(renderAgentsColumnHeader(t, showContextCol)).child(separator(t)),
    )
    .child(listZone);
}
