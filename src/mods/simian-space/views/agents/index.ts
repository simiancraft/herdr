import { h_flex, type VirtualListScrollHandle, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { image } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { placesOf } from '../../model/agent-places.ts';
import { type AgentRowLayout, STACKED_CARD_BELOW_W } from '../../model/agent-row-space.ts';
import { ICONS, planetArtPath } from '../../model/assets.ts';
import { compactSortWidth } from '../../model/focus/roster-controls.ts';
import { hasReportedContext } from '../../model/format/agent.ts';
import {
  AGENT_USAGE_OFF_TOOLTIP,
  AGENTS_USAGE_OFF_BANNER,
  usageSummary,
} from '../../model/format/usage.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { emptyState } from '../../ui/empty.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { panel } from '../../ui/panel.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { separator } from '../../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../ui/tokens.ts';
import { agentsMargin, agentsTabLayout } from './layout.ts';
import type { PortraitSource } from './parts/portrait.ts';
import { rosterControls } from './parts/roster-controls.ts';
import {
  AGENTS_COMPACT_BREAKPOINT_W,
  renderAgentsColumnHeader,
  renderAgentsRosterList,
  renderAgentsSummary,
} from './parts/roster-list.ts';
import { renderUsageLine } from './parts/usage-line.ts';
import { AgentRosterView } from './roster-view.ts';

interface AgentsTabHandlers {
  readonly onClickAgentRow: (bodyId: string, cx: Context) => void;
  readonly onOpenUsageSettings?: (cx: Context) => void;
}

interface AgentsTabProps {
  onDemo?: ((cx: Context) => void) | undefined;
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
  const showContextCol = index.usage === 'on';
  const failures = index.attention.failed.length;
  const headerZone = sectionEyebrow(
    t,
    'Agents',
    canvasWidth < 400
      ? failures
        ? renderNarrowCounts(t, index.attention.questions, failures)
        : `${sorted.length} total`
      : renderAgentsSummary(t, sorted, hasReportedContext(sorted), compact, failures),
  );
  const width = canvasWidth - 2 * agentsMargin(canvasWidth);
  const usageOffBanner =
    index.usage === 'off'
      ? renderAgentsUsageOffBanner(t, width, handlers.onOpenUsageSettings)
      : null;

  const places = placesOf(index);
  if (places.length === 0) {
    return agentsTabLayout({
      headerZone:
        usageOffBanner !== null
          ? v_flex().w_full().flex_none().gap(SPACE.s6).child(headerZone).child(usageOffBanner)
          : headerZone,
      bodyZone: renderEmptyRosterCard(t, props.onDemo),
    });
  }

  const view = props.agentsView ?? new AgentRosterView();
  if (canvasWidth >= (showContextCol ? 760 : compactSortWidth)) view.sortCursor = null;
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
        showContextCol,
        view.firstStatus ?? sorted[0]?.status,
        props.reducedMotion,
      ),
    );
  if (usageOffBanner !== null) {
    header.child(usageOffBanner);
  } else {
    header.child(
      renderUsageLine(t, {
        totals: usageSummary(sorted),
        agents: sorted.length,
        width,
        focusedMemberId: props.focusedMemberId ?? null,
        onOpen: (body, cx) => handlers.onClickAgentRow(body.id, cx),
        onFull: (cx) => {
          view.activate('full', props.scrollHandle ?? null);
          cx.notify();
        },
      }),
    );
  }
  if (view.layout === 'tiles' && props.stripZone)
    return agentsTabLayout({
      headerZone: header,
      margin: agentsMargin(canvasWidth),
      bar: true,
      bodyZone: props.stripZone,
    });
  return agentsTabLayout({
    headerZone: header,
    margin: agentsMargin(canvasWidth),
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
        places,
        worlds: props.worlds,
        reducedMotion: props.reducedMotion ?? false,
        selection,
        focusedBodyId: props.focusedBodyId ?? null,
        scrollHandle: props.scrollHandle ?? null,
        nowMs,
        layout,
        showContextCol,
        stacked: canvasWidth < STACKED_CARD_BELOW_W,
        onClickAgentRow: (id, cx) => {
          view.followSelection();
          handlers.onClickAgentRow(id, cx);
        },
      }),
      !!props.flow && showFlow,
    ),
  });
}

function renderEmptyRosterCard(t: UiTokens, onDemo: AgentsTabProps['onDemo']): NativeElement {
  return v_flex()
    .w_full()
    .items_center()
    .pt(SPACE.s20)
    .child(
      v_flex()
        .w_full()
        .max_w(320)
        .items_center()
        .gap(SPACE.s8)
        .child(image(planetArtPath('agent')).size(72))
        .child(
          emptyState(t, {
            variant: 'panel',
            size: 'md',
            title: 'No live agents detected.',
            description: 'Running agents appear here when connected.',
            actionZone: onDemo
              ? button(t, {
                  id: 'agents-demo',
                  icon: ICONS.replay,
                  label: 'Demo',
                  tooltip: 'View Demo',
                  tone: 'accent',
                  onClick: onDemo,
                })
              : undefined,
          }),
        ),
    );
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

function renderAgentsUsageOffBanner(
  t: UiTokens,
  width: number,
  onOpenUsageSettings: ((cx: Context) => void) | undefined,
): NativeElement {
  const line = AGENTS_USAGE_OFF_BANNER.join(' · ');
  const oneLine = width >= textWidth(line, TEXT_SIZE.compact) + 2 * (SPACE.s10 + RULE.hairline);
  const banner = (oneLine ? h_flex().items_center() : v_flex())
    .id('agents-usage-off-link')
    .w_full()
    .px(SPACE.s10)
    .py(SPACE.s5)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .text_size(TEXT_SIZE.compact)
    .text_color(t.cyan)
    .cursor_pointer()
    .tooltip(AGENT_USAGE_OFF_TOOLTIP)
    .hover((s) => s.bg(t.hoverBg).border_color(t.cyanMuted))
    .children(oneLine ? [line] : AGENTS_USAGE_OFF_BANNER);
  return onPressClick(banner, 'agents-usage-off-link', (_e, cx) => onOpenUsageSettings?.(cx));
}

/** The two counts a narrow screen keeps, each with its icon in place of its words. */
function renderNarrowCounts(t: UiTokens, questions: number, failures: number): NativeElement {
  return h_flex()
    .flex_none()
    .gap(SPACE.s8)
    .text_size(TEXT_SIZE.caption)
    .child(
      iconWord({
        icon: ICONS.attention,
        word: String(questions),
        color: t.textDim,
        spoken: 'Needs you',
      }),
    )
    .child(
      iconWord({ icon: ICONS.failed, word: String(failures), color: t.textDim, spoken: 'Failed' }),
    );
}
