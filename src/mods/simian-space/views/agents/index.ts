import { type VirtualListScrollHandle, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { hasReportedContext } from '../../model/format/agent.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../model/types.ts';
import { emptyState } from '../../ui/empty.ts';
import { panel } from '../../ui/panel.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { separator } from '../../ui/separator.ts';
import { SPACE, type UiTokens } from '../../ui/tokens.ts';
import { agentsTabLayout } from './layout.ts';
import type { AgentRowLayout } from './parts/agent-row.ts';
import type { PortraitSource } from './parts/portrait.ts';
import { rosterControls } from './parts/roster-controls.ts';
import {
  AGENTS_COMPACT_BREAKPOINT_W,
  renderAgentsColumnHeader,
  renderAgentsRosterList,
  renderAgentsSummary,
} from './parts/roster-list.ts';
import { AgentRosterView } from './roster-view.ts';

interface AgentsTabHandlers {
  readonly onClickAgentRow: (bodyId: string, cx: Context) => void;
}

interface AgentsTabProps {
  flow?: ((body: Body, style: 'cell' | 'card') => NativeElement) | undefined;
  readonly agentsView?: AgentRosterView | undefined;
  readonly reducedMotion?: boolean;
  readonly worlds?: PortraitSource;
  readonly stripZone?: NativeElement | null;
  readonly t: UiTokens;
  readonly index: SnapshotIndex;
  readonly selection: SelectionTarget;
  readonly focusedMemberId?: string | null;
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
  const layout: AgentRowLayout =
    canvasWidth < (props.flow ? 1030 : AGENTS_COMPACT_BREAKPOINT_W) ? 'card' : 'row';
  const showFlow = canvasWidth >= 580;
  const compact = layout === 'card';
  const sorted = index.orderedBodies;
  const showContextCol = hasReportedContext(sorted);
  const headerZone = sectionEyebrow(
    t,
    'Agents',
    canvasWidth < 400
      ? `${sorted.length} total`
      : renderAgentsSummary(t, sorted, showContextCol, compact),
  );

  if (sorted.length === 0) {
    return agentsTabLayout({
      headerZone,
      bodyZone: renderEmptyRosterCard(t, compact, showContextCol),
    });
  }

  const view = props.agentsView ?? new AgentRosterView();
  const header = v_flex()
    .w_full()
    .flex_none()
    .gap(SPACE.s6)
    .child(headerZone)
    .child(
      rosterControls(
        t,
        view,
        canvasWidth,
        props.scrollHandle ?? null,
        props.focusedMemberId ?? null,
      ),
    );
  if (view.layout === 'tiles' && props.stripZone)
    return agentsTabLayout({
      headerZone: header,
      narrow: canvasWidth < 306,
      bodyZone: props.stripZone,
    });
  return agentsTabLayout({
    headerZone: header,
    narrow: canvasWidth < 306,
    stripZone: props.stripZone ?? null,
    bodyZone: renderPopulatedRosterCard(
      t,
      compact,
      showContextCol,
      renderAgentsRosterList({
        flow: showFlow ? props.flow : undefined,
        t,
        index,
        sorted,
        worlds: props.worlds,
        reducedMotion: props.reducedMotion ?? false,
        selection,
        focusedBodyId: props.focusedBodyId ?? null,
        scrollHandle: props.scrollHandle ?? null,
        nowMs,
        layout,
        showContextCol,
        stacked: canvasWidth < 400,
        onClickAgentRow: handlers.onClickAgentRow,
      }),
      !!props.flow && showFlow,
    ),
  });
}

function renderEmptyRosterCard(
  t: UiTokens,
  compact: boolean,
  showContextCol: boolean,
): NativeElement {
  const headerZones = !compact ? [renderAgentsColumnHeader(t, showContextCol), separator(t)] : [];
  return panel(t, {
    id: 'agents-table-card',
    surface: 'dense',
    tone: 'neutral',
    padding: 'none',
    gap: 'none',
    itemZones: [
      ...headerZones,
      emptyState(t, {
        variant: 'panel',
        tone: 'muted',
        size: 'md',
        title: 'No live agents detected.',
      }),
    ],
  });
}

function renderPopulatedRosterCard(
  t: UiTokens,
  compact: boolean,
  showContextCol: boolean,
  listZone: NativeElement,
  flow: boolean,
): NativeElement {
  const headerZones = !compact
    ? [renderAgentsColumnHeader(t, showContextCol, flow), separator(t)]
    : [];
  return panel(t, {
    id: 'agents-table-card',
    surface: 'dense',
    tone: 'neutral',
    fill: true,
    padding: 'none',
    gap: 'none',
    itemZones: [...headerZones, listZone],
  });
}
