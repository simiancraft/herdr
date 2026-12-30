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
import type { Body, Factory, TopTab, UniverseScale } from '../../model/types.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { metricPill } from '../../ui/metric-pill.ts';
import { separator } from '../../ui/separator.ts';
import { tailLine } from '../../ui/tail-line.ts';
import {
  CONTROL,
  ICON_SIZE,
  RULE,
  SPACE,
  TEXT_SIZE,
  toneColor,
  type UiTokens,
} from '../../ui/tokens.ts';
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

  const currentFactory: Factory | null = activeFactory(snapshot, index, factoryId);
  const focusedId = props.focusedMemberId ?? null;
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const cardPad = narrowWindow ? SPACE.s10 : SPACE.s12;

  return v_flex()
    .w(railWidth)
    .h_full()
    .flex_none()
    .overflow_y_scrollbar()
    .p(cardPad)
    .gap(SPACE.s0)
    .child(renderFleetSummaryCard(props, railWidth, cardPad, focusedId))
    .when(tab === 'universe' && scale === 'all' && coldStartSystem !== null, (el) =>
      coldStartSystem !== null
        ? el.child(renderColdStartCard(t, coldStartSystem, cardPad, focusedId, handlers))
        : el,
    )
    .when(tab === 'universe' && !props.factoryBoardConfigured && showLowerCards, (el) =>
      el.child(renderBoardSetupCard(t, cardPad, focusedId, handlers)),
    )
    .when(showLowerCards && tab === 'universe', (el) =>
      el.child(
        renderUniverseRailCard(
          t,
          index,
          scale,
          planetId,
          index.hasUnknownStatus,
          focusedId,
          handlers,
        ),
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
    );
}

function renderNavButton(
  props: ShellProps,
  item: (typeof NAV_ITEMS)[number],
  focusedId: string | null,
): NativeElement {
  const { t, tab, narrowWindow, handlers } = props;
  const active = tab === item.id;

  return applyKeyboardFocusMark(
    v_flex()
      .id(`nav-${item.id}`)
      .flex_1()
      .min_w(SPACE.s0)
      .py(narrowWindow ? SPACE.s4 : SPACE.s6)
      .px(SPACE.s2)
      .items_center()
      .gap(SPACE.s3)
      .when(active, (el) => el.bg(t.cyanFill).border_b(RULE.hairline).border_color(t.cyan))
      .when(!active, (el) => el.border(RULE.hairline).border_color(t.transparent))
      .cursor_pointer()
      .tooltip(item.tip)
      .hover((s) => (active ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
      .on_click((_e, cx) => handlers.onSelectTab(item.id, cx))
      .child(
        svg(item.icon)
          .size(narrowWindow ? ICON_SIZE.lg : ICON_SIZE.xl)
          .flex_none()
          .text_color(active ? t.cyan : t.textMuted),
      )
      .child(
        div()
          .text_size(TEXT_SIZE.tag)
          .font_medium()
          .text_color(active ? t.cyan : t.textDim)
          .child(item.label),
      ),
    t,
    focusedId === `nav-${item.id}`,
  );
}

function renderFleetSummaryCard(
  props: ShellProps,
  railWidth: number,
  cardPad: number,
  focusedId: string | null,
): NativeElement {
  const { t, snapshot, narrowWindow } = props;
  const connectedMachines = snapshot.machines.filter((m) => m.connection === 'connected');
  const unknownMachines = snapshot.machines.filter((m) => m.connection === 'unknown');
  const loadingMachines = snapshot.machines.filter((m) => m.connection === 'loading');
  // Sum live working counts across machines (unavailable machines report liveWorkingCount === 0)
  const workingTotal = snapshot.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0);
  const attentionTotal = snapshot.attentionQueue.length;
  const machineCountLabel =
    unknownMachines.length > 0
      ? `online · ${unknownMachines.length} unknown`
      : loadingMachines.length > 0
        ? `online · ${loadingMachines.length} loading`
        : connectedMachines.length === 1
          ? 'online machine'
          : 'online machines';

  const navGrid = railNavLayout(railWidth);
  const navBtn = (item: (typeof NAV_ITEMS)[number]) => renderNavButton(props, item, focusedId);

  return v_flex()
    .w_full()
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .p(cardPad)
    .gap(narrowWindow ? SPACE.s8 : SPACE.s10)
    .child(
      navGrid.columns === 2
        ? v_flex()
            .w_full()
            .gap(SPACE.s4)
            .child(h_flex().w_full().gap(SPACE.s4).children(NAV_ITEMS.slice(0, 2).map(navBtn)))
            .child(h_flex().w_full().gap(SPACE.s4).children(NAV_ITEMS.slice(2, 4).map(navBtn)))
        : h_flex().w_full().gap(SPACE.s4).children(NAV_ITEMS.map(navBtn)),
    )
    .child(separator(t))
    .child(
      v_flex()
        .gap(narrowWindow ? SPACE.s4 : SPACE.s6)
        .child(
          metricPill(t, {
            glyph: '◎',
            value: String(connectedMachines.length),
            label: machineCountLabel,
            accent: connectedMachines.length > 0 ? t.text : t.textMuted,
          }),
        )
        .child(
          metricPill(t, {
            glyph: '◈',
            value: String(workingTotal),
            label: workingTotal === 1 ? 'working agent' : 'working agents',
            accent: t.working,
            id: 'rail-working-total',
            tooltip: WORKING_TOTAL_TOOLTIP,
          }),
        )
        .child(
          metricPill(t, {
            glyph: '!',
            value: String(attentionTotal),
            label: attentionTotal === 1 ? 'needs you' : 'need you',
            accent: attentionTotal > 0 ? t.blocked : t.textDim,
          }),
        ),
    );
}

function renderColdStartCard(
  t: UiTokens,
  coldStartSystem: NonNullable<ReturnType<typeof resolveColdStartSystem>>,
  cardPad: number,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return applyKeyboardFocusMark(
    v_flex()
      .id('current-system')
      .p(cardPad)
      .gap(SPACE.s3)
      .bg(t.panelBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg).border_color(t.cyan))
      .on_click((_, cx) => {
        handlers.onCrumbSystem(coldStartSystem.system.id, cx);
      })
      .child(sectionEyebrow(t, coldStartSystem.heading))
      .child(
        div()
          .text_size(TEXT_SIZE.leadLg)
          .font_medium()
          .text_color(t.text)
          .truncate()
          .child(coldStartSystem.system.name),
      )
      .child(
        div()
          .text_size(TEXT_SIZE.compact)
          .text_color(t.textDim)
          .truncate()
          .child(coldStartSystem.machineName),
      )
      .child(
        div().pt(SPACE.s1).text_size(TEXT_SIZE.body).text_color(t.link).child('Open system  →'),
      ),
    t,
    focusedId === 'current-system',
  );
}

function renderBoardSetupCard(
  t: UiTokens,
  cardPad: number,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return applyKeyboardFocusMark(
    v_flex()
      .id('rail-board-setup')
      .p(cardPad)
      .gap(SPACE.s3)
      .bg(t.panelBg)
      .border(RULE.hairline)
      .border_color(t.hairline)
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg).border_color(t.cyan))
      .on_click((_, cx) => handlers.onSelectTab('factories', cx))
      .child(sectionEyebrow(t, 'Factory board'))
      .child(
        div().text_size(TEXT_SIZE.bodyLg).font_medium().text_color(t.link).child('Set up board  →'),
      )
      .child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textDim)
          .truncate()
          .child('Connect GitHub Projects'),
      ),
    t,
    focusedId === 'rail-board-setup',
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
    return renderPlanetPeerCard(t, activePlanet, focusedId, handlers);
  }
  return renderUniverseLegendCard(t, hasUnknownStatus);
}

function renderPlanetPeerCard(
  t: UiTokens,
  activePlanet: Body,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .p(SPACE.s12)
    .gap(SPACE.s10)
    .child(sectionEyebrow(t, formatRoleHeading(activePlanet.role)))
    .child(
      v_flex()
        .gap(SPACE.s3)
        .child(
          div()
            .text_size(TEXT_SIZE.subhead)
            .font_semibold()
            .text_color(t.text)
            .truncate()
            .child(bodyLabel(activePlanet)),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.body)
            .text_color(t.textMuted)
            .truncate()
            .child(formatSoftwareLine(activePlanet)),
        ),
    )
    .child(separator(t))
    .child(
      h_flex()
        .w_full()
        .gap(SPACE.s6)
        .child(
          applyKeyboardFocusMark(
            h_flex()
              .id('rail-peer-prev')
              .flex_1()
              .h(CONTROL.buttonH)
              .items_center()
              .justify_center()
              .border(RULE.hairline)
              .border_color(t.hairline)
              .text_size(TEXT_SIZE.body)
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
              .h(CONTROL.buttonH)
              .items_center()
              .justify_center()
              .border(RULE.hairline)
              .border_color(t.hairline)
              .text_size(TEXT_SIZE.body)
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

function renderUniverseLegendCard(t: UiTokens, hasUnknownStatus: boolean): NativeElement {
  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .p(SPACE.s12)
    .gap(SPACE.s7)
    .child(sectionEyebrow(t, 'Legend & Signals'))
    .child(div().text_size(TEXT_SIZE.body).text_color(t.working).child('◈ Working'))
    .child(div().text_size(TEXT_SIZE.body).text_color(t.blocked).child('! Waiting for you'))
    .child(div().text_size(TEXT_SIZE.body).text_color(t.done).child('● Finished · unseen result'))
    .when(hasUnknownStatus, (el) =>
      el.child(div().text_size(TEXT_SIZE.body).text_color(t.textDim).child('? Unknown status')),
    )
    .child(div().text_size(TEXT_SIZE.body).text_color(t.textDim).child('☾ Moon · child agent'))
    .child(separator(t))
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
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
  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .p(SPACE.s12)
    .gap(SPACE.s10)
    .child(sectionEyebrow(t, 'Factory Scope', formatCountNoun(factories.length, 'board', 'boards')))
    .child(renderFactoryBoardList(t, factories, active, focusedId, handlers))
    .child(separator(t))
    .child(renderFactoryMetricsList(t, active, nowMs, focusedId, handlers))
    .child(separator(t))
    .child(renderFactoryGlyphKey(t));
}

function renderFactoryBoardList(
  t: UiTokens,
  factories: Factory[],
  active: Factory,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return v_flex()
    .gap(SPACE.s4)
    .children(
      factories.map((f) => {
        const selected = f.id === active.id;
        return applyKeyboardFocusMark(
          v_flex()
            .id(`rail-fac-${f.id}`)
            .px(SPACE.s8)
            .py(SPACE.s6)
            .gap(SPACE.s2)
            .when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan))
            .when(!selected, (el) => el.border_l(RULE.accent).border_color(t.transparent))
            .cursor_pointer()
            .tooltip(`${f.name} · ${f.sourceLabel}`)
            .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
            .on_click((_e, cx) => handlers.onSelectFactory(f.id, cx))
            .child(
              div()
                .text_size(TEXT_SIZE.bodyLg)
                .font_semibold()
                .text_color(selected ? t.cyan : t.text)
                .truncate()
                .child(f.name),
            )
            .child(
              tailLine(t, f.repository, {
                id: `rail-fac-repo-${f.id}`,
                tooltip: f.repository,
                size: TEXT_SIZE.compact,
                color: t.textDim,
              }),
            ),
          t,
          focusedId === `rail-fac-${f.id}`,
        );
      }),
    );
}

function renderFactoryMetricsList(
  t: UiTokens,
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
    .gap(SPACE.s5)
    .text_size(TEXT_SIZE.body)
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
        .gap(SPACE.s6)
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
        .gap(SPACE.s6)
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
          .pt(SPACE.s2)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textDim)
          .child(railUnavailable ?? ''),
      ),
    );
}

function renderFactoryGlyphKey(t: UiTokens): NativeElement {
  return v_flex()
    .gap(SPACE.s3)
    .text_size(TEXT_SIZE.compact)
    .text_color(t.textDim)
    .child('◆ feat · ● fix · ▲ test')
    .child('⬡ refactor · ▤ docs · ○ unknown · ⑂ parent');
}
