import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../model/assets.ts';
import {
  bodyLabel,
  formatNarrowPlanetContext,
  formatRoleHeading,
  formatSoftwareLine,
} from '../model/format/agent.ts';
import { formatEventDisplay } from '../model/format/event.ts';
import { WORKING_TOTAL_TOOLTIP } from '../model/format/fleet.ts';
import { formatCountNoun, formatUnavailableLine } from '../model/format/grammar.ts';
import { formatAgeAgo, formatClock } from '../model/format/time.ts';
import { railNavLayout } from '../model/geometry.ts';
import type { ShellModePresentation } from '../model/mode.ts';
import { countLiveWorkingBodies } from '../model/select/fleet.ts';
import { activeFactory, resolveColdStartSystem } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type {
  Factory,
  ScanMode,
  SpacesPlusSnapshot,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from '../model/types.ts';
import { BOTTOM_BAR_H, RAIL_NARROW_W, RAIL_W, TOP_BAR_H } from './layout.ts';
import { EVENT_KIND_META, LINE_STATE_META, SCAN_MODES, viewTitleFor } from './meta.ts';
import { metricPill } from './parts/badge.ts';
import { toggleChip } from './parts/button.ts';
import { hairlineH, sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

interface ShellHandlers {
  onSelectTab: (tab: TopTab, cx: Context) => void;
  onSelectScan: (scan: ScanMode, cx: Context) => void;
  onBack: (cx: Context) => void;
  onCrumbUniverse: (cx: Context) => void;
  onCrumbMachine: (machineId: string, cx: Context) => void;
  onCrumbSystem: (systemId: string, cx: Context) => void;
  onOpenNeedsYou: (cx: Context) => void;
  onOpenFactoryDecisions: (cx: Context) => void;
  onToggleDemo: (cx: Context) => void;
  onCloseOverlay: (cx: Context) => void;
  onPeerPrev: (cx: Context) => void;
  onPeerNext: (cx: Context) => void;
  onSelectFactory: (factoryId: string, cx: Context) => void;
  onSelectReplayEvent: (eventId: string, cx: Context) => void;
  onReturnToLive: (cx: Context) => void;
  onToggleReducedMotion: (cx: Context) => void;
}

export interface ShellProps {
  t: UiTokens;
  snapshot: SpacesPlusSnapshot;
  index: SnapshotIndex;
  tab: TopTab;
  scale: UniverseScale;
  scan: ScanMode;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  factoryId: string | null;
  canGoBack: boolean;
  isOverlay: boolean;
  narrowWindow: boolean;
  inspectorOpen: boolean;
  factoryBoardConfigured: boolean;
  replayEventId: string | null;
  reducedMotion: boolean;
  modePresentation: ShellModePresentation;
  nowMs: number;
  handlers: ShellHandlers;
}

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
    tip: 'Burndown production lines and work orders (2)',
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

function scanIconPath(scanId: ScanMode): string | null {
  if (scanId === 'activity') return ICONS.activity;
  if (scanId === 'attention') return ICONS.attention;
  return null;
}

/** Top header strip: Back, Breadcrumb, Scan selector, Needs you & Factory decisions, Mode & Close. */
export function renderTopBar(props: ShellProps): NativeElement {
  const {
    t,
    snapshot,
    index,
    tab,
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    canGoBack,
    handlers,
  } = props;
  const machine = machineId !== null ? (index.machineById.get(machineId) ?? null) : null;
  const sys = systemId !== null ? (index.systemById.get(systemId) ?? null) : null;
  const planet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;
  const needsCount = snapshot.attentionQueue.length;
  const decisionCount = snapshot.factories.reduce((sum, f) => sum + f.decisionCount, 0);
  const visibleScans = SCAN_MODES.filter((s) => props.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];

  const cycleScans = props.modePresentation.cycleScansOnNarrow && props.narrowWindow;
  const nextScan =
    visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];
  const viewTitle = viewTitleFor(tab, scale);
  const narrowUniverseContext =
    tab === 'universe' && props.narrowWindow
      ? scale === 'galaxy' && machine !== null
        ? machine.displayName
        : scale === 'system' && sys !== null
          ? `${sys.machineName} / ${sys.name}`
          : scale === 'planet' && planet !== null
            ? formatNarrowPlanetContext(planet, sys)
            : null
      : null;

  return (
    h_flex()
      .w_full()
      .h(TOP_BAR_H)
      .flex_none()
      .px(14)
      .gap(12)
      .items_center()
      .justify_between()
      .bg(t.panelDenseBg)
      .border_b(1)
      .border_color(t.hairline)
      // Left cluster: Back + View title + Breadcrumb
      .child(
        h_flex()
          .items_center()
          .gap(10)
          .min_w(0)
          .overflow_hidden()
          .child(
            h_flex()
              .id('top-back')
              .h(28)
              .px(8)
              .gap(5)
              .items_center()
              .border(1)
              .border_color(t.hairline)
              .text_size(12)
              .text_color(canGoBack ? t.text : t.textDim)
              .when(canGoBack, (el) =>
                el
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                  .on_click((_e, cx) => handlers.onBack(cx)),
              )
              .when(!canGoBack, (el) => el.opacity(0.4))
              .child(
                svg(ICONS.back)
                  .size(15)
                  .flex_none()
                  .text_color(canGoBack ? t.text : t.textDim),
              )
              .tooltip('Back')
              .when(!props.narrowWindow, (el) => el.child('Back')),
          )
          .child(
            div().flex_none().text_size(13).font_semibold().text_color(t.text).child(viewTitle),
          )
          .when(narrowUniverseContext !== null, (el) =>
            el.child(
              div()
                .min_w(0)
                .text_size(12)
                .text_color(t.textMuted)
                .truncate()
                .child(narrowUniverseContext ?? ''),
            ),
          )
          .when(tab === 'universe' && !props.narrowWindow, (el) =>
            el.child(
              h_flex()
                .items_center()
                .gap(6)
                .text_size(12)
                .text_color(t.textMuted)
                .child(
                  div()
                    .id('crumb-universe')
                    .cursor_pointer()
                    .hover((s) => s.text_color(t.text))
                    .on_click((_e, cx) => handlers.onCrumbUniverse(cx))
                    .child('All'),
                )
                .when(machine !== null && scale !== 'all', (mEl) =>
                  mEl.child(div().text_color(t.textDim).child('/')).child(
                    div()
                      .id('crumb-machine')
                      .cursor_pointer()
                      .hover((s) => s.text_color(t.text))
                      .on_click((_e, cx) => {
                        if (machine) handlers.onCrumbMachine(machine.id, cx);
                      })
                      .child(machine?.displayName ?? ''),
                  ),
                )
                .when(sys !== null && (scale === 'system' || scale === 'planet'), (sEl) =>
                  sEl.child(div().text_color(t.textDim).child('/')).child(
                    div()
                      .id('crumb-system')
                      .cursor_pointer()
                      .hover((s) => s.text_color(t.text))
                      .on_click((_e, cx) => {
                        if (sys) handlers.onCrumbSystem(sys.id, cx);
                      })
                      .child(sys?.name ?? ''),
                  ),
                )
                .when(planet !== null && scale === 'planet', (pEl) =>
                  pEl.child(div().text_color(t.textDim).child('/')).child(
                    div()
                      .text_color(t.text)
                      .font_medium()
                      .child(planet ? bodyLabel(planet) : ''),
                  ),
                ),
            ),
          ),
      )
      // Center cluster: Scan selector (Universe tab; live mode shows only live-backed scans)
      .when(tab === 'universe', (el) =>
        el.child(
          h_flex()
            .items_center()
            .gap(4)
            .tooltip(activeScan?.legend ?? '')
            .children(
              visibleScans
                .filter((s) => !cycleScans || s.id === activeScan?.id)
                .map((s) =>
                  toggleChip(t, {
                    id: `scan-${s.id}`,
                    label: cycleScans ? `${s.label} ›` : s.label,
                    active: scan === s.id,
                    icon: scanIconPath(s.id),
                    compact: true,
                    tooltip: cycleScans ? `Next scan · ${nextScan?.label ?? ''}` : s.legend,
                    onClick: (cx) =>
                      handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx),
                  }),
                ),
            ),
        ),
      )
      // Right cluster: fixed-width slots so count changes never shift controls under the pointer
      .child(
        h_flex()
          .items_center()
          .gap(8)
          .flex_none()
          .child(
            h_flex()
              .id('top-needs-you')
              .w(props.narrowWindow ? 59 : 122)
              .h(28)
              .px(8)
              .gap(6)
              .items_center()
              .justify_center()
              .bg(needsCount > 0 ? t.blockedFill : t.panelBg)
              .border(1)
              .border_color(needsCount > 0 ? t.blocked : t.hairline)
              .text_size(12)
              .font_semibold()
              .text_color(needsCount > 0 ? t.blocked : t.textMuted)
              .cursor_pointer()
              .tooltip('Distinct agents waiting on your input (oldest first)')
              .hover((s) =>
                s.bg(needsCount > 0 ? t.blockedFill : t.hoverBg).border_color(t.blocked),
              )
              .on_click((_e, cx) => handlers.onOpenNeedsYou(cx))
              .child(
                svg(ICONS.attention)
                  .size(15)
                  .flex_none()
                  .text_color(needsCount > 0 ? t.blocked : t.textMuted),
              )
              .child(props.narrowWindow ? String(needsCount) : `Needs you ${needsCount}`),
          )
          .when(snapshot.factories.length > 0, (el) =>
            el.child(
              h_flex()
                .id('top-factory-decisions')
                .w(props.narrowWindow ? 62 : 118)
                .h(28)
                .px(8)
                .gap(5)
                .items_center()
                .justify_center()
                .bg(decisionCount > 0 ? t.decisionFill : t.panelBg)
                .border(1)
                .border_color(decisionCount > 0 ? t.decision : t.hairline)
                .text_size(11.5)
                .text_color(decisionCount > 0 ? t.decision : t.textDim)
                .cursor_pointer()
                .tooltip('Factory cards awaiting decision (kept separate from live agent alerts)')
                .hover((s) => s.bg(t.hoverBg).border_color(t.decision))
                .on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx))
                .child(
                  svg(ICONS.factory)
                    .size(14)
                    .flex_none()
                    .text_color(decisionCount > 0 ? t.decision : t.textDim),
                )
                .child(props.narrowWindow ? String(decisionCount) : `Decisions ${decisionCount}`),
            ),
          )
          .child(
            h_flex()
              .id('top-demo-toggle')
              .w(66)
              .h(28)
              .items_center()
              .justify_center()
              .bg(props.modePresentation.modeToggleActive ? t.cyanFill : t.panelBg)
              .border(1)
              .border_color(props.modePresentation.modeToggleActive ? t.cyan : t.hairline)
              .text_size(11.5)
              .font_semibold()
              .text_color(props.modePresentation.modeToggleActive ? t.cyan : t.textMuted)
              .cursor_pointer()
              .tooltip('Switch between live Herdr data and private-free synthetic demo')
              .hover((s) =>
                props.modePresentation.modeToggleActive
                  ? s.bg(t.cyanFill)
                  : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
              )
              .on_click((_e, cx) => handlers.onToggleDemo(cx))
              .child(props.modePresentation.modeBadgeLabel),
          )
          .when(props.isOverlay, (el) =>
            el.child(
              h_flex()
                .id('top-close-overlay')
                .w(28)
                .h(28)
                .items_center()
                .justify_center()
                .border(1)
                .border_color(t.hairline)
                .cursor_pointer()
                .tooltip('Close Spaces Plus overlay (Esc)')
                .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                .on_click((_e, cx) => handlers.onCloseOverlay(cx))
                .child(svg(ICONS.close).size(15).flex_none().text_color(t.textMuted)),
            ),
          ),
      )
  );
}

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
  // Exclude offline-hosted bodies from live working totals; shared with system cards
  const workingTotal = countLiveWorkingBodies(snapshot.bodies, index);
  const attentionTotal = snapshot.attentionQueue.length;
  const currentFactory: Factory | null = activeFactory(snapshot, index, factoryId);

  const hasUnknownStatus = snapshot.bodies.some((body) => body.status === 'unknown');
  const machineCountLabel =
    unknownMachines.length > 0
      ? `online · ${unknownMachines.length} unknown`
      : loadingMachines.length > 0
        ? `online · ${loadingMachines.length} loading`
        : connectedMachines.length === 1
          ? 'online machine'
          : 'online machines';

  const coldStartSystem = resolveColdStartSystem(snapshot);
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const navGrid = railNavLayout(railWidth);
  const cardPad = narrowWindow ? 10 : 12;
  const renderNavButton = (item: (typeof NAV_ITEMS)[number]) => {
    const active = tab === item.id;
    return v_flex()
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
        ),
      )
      .when(tab === 'universe' && !props.factoryBoardConfigured && showLowerCards, (el) =>
        el.child(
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
            .child(div().text_size(12.5).font_medium().text_color(t.link).child('Set up board  →'))
            .child(
              div().text_size(11).text_color(t.textDim).truncate().child('Connect GitHub Projects'),
            ),
        ),
      )
      // Contextual lower cards (stacked independently, rail ends with its content)
      .when(showLowerCards && tab === 'universe', (el) =>
        el.child(renderUniverseRailCard(t, index, scale, planetId, hasUnknownStatus, handlers)),
      )
      .when(showLowerCards && tab === 'factories' && currentFactory !== null, (el) =>
        el.child(
          renderFactoryRailCard(t, snapshot.factories, currentFactory as Factory, nowMs, handlers),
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
          )
          .child(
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
            return v_flex()
              .id(`rail-fac-${f.id}`)
              .px(8)
              .py(6)
              .gap(2)
              .when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan))
              .when(!selected, (el) => el.border_l(2).border_color(t.transparent))
              .cursor_pointer()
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
              .child(div().text_size(11.5).text_color(t.textDim).truncate().child(f.repository));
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
                  .text_color(LINE_STATE_META[active.lineState].color(t))
                  .child(LINE_STATE_META[active.lineState].label),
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
            .child(div().flex_none().text_color(t.textDim).child('Changed'))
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

/** Dismissible shell banner shown when a terminal action (Peek, Assist, Focus, Pin) fails. */
export function renderActionNoticeBar(
  t: UiTokens,
  message: string,
  onDismiss: (cx: Context) => void,
): NativeElement {
  return h_flex()
    .id('action-notice-bar')
    .w_full()
    .flex_none()
    .px(14)
    .py(6)
    .gap(10)
    .items_center()
    .justify_between()
    .bg(t.errorFill)
    .border_t(1)
    .border_color(t.error)
    .child(
      div().min_w(0).flex_1().whitespace_normal().text_size(12).text_color(t.error).child(message),
    )
    .child(
      div()
        .id('action-notice-dismiss')
        .flex_none()
        .px(8)
        .py(2)
        .bg(t.panelBg)
        .border(1)
        .border_color(t.borderStrong)
        .text_size(11.5)
        .text_color(t.text)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.cyan))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onDismiss(cx);
        })
        .child('Dismiss'),
    );
}

/** Bottom observation & event strip kept in one stable place across every view. */
export function renderBottomBar(props: ShellProps): NativeElement {
  const { t, index, replayEventId, reducedMotion, nowMs, handlers } = props;
  const replayEvent: TimelineEvent | null =
    replayEventId !== null ? (index.eventById.get(replayEventId) ?? null) : null;
  const isInspectingEvent = replayEventId !== null;
  const eventsAsc = index.eventsAsc;

  return (
    h_flex()
      .w_full()
      .h(BOTTOM_BAR_H)
      .flex_none()
      .px(14)
      .gap(12)
      .items_center()
      .justify_between()
      .bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg)
      .border_t(1)
      .border_color(isInspectingEvent ? t.eventInspection : t.hairline)
      // Live / Inspecting Event status pill
      .child(
        h_flex()
          .items_center()
          .gap(8)
          .flex_none()
          .child(
            h_flex()
              .h(26)
              .px(8)
              .gap(5)
              .items_center()
              .bg(isInspectingEvent ? t.eventInspection : t.workingFill)
              .border(1)
              .border_color(isInspectingEvent ? t.eventInspection : t.working)
              .text_size(11.5)
              .font_semibold()
              .text_color(isInspectingEvent ? t.onAccent : t.working)
              .child(
                svg(isInspectingEvent ? ICONS.replay : ICONS.live)
                  .size(14)
                  .flex_none()
                  .text_color(isInspectingEvent ? t.onAccent : t.working),
              )
              .child(
                isInspectingEvent
                  ? replayEvent !== null && replayEvent.atMs !== null
                    ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}`
                    : 'INSPECTING EVENT'
                  : props.modePresentation.modeBadgeLabel,
              ),
          )
          .when(isInspectingEvent, (el) =>
            el.child(
              h_flex()
                .id('return-to-live')
                .h(26)
                .px(8)
                .gap(5)
                .items_center()
                .bg(t.panelDenseBg)
                .border(1)
                .border_color(t.borderStrong)
                .text_size(11.5)
                .font_medium()
                .text_color(t.text)
                .cursor_pointer()
                .hover((s) => s.bg(t.hoverBg).border_color(t.text))
                .on_click((_e, cx) => handlers.onReturnToLive(cx))
                .child(svg(ICONS.live).size(14).flex_none().text_color(t.working))
                .child(props.modePresentation.returnFromEventLabel),
            ),
          ),
      )
      // Event pips strip (quiet when no events are recorded; never implies fake replay)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .items_center()
          .gap(6)
          .overflow_hidden()
          .children(
            eventsAsc.length > 0
              ? eventsAsc.slice(-6).map((ev) => {
                  const selected = replayEventId === ev.id;
                  const dotColor = EVENT_KIND_META[ev.kind].color(t);
                  const eventText = formatEventDisplay(ev);
                  return h_flex()
                    .id(`tl-pip-${ev.id}`)
                    .h(26)
                    .px(8)
                    .gap(6)
                    .items_center()
                    .when(selected, (el) => el.bg(t.cyanFill).border(1).border_color(t.cyan))
                    .when(!selected, (el) => el.border(1).border_color(t.transparent))
                    .text_size(11.5)
                    .text_color(selected ? t.cyan : t.textMuted)
                    .cursor_pointer()
                    .tooltip(
                      ev.atMs !== null
                        ? `${props.modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${eventText.title}`
                        : `${props.modePresentation.footerTimePrefix}: not reported · ${eventText.title}`,
                    )
                    .hover((s) =>
                      selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text),
                    )
                    .on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx))
                    .child(div().w(6).h(6).rounded(3).flex_none().bg(dotColor))
                    .child(div().max_w(140).truncate().child(eventText.title));
                })
              : [
                  div()
                    .text_size(11.5)
                    .text_color(t.textDim)
                    .child(props.modePresentation.footerEmptyText),
                ],
          ),
      )
      // Right controls: Static/Motion toggle + Now timestamp
      .child(
        h_flex()
          .items_center()
          .gap(10)
          .flex_none()
          .child(
            h_flex()
              .id('toggle-reduced-motion')
              .w(64)
              .h(26)
              .items_center()
              .justify_center()
              .bg(reducedMotion ? t.cyanFill : t.panelBg)
              .border(1)
              .border_color(reducedMotion ? t.cyan : t.hairline)
              .text_size(11.5)
              .text_color(reducedMotion ? t.cyan : t.textDim)
              .cursor_pointer()
              .tooltip('Toggle static alternative to motion (M)')
              .hover((s) =>
                reducedMotion
                  ? s.bg(t.cyanFill)
                  : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.textMuted),
              )
              .on_click((_e, cx) => handlers.onToggleReducedMotion(cx))
              .child(reducedMotion ? 'Static' : 'Motion'),
          )
          .child(div().text_size(11.5).text_color(t.textDim).child(formatClock(nowMs))),
      )
  );
}
