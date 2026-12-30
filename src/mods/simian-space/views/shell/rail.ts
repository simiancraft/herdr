/** Left navigation rail: top-level tabs, fleet totals, and contextual Universe/Factory cards. */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { bodyLabel, formatRoleHeading, formatSoftwareLine } from '../../model/format/agent.ts';
import { WORKING_TOTAL_TOOLTIP } from '../../model/format/fleet.ts';
import { formatCountNoun, formatUnavailableLine } from '../../model/format/grammar.ts';
import { formatAgeAgo } from '../../model/format/time.ts';
import { railNavLayout } from '../../model/geometry.ts';
import { LINE_STATE_PRESENTATION } from '../../model/presentation.ts';
import { activeFactory, resolveColdStartSystem } from '../../model/select/selection.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Factory, TopTab, UniverseScale } from '../../model/types.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { metricPill } from '../../ui/metric-pill.ts';
import { sectionEyebrow } from '../../ui/section.ts';
import { hairlineH } from '../../ui/separator.ts';
import { tailLine } from '../../ui/text.ts';
import { toneColor, type UiTokens } from '../../ui/tokens.ts';
import { RAIL_NARROW_W, RAIL_W } from './layout.ts';
import type { ShellHandlers, ShellProps } from './types.ts';

const NAV_ITEMS: readonly { id: TopTab; icon: string; label: string; tip: string }[] = [
  {
    id: 'universe',
    icon: ICONS.universe,
    label: 'Universe',
    tip: 'Machines, systems, planets, and moons (1)',
  },
  {
    id: 'factories',
    icon: ICONS.factory,
    label: 'Factories',
    tip: 'Burndown production lines and cards (2)',
  },
  {
    id: 'agents',
    icon: ICONS.agents,
    label: 'Agents',
    tip: 'Priority table across all machines (3)',
  },
  {
    id: 'events',
    icon: ICONS.replay,
    label: 'Events',
    tip: 'Latest reported agent states (4)',
  },
  {
    id: 'debug',
    icon: ICONS.activity,
    label: 'Debug',
    tip: 'Procedural body renderer lab (5)',
  },
];

/**
 * Left rail: ends with its content so the stellar visualization continues underneath.
 * On narrow windows when the inspector is open, keeps global nav accessible and folds lower cards.
 */
export function renderLeftRail(props: ShellProps): NativeElement {
  const {
    t,
    snapshot,
    index,
    tab,
    scale,
    planetId,
    factoryId,
    narrowWindow,
    inspectorOpen,
    nowMs,
    handlers,
  } = props;

  const connectedMachines = snapshot.machines.filter((m) => m.connection === 'connected');
  const unknownMachines = snapshot.machines.filter((m) => m.connection === 'unknown');
  const loadingMachines = snapshot.machines.filter((m) => m.connection === 'loading');
  // Sum live working counts across machines (unavailable machines report liveWorkingCount === 0)
  const workingTotal = snapshot.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0);
  const attentionTotal = snapshot.attentionQueue.length;
  const currentFactory: Factory | null = activeFactory(snapshot, index, factoryId);

  const { hasUnknownStatus } = index;
  const machineCountLabel =
    unknownMachines.length > 0
      ? `online · ${unknownMachines.length} unknown`
      : loadingMachines.length > 0
        ? `online · ${loadingMachines.length} loading`
        : connectedMachines.length === 1
          ? 'online machine'
          : 'online machines';

  const focusedId = props.focusedMemberId ?? null;
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const navGrid = railNavLayout(railWidth);
  const cardPad = narrowWindow ? 10 : 12;
  const renderNavButton = (item: (typeof NAV_ITEMS)[number]) => {
    const active = tab === item.id;
    return applyKeyboardFocusMark(
      v_flex()
        .id(`nav-${item.id}`)
        .flex_1()
        .min_w(0)
        .py(narrowWindow ? 4 : 6)
        .px(2)
        .items_center()
        .gap(3)
        .when(active, (el) => el.bg(t.cyanFill).border_b(1).border_color(t.cyan))
        .when(!active, (el) => el.border(1).border_color(t.transparent))
        .cursor_pointer()
        .tooltip(item.tip)
        .hover((s) => (active ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
        .on_click((_e, cx) => handlers.onSelectTab(item.id, cx))
        .child(
          svg(item.icon)
            .size(narrowWindow ? 16 : 18)
            .flex_none()
            .text_color(active ? t.cyan : t.textMuted),
        )
        .child(
          div()
            .text_size(10.5)
            .font_medium()
            .text_color(active ? t.cyan : t.textDim)
            .child(item.label),
        ),
      t,
      focusedId === `nav-${item.id}`,
    );
  };

  return (
    v_flex()
      .w(railWidth)
      .h_full()
      .flex_none()
      .overflow_y_scrollbar()
      .p(narrowWindow ? 10 : 12)
      .gap(0)
      // Upper-left card: Navigation tabs (always labeled, never clipped) + Global totals
      .child(
        v_flex()
          .w_full()
          .bg(t.panelDenseBg)
          .border(1)
          .border_color(t.hairline)
          .p(cardPad)
          .gap(narrowWindow ? 8 : 10)
          .child(
            navGrid.columns === 2
              ? v_flex()
                  .w_full()
                  .gap(4)
                  .child(
                    h_flex().w_full().gap(4).children(NAV_ITEMS.slice(0, 2).map(renderNavButton)),
                  )
                  .child(
                    h_flex().w_full().gap(4).children(NAV_ITEMS.slice(2, 4).map(renderNavButton)),
                  )
                  .children(NAV_ITEMS.slice(4).map(renderNavButton))
              : h_flex().w_full().gap(4).children(NAV_ITEMS.map(renderNavButton)),
          )
          .child(hairlineH(t))
          .child(
            v_flex()
              .gap(narrowWindow ? 4 : 6)
              .child(
                metricPill(
                  t,
                  '◎',
                  String(connectedMachines.length),
                  machineCountLabel,
                  connectedMachines.length > 0 ? t.text : t.textMuted,
                ),
              )
              .child(
                metricPill(
                  t,
                  '◈',
                  String(workingTotal),
                  workingTotal === 1 ? 'working agent' : 'working agents',
                  t.working,
                  {
                    id: 'rail-working-total',
                    tooltip: WORKING_TOTAL_TOOLTIP,
                  },
                ),
              )
              .child(
                metricPill(
                  t,
                  '!',
                  String(attentionTotal),
                  attentionTotal === 1 ? 'needs you' : 'need you',
                  attentionTotal > 0 ? t.blocked : t.textDim,
                ),
              ),
          ),
      )
      .when(tab === 'universe' && scale === 'all' && coldStartSystem !== null, (el) =>
        el.child(
          applyKeyboardFocusMark(
            v_flex()
              .id('current-system')
              .p(cardPad)
              .gap(3)
              .bg(t.panelBg)
              .border(1)
              .border_color(t.hairline)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg).border_color(t.cyan))
              .on_click((_, cx) => {
                if (coldStartSystem) handlers.onCrumbSystem(coldStartSystem.system.id, cx);
              })
              .child(sectionEyebrow(t, coldStartSystem?.heading ?? 'Current system'))
              .child(
                div()
                  .text_size(13.5)
                  .font_medium()
                  .text_color(t.text)
                  .truncate()
                  .child(coldStartSystem?.system.name ?? ''),
              )
              .child(
                div()
                  .text_size(11.5)
                  .text_color(t.textDim)
                  .truncate()
                  .child(coldStartSystem?.machineName ?? ''),
              )
              .child(div().pt(1).text_size(12).text_color(t.link).child('Open system  →')),
            t,
            focusedId === 'current-system',
          ),
        ),
      )
      .when(tab === 'universe' && !props.factoryBoardConfigured && showLowerCards, (el) =>
        el.child(
          applyKeyboardFocusMark(
            v_flex()
              .id('rail-board-setup')
              .p(cardPad)
              .gap(3)
              .bg(t.panelBg)
              .border(1)
              .border_color(t.hairline)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg).border_color(t.cyan))
              .on_click((_, cx) => handlers.onSelectTab('factories', cx))
              .child(sectionEyebrow(t, 'Factory board'))
              .child(
                div().text_size(12.5).font_medium().text_color(t.link).child('Set up board  →'),
              )
              .child(
                div()
                  .text_size(11)
                  .text_color(t.textDim)
                  .truncate()
                  .child('Connect GitHub Projects'),
              ),
            t,
            focusedId === 'rail-board-setup',
          ),
        ),
      )
      // Contextual lower cards (stacked independently, rail ends with its content)
      .when(showLowerCards && tab === 'universe', (el) =>
        el.child(
          renderUniverseRailCard(t, index, scale, planetId, hasUnknownStatus, focusedId, handlers),
        ),
      )
      .when(showLowerCards && tab === 'factories' && currentFactory !== null, (el) =>
        el.child(
          renderFactoryRailCard(
            t,
            snapshot.factories,
            currentFactory as Factory,
            nowMs,
            focusedId,
            handlers,
          ),
        ),
      )
  );
}

function renderUniverseRailCard(
  t: UiTokens,
  index: SnapshotIndex,
  scale: UniverseScale,
  planetId: string | null,
  hasUnknownStatus: boolean,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  const activePlanet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;

  if (scale === 'planet' && activePlanet) {
    return v_flex()
      .w_full()
      .bg(t.panelBg)
      .border(1)
      .border_color(t.hairline)
      .p(12)
      .gap(10)
      .child(sectionEyebrow(t, formatRoleHeading(activePlanet.role)))
      .child(
        v_flex()
          .gap(3)
          .child(
            div()
              .text_size(14)
              .font_semibold()
              .text_color(t.text)
              .truncate()
              .child(bodyLabel(activePlanet)),
          )
          .child(
            div()
              .text_size(12)
              .text_color(t.textMuted)
              .truncate()
              .child(formatSoftwareLine(activePlanet)),
          ),
      )
      .child(hairlineH(t))
      .child(
        h_flex()
          .w_full()
          .gap(6)
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('rail-peer-prev')
                .flex_1()
                .h(28)
                .items_center()
                .justify_center()
                .border(1)
                .border_color(t.hairline)
                .text_size(12)
                .text_color(t.text)
                .cursor_pointer()
                .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                .on_click((_e, cx) => handlers.onPeerPrev(cx))
                .child('Prev'),
              t,
              focusedId === 'rail-peer-prev',
            ),
          )
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('rail-peer-next')
                .flex_1()
                .h(28)
                .items_center()
                .justify_center()
                .border(1)
                .border_color(t.hairline)
                .text_size(12)
                .text_color(t.text)
                .cursor_pointer()
                .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                .on_click((_e, cx) => handlers.onPeerNext(cx))
                .child('Next'),
              t,
              focusedId === 'rail-peer-next',
            ),
          ),
      );
  }

  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(1)
    .border_color(t.hairline)
    .p(12)
    .gap(7)
    .child(sectionEyebrow(t, 'Legend & Signals'))
    .child(div().text_size(12).text_color(t.working).child('◈ Working'))
    .child(div().text_size(12).text_color(t.blocked).child('! Waiting for you'))
    .child(div().text_size(12).text_color(t.done).child('● Finished · unseen result'))
    .when(hasUnknownStatus, (el) =>
      el.child(div().text_size(12).text_color(t.textDim).child('? Unknown status')),
    )
    .child(div().text_size(12).text_color(t.textDim).child('☾ Moon · child agent'))
    .child(hairlineH(t))
    .child(
      div()
        .text_size(11.5)
        .text_color(t.textDim)
        .child('Planet surfaces identify agents. Click to inspect or double-click to zoom.'),
    );
}

function renderFactoryRailCard(
  t: UiTokens,
  factories: Factory[],
  active: Factory,
  nowMs: number,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  const hasLineState = active.lineState !== 'unknown';
  const hasWorkforce = active.workforceOccupied !== null && active.workforceCapacity !== null;
  const railAbsent: string[] = [];
  if (!hasLineState) railAbsent.push('line state');
  if (!hasWorkforce) railAbsent.push('workforce');
  const railUnavailable = formatUnavailableLine(railAbsent);

  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(1)
    .border_color(t.hairline)
    .p(12)
    .gap(10)
    .child(sectionEyebrow(t, 'Factory Scope', formatCountNoun(factories.length, 'board', 'boards')))
    .child(
      v_flex()
        .gap(4)
        .children(
          factories.map((f) => {
            const selected = f.id === active.id;
            return applyKeyboardFocusMark(
              v_flex()
                .id(`rail-fac-${f.id}`)
                .px(8)
                .py(6)
                .gap(2)
                .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
                .when(!selected, (el) => el.border_l(2).border_color(t.transparent))
                .cursor_pointer()
                .tooltip(`${f.name} · ${f.sourceLabel}`)
                .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
                .on_click((_e, cx) => handlers.onSelectFactory(f.id, cx))
                .child(
                  div()
                    .text_size(12.5)
                    .font_semibold()
                    .text_color(selected ? t.cyan : t.text)
                    .truncate()
                    .child(f.name),
                )
                .child(
                  tailLine(t, f.repository, {
                    id: `rail-fac-repo-${f.id}`,
                    tooltip: f.repository,
                    size: 11.5,
                    color: t.textDim,
                  }),
                ),
              t,
              focusedId === `rail-fac-${f.id}`,
            );
          }),
        ),
    )
    .child(hairlineH(t))
    .child(
      v_flex()
        .gap(5)
        .text_size(12)
        .when(hasLineState, (el) =>
          el.child(
            h_flex()
              .justify_between()
              .child(div().text_color(t.textDim).child('Line state'))
              .child(
                div()
                  .font_semibold()
                  .text_color(toneColor(t, LINE_STATE_PRESENTATION[active.lineState].tone))
                  .child(LINE_STATE_PRESENTATION[active.lineState].label),
              ),
          ),
        )
        .when(hasWorkforce, (el) =>
          el.child(
            h_flex()
              .justify_between()
              .child(div().text_color(t.textDim).child('Workforce'))
              .child(
                div()
                  .text_color(t.textMuted)
                  .child(`${active.workforceOccupied} / ${active.workforceCapacity} WIP`),
              ),
          ),
        )
        .child(
          applyKeyboardFocusMark(
            h_flex()
              .id('rail-factory-decisions')
              .justify_between()
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onOpenFactoryDecisions(cx);
              })
              .child(div().text_color(t.textDim).child('Decisions'))
              .child(
                div()
                  .text_color(active.decisionCount > 0 ? t.decision : t.textDim)
                  .child(String(active.decisionCount)),
              ),
            t,
            focusedId === 'rail-factory-decisions',
          ),
        )
        .child(
          h_flex()
            .justify_between()
            .gap(6)
            .child(div().flex_none().text_color(t.textDim).child('Refreshed'))
            .child(
              div()
                .text_color(t.textDim)
                .truncate()
                .child(formatAgeAgo(active.refreshedAtMs, nowMs) ?? 'Unknown'),
            ),
        )
        .child(
          h_flex()
            .justify_between()
            .gap(6)
            .child(div().flex_none().text_color(t.textDim).child('Board updated'))
            .child(
              div()
                .text_color(t.textDim)
                .truncate()
                .child(formatAgeAgo(active.boardUpdatedAtMs, nowMs) ?? 'Unknown'),
            ),
        )
        .when(railUnavailable !== null, (el) =>
          el.child(
            div()
              .pt(2)
              .text_size(11)
              .text_color(t.textDim)
              .child(railUnavailable ?? ''),
          ),
        ),
    )
    .child(hairlineH(t))
    .child(
      v_flex()
        .gap(3)
        .text_size(11.5)
        .text_color(t.textDim)
        .child('◆ feat · ● fix · ▲ test')
        .child('⬡ refactor · ▤ docs · ○ unknown · ⑂ parent'),
    );
}
