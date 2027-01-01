import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatCardNumber } from '../../../model/format/card.ts';
import { formatAgeAgo, formatClock } from '../../../model/format/time.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import { formatAgentReceivedTalks24h } from '../../../model/traffic.ts';
import type {
  AgentReceivedTalkSummary,
  Body,
  ExchangeItem,
  WorkstationItem,
} from '../../../model/types.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { tailLine } from '../../../ui/text.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';
import { MAX_INSPECTOR_ROWS } from '../types.ts';
import { openWord } from './open-word.ts';

const MAX_RECENT_EXCHANGES = 2;

export interface BodyRelatedContext {
  parent: Body | null;
  moons: readonly Body[];
  workstation: WorkstationItem | null;
  recentExchanges: readonly ExchangeItem[];
  receivedTalks24h?: AgentReceivedTalkSummary;
}

/** Renders the Related Work section for a body inspector (parent, moons, processes, links, exchanges). */
export function renderBodyRelatedSection(
  props: InspectorProps,
  planet: Body,
  related: BodyRelatedContext,
): NativeElement {
  const { t } = props;
  const { parent, moons, workstation, recentExchanges, receivedTalks24h } = related;

  const stack = v_flex()
    .gap(SPACE.s8)
    .child(sectionEyebrow(t, 'Related Work'))
    .when(parent !== null, (el) =>
      parent !== null ? el.child(renderParentLink(props, parent)) : el,
    )
    .when(moons.length > 0, (el) => el.child(renderDirectMoonsSection(props, moons)))
    .when(planet.processes.length > 0, (el) => el.child(renderProcessesSection(props, planet)))
    .when(planet.cardNumber !== null && planet.factoryId !== null, (el) =>
      el.child(renderIssueLink(props, planet)),
    )
    .when(workstation !== null, (el) =>
      workstation !== null ? el.child(renderWorkstationLink(props, workstation)) : el,
    );
  if (receivedTalks24h !== undefined && receivedTalks24h.totalMessages > 0) {
    stack.child(renderReceivedTalks24hRow(props, receivedTalks24h));
  }
  return stack.children(
    recentExchanges.slice(0, MAX_RECENT_EXCHANGES).map((ex) => renderRecentExchangeCard(props, ex)),
  );
}

function renderParentLink(props: InspectorProps, parent: Body): NativeElement {
  const { t, handlers } = props;
  return listItem(t, {
    id: 'insp-parent-link',
    kind: 'compact',
    fullWidth: false,
    gap: null,
    onClick: (cx) => handlers.onSelectPlanet(parent.id, cx),
    titleZone: div()
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.text)
      .truncate()
      .child(`Parent · ${parent.label}`),
    metaZone: div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Inspect'),
  });
}

function renderDirectMoonsSection(props: InspectorProps, moons: readonly Body[]): NativeElement {
  const { t, index, handlers } = props;
  const showAllMoons = props.expandedLists.has('insp-moons');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const moonsSample = showAllMoons
    ? { shown: moons, remainder: 0 }
    : sampleBodiesWithCap(moons, MAX_INSPECTOR_ROWS, selectedBodyId, index);

  return v_flex()
    .gap(SPACE.s5)
    .pt(SPACE.s2)
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.textMuted)
        .child(`Direct moons (${moons.length})`),
    )
    .children(
      moonsSample.shown.map((moon) =>
        listItem(t, {
          id: `insp-moon-${moon.id}`,
          kind: 'compact',
          fullWidth: false,
          gap: null,
          tone: 'warning',
          accentBar: hasWaitingInSubtree(moon, index),
          onClick: (cx) => handlers.onSelectPlanet(moon.id, cx),
          titleZone: div()
            .text_size(TEXT_SIZE.bodyLg)
            .font_medium()
            .text_color(t.text)
            .child(iconWord({ ...ROLE_ICON[moon.role], word: moon.label, color: t.text })),
          metaZone: statusBadge(t, moon.status, {
            compact: true,
            lastKnown: isHostUnavailable(moon, index),
          }),
        }),
      ),
    )
    .when(moonsSample.remainder > 0 || (showAllMoons && moons.length > MAX_INSPECTOR_ROWS), (el) =>
      el.child(
        disclosureToggle(t, {
          id: 'insp-moons-toggle',
          variant: 'action',
          tone: 'primary',
          expanded: showAllMoons,
          label:
            moonsSample.remainder > 0
              ? `+${moonsSample.remainder} more · Show all ${moons.length} direct moons`
              : `Show top ${MAX_INSPECTOR_ROWS} direct moons`,
          onToggle: (cx) => handlers.onToggleExpandedList('insp-moons', cx),
        }),
      ),
    );
}

function renderProcessesSection(props: InspectorProps, planet: Body): NativeElement {
  const { t, handlers } = props;
  const showAllProcesses = props.expandedLists.has('insp-processes');
  const visibleProcesses = showAllProcesses
    ? planet.processes
    : planet.processes.slice(0, MAX_INSPECTOR_ROWS);
  const hiddenProcesses = planet.processes.length - visibleProcesses.length;

  return v_flex()
    .gap(SPACE.s5)
    .pt(SPACE.s2)
    .child(sectionEyebrow(t, 'Processes (Non-Agent)', String(planet.processes.length)))
    .children(
      visibleProcesses.map((proc) =>
        listItem(t, {
          kind: 'compact-stacked',
          surface: 'card',
          fullWidth: false,
          titleZone: h_flex()
            .w_full()
            .justify_between()
            .gap(SPACE.s8)
            .child(
              div()
                .text_size(TEXT_SIZE.bodyLg)
                .font_medium()
                .text_color(t.text)
                .truncate()
                .child(proc.label),
            )
            .child(
              div()
                .flex_none()
                .text_size(TEXT_SIZE.compact)
                .text_color(t.textDim)
                .child(proc.address),
            ),
          subtitleZone:
            proc.cwd !== null && proc.cwd.length > 0
              ? tailLine(t, proc.cwd, {
                  id: `insp-proc-cwd-${proc.address}`,
                  tooltip: proc.cwd,
                  size: TEXT_SIZE.compact,
                  color: t.textMuted,
                })
              : null,
        }),
      ),
    )
    .when(
      hiddenProcesses > 0 || (showAllProcesses && planet.processes.length > MAX_INSPECTOR_ROWS),
      (el) =>
        el.child(
          disclosureToggle(t, {
            id: 'insp-processes-toggle',
            variant: 'action',
            tone: 'primary',
            expanded: showAllProcesses,
            label:
              hiddenProcesses > 0
                ? `+${hiddenProcesses} more · Show all ${planet.processes.length}`
                : `Show top ${MAX_INSPECTOR_ROWS} processes`,
            onToggle: (cx) => handlers.onToggleExpandedList('insp-processes', cx),
          }),
        ),
    );
}

function renderIssueLink(props: InspectorProps, planet: Body): NativeElement {
  const { t, handlers } = props;
  return listItem(t, {
    id: 'insp-issue-link',
    kind: 'compact',
    fullWidth: false,
    gap: null,
    tone: 'link',
    accentBar: true,
    onClick: (cx) => {
      if (planet.factoryId && planet.cardKey !== null) {
        handlers.onJumpToIssue(planet.factoryId, planet.cardKey, cx);
      }
    },
    titleZone: div()
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.link)
      .truncate()
      .child(`Factory ${formatCardNumber(planet.cardNumber)} · ${planet.cardTitle ?? ''}`),
    metaZone: openWord(ICONS.card, t.textMuted),
  });
}

function renderWorkstationLink(props: InspectorProps, workstation: WorkstationItem): NativeElement {
  const { t, handlers } = props;
  const wsTarget = workstation.branch ?? workstation.path;

  return listItem(t, {
    id: 'insp-ws-link',
    kind: 'compact',
    fullWidth: false,
    onClick: (cx) => handlers.onSelectWorkstation(workstation.id, cx),
    titleZone: h_flex()
      .flex_1()
      .min_w(SPACE.s0)
      .items_center()
      .gap(SPACE.s4)
      .child(
        div()
          .id('insp-ws-link-prefix')
          .flex_none()
          .text_size(TEXT_SIZE.bodyLg)
          .text_color(t.textMuted)
          .child('Worktree ·'),
      )
      .child(
        tailLine(t, wsTarget, {
          id: 'insp-ws-link-value',
          tooltip: wsTarget,
          size: TEXT_SIZE.bodyLg,
          color: t.textMuted,
        }),
      ),
    metaZone: div()
      .id('insp-ws-link-action')
      .flex_none()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .child('Details'),
  });
}

function renderReceivedTalks24hRow(
  props: InspectorProps,
  summary: AgentReceivedTalkSummary,
): NativeElement {
  const { t } = props;
  const formatted = formatAgentReceivedTalks24h(summary, formatClock);
  return div()
    .id('insp-talks-24h')
    .w_full()
    .whitespace_normal()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .tooltip(formatted.fullTooltip)
    .child(formatted.text);
}

function renderRecentExchangeCard(props: InspectorProps, ex: ExchangeItem): NativeElement {
  const { t, nowMs, handlers } = props;
  const exAgo = formatAgeAgo(ex.atMs, nowMs);

  return listItem(t, {
    id: `insp-ex-${ex.id}`,
    kind: 'stacked',
    fullWidth: false,
    gap: SPACE.s3,
    onClick: (cx) => handlers.onSelectExchange(ex.id, cx),
    titleZone: div()
      .text_size(TEXT_SIZE.compact)
      .text_color(t.textDim)
      .child(`${ex.fromLabel} -> ${ex.toLabel}${exAgo !== null ? ` · ${exAgo}` : ''}`),
    subtitleZone: div()
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.textMuted)
      .truncate()
      .child(ex.summary),
  });
}
