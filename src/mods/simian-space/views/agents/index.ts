import { h_flex, type VirtualListScrollHandle, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { renderMenu } from '../../../../lib/simian-herdr-ui/components/menu/menu.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { planetArtPath } from '../../model/assets.ts';
import { compactSortWidth, orderKeys, orders } from '../../model/focus/roster-controls.ts';
import { bodyLabel, hasReportedContext } from '../../model/format/agent.ts';
import {
  AGENT_USAGE_OFF_TOOLTIP,
  AGENTS_USAGE_OFF_BANNER,
  usageSummary,
} from '../../model/format/usage.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { emptyState } from '../../ui/empty.ts';
import { panel } from '../../ui/panel.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { separator } from '../../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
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
        ? `! ${index.attention.questions} · × ${failures}`
        : `${sorted.length} total`
      : renderAgentsSummary(t, sorted, hasReportedContext(sorted), compact, failures),
  );
  const usageOffBanner =
    index.usage === 'off' ? renderAgentsUsageOffBanner(t, handlers.onOpenUsageSettings) : null;

  if (sorted.length === 0) {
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
      ),
    );
  if (usageOffBanner !== null) {
    header.child(usageOffBanner);
  } else {
    const totals = usageSummary(sorted);
    const top = totals.highest;
    const line = h_flex()
      .items_center()
      .flex_wrap()
      .gap(SPACE.s6)
      .text_color(t.text)
      .text_size(TEXT_SIZE.body)
      .tooltip(
        `Tokens per minute over five minutes, including helpers. ${totals.reported} of ${sorted.length} agents reported. Read includes cached input.`,
      )
      .child(
        div()
          .whitespace_normal()
          .child(
            totals.reported
              ? `Read ${totals.read} · Written ${totals.written} / min`
              : 'Tokens/min · Not reported',
          ),
      );
    if (top)
      line.child(
        button(t, {
          id: 'agents-most-tokens',
          focused: props.focusedMemberId === 'agents-most-tokens',
          size: 'xs',
          label: `Most tokens · ${bodyLabel(top)}`,
          onClick: (cx) => handlers.onClickAgentRow(top.id, cx),
        }),
      );
    line.child(
      button(t, {
        id: 'agents-full',
        focused: props.focusedMemberId === 'agents-full',
        size: 'xs',
        label: `${totals.full} nearly full`,
        tooltip: 'At least 90% context used. Show highest first.',
        onClick: (cx) => {
          view.activate('full', props.scrollHandle ?? null);
          cx.notify();
        },
      }),
    );
    header.child(line);
  }
  if (view.sortCursor) {
    const menu = renderMenu(
      { skin: SIMIAN_SPACE_SKIN, tokens: simianSpaceTokens(), reducedMotion: props.reducedMotion },
      {
        id: 'agents-order-menu',
        ariaLabel: 'Sort agents by',
        density: 'compact',
        items: orderKeys(showContextCol).map((key) => ({
          id: key,
          label: orders[key],
          glyph: view.order === key ? '●' : '○',
          focused: view.sortCursor === key,
          onAction: () => view.activate(key, props.scrollHandle ?? null),
        })),
      },
    );
    return agentsTabLayout({
      headerZone: header,
      narrow: canvasWidth < 306,
      bodyZone: scrollArea({ id: 'agents-order-scroll', fill: true, contentZone: menu }),
    });
  }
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
                  label: 'View Demo',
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
  onOpenUsageSettings: ((cx: Context) => void) | undefined,
): NativeElement {
  const banner = h_flex()
    .id('agents-usage-off-link')
    .w_full()
    .px(SPACE.s10)
    .py(SPACE.s5)
    .items_center()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .text_size(TEXT_SIZE.compact)
    .text_color(t.cyan)
    .cursor_pointer()
    .tooltip(AGENT_USAGE_OFF_TOOLTIP)
    .hover((s) => s.bg(t.hoverBg).border_color(t.cyanMuted))
    .child(AGENTS_USAGE_OFF_BANNER);
  return onPressClick(banner, 'agents-usage-off-link', (_e, cx) => onOpenUsageSettings?.(cx));
}
