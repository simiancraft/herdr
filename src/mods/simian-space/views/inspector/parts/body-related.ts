import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { bodyLabel } from '../../../model/format/agent.ts';
import { formatCardNumber } from '../../../model/format/card.ts';
import { formatAgeAgo } from '../../../model/format/time.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body, ExchangeItem, WorkstationItem } from '../../../model/types.ts';
import { actionButton } from '../../../ui/action-button.ts';
import { sectionEyebrow } from '../../../ui/eyebrow.ts';
import { tailLine } from '../../../ui/tail-line.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../layout.ts';
import { MAX_INSPECTOR_ROWS } from '../layout.ts';

const MAX_RECENT_EXCHANGES = 2;

export interface BodyRelatedContext {
  parent: Body | null;
  moons: readonly Body[];
  workstation: WorkstationItem | null;
  recentExchanges: readonly ExchangeItem[];
}

/** Renders the Related Work section for a body inspector (parent, moons, processes, links, exchanges). */
export function renderBodyRelatedSection(
  props: InspectorProps,
  planet: Body,
  related: BodyRelatedContext,
): NativeElement {
  const { t } = props;
  const { parent, moons, workstation, recentExchanges } = related;

  return v_flex()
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
    )
    .children(
      recentExchanges
        .slice(0, MAX_RECENT_EXCHANGES)
        .map((ex) => renderRecentExchangeCard(props, ex)),
    );
}

function renderParentLink(props: InspectorProps, parent: Body): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .id('insp-parent-link')
    .px(SPACE.s8)
    .py(SPACE.s7)
    .justify_between()
    .items_center()
    .bg(t.cardBg)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectPlanet(parent.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.text)
        .truncate()
        .child(`Parent · ${parent.label}`),
    )
    .child(div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Inspect'));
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
        h_flex()
          .id(`insp-moon-${moon.id}`)
          .px(SPACE.s8)
          .py(SPACE.s7)
          .justify_between()
          .items_center()
          .bg(t.cardBg)
          .when(hasWaitingInSubtree(moon, index), (mEl) =>
            mEl.border_l(RULE.accent).border_color(t.blocked),
          )
          .cursor_pointer()
          .hover((s) => s.bg(t.hoverBg))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onSelectPlanet(moon.id, cx);
          })
          .child(
            div()
              .text_size(TEXT_SIZE.bodyLg)
              .font_medium()
              .text_color(t.text)
              .child(bodyLabel(moon)),
          )
          .child(
            statusBadge(t, moon.status, {
              compact: true,
              lastKnown: isHostUnavailable(moon, index),
            }),
          ),
      ),
    )
    .when(moonsSample.remainder > 0 || (showAllMoons && moons.length > MAX_INSPECTOR_ROWS), (el) =>
      el.child(
        actionButton(t, {
          id: 'insp-moons-toggle',
          label:
            moonsSample.remainder > 0
              ? `+${moonsSample.remainder} more · Show all ${moons.length} direct moons`
              : `Show top ${MAX_INSPECTOR_ROWS} direct moons`,
          onClick: (cx) => handlers.onToggleExpandedList('insp-moons', cx),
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
        v_flex()
          .px(SPACE.s8)
          .py(SPACE.s6)
          .gap(SPACE.s2)
          .bg(t.cardBg)
          .child(
            h_flex()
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
          )
          .when(proc.cwd !== null && proc.cwd.length > 0, (cwdEl) =>
            cwdEl.child(
              tailLine(t, proc.cwd ?? '', {
                id: `insp-proc-cwd-${proc.address}`,
                tooltip: proc.cwd ?? '',
                size: TEXT_SIZE.compact,
                color: t.textMuted,
              }),
            ),
          ),
      ),
    )
    .when(
      hiddenProcesses > 0 || (showAllProcesses && planet.processes.length > MAX_INSPECTOR_ROWS),
      (el) =>
        el.child(
          actionButton(t, {
            id: 'insp-processes-toggle',
            label:
              hiddenProcesses > 0
                ? `+${hiddenProcesses} more · Show all ${planet.processes.length}`
                : `Show top ${MAX_INSPECTOR_ROWS} processes`,
            onClick: (cx) => handlers.onToggleExpandedList('insp-processes', cx),
          }),
        ),
    );
}

function renderIssueLink(props: InspectorProps, planet: Body): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .id('insp-issue-link')
    .px(SPACE.s8)
    .py(SPACE.s7)
    .justify_between()
    .items_center()
    .bg(t.cardBg)
    .border_l(RULE.accent)
    .border_color(t.link)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (planet.factoryId && planet.cardKey !== null) {
        handlers.onJumpToIssue(planet.factoryId, planet.cardKey, cx);
      }
    })
    .child(
      div()
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.link)
        .truncate()
        .child(`Factory ${formatCardNumber(planet.cardNumber)} · ${planet.cardTitle ?? ''}`),
    )
    .child(div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Open'));
}

function renderWorkstationLink(props: InspectorProps, workstation: WorkstationItem): NativeElement {
  const { t, handlers } = props;
  const wsTarget = workstation.branch ?? workstation.path;

  return h_flex()
    .id('insp-ws-link')
    .px(SPACE.s8)
    .py(SPACE.s7)
    .gap(SPACE.s8)
    .justify_between()
    .items_center()
    .bg(t.cardBg)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectWorkstation(workstation.id, cx);
    })
    .child(
      h_flex()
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
    )
    .child(
      div()
        .id('insp-ws-link-action')
        .flex_none()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .child('Details'),
    );
}

function renderRecentExchangeCard(props: InspectorProps, ex: ExchangeItem): NativeElement {
  const { t, nowMs, handlers } = props;
  const exAgo = formatAgeAgo(ex.atMs, nowMs);

  return v_flex()
    .id(`insp-ex-${ex.id}`)
    .px(SPACE.s8)
    .py(SPACE.s7)
    .gap(SPACE.s3)
    .bg(t.cardBg)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectExchange(ex.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .child(`${ex.fromLabel} -> ${ex.toLabel}${exAgo !== null ? ` · ${exAgo}` : ''}`),
    )
    .child(div().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).truncate().child(ex.summary));
}
