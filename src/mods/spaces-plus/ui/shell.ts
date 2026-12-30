import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import {
  bodyLabel,
  formatAgeAgo,
  formatClock,
  formatRoleHeading,
  formatSoftwareLine,
} from '../model/format.ts';
import type { SnapshotIndex } from '../model/select.ts';
import { activeFactory } from '../model/select.ts';
import type {
  Factory,
  ScanMode,
  SpacesPlusSnapshot,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from '../model/types.ts';
import { hairlineH, metricPill, sectionEyebrow } from './components.ts';
import type { UiTokens } from './theme.ts';
import { ICONS, SCAN_MODES } from './theme.ts';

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
  replayEventId: string | null;
  reducedMotion: boolean;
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
    tip: 'What changed while you were away (4)',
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
  const visibleScans =
    snapshot.mode === 'live'
      ? SCAN_MODES.filter((s) => s.id === 'activity' || s.id === 'attention')
      : SCAN_MODES;
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];

  const cycleScans = snapshot.mode === 'demo' && props.narrowWindow;
  const nextScan =
    visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];
  const viewTitle =
    tab === 'universe'
      ? scale === 'all'
        ? 'UNIVERSE'
        : scale === 'galaxy'
          ? 'GALAXY'
          : scale === 'system'
            ? 'SYSTEM'
            : 'PLANET'
      : tab === 'factories'
        ? 'FACTORY'
        : tab === 'agents'
          ? 'AGENTS'
          : 'EVENTS';

  return (
    h_flex()
      .w_full()
      .h(46)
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
          .child(div().text_size(13).font_semibold().text_color(t.text).child(viewTitle))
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
                .map((s) => {
                  const active = scan === s.id;
                  const icon = scanIconPath(s.id);
                  return h_flex()
                    .id(`scan-${s.id}`)
                    .h(26)
                    .px(8)
                    .gap(5)
                    .items_center()
                    .bg(active ? t.cyanFill : t.panelBg)
                    .border(1)
                    .border_color(active ? t.cyan : t.hairline)
                    .text_size(11.5)
                    .font_medium()
                    .text_color(active ? t.cyan : t.textMuted)
                    .cursor_pointer()
                    .tooltip(cycleScans ? `Next scan · ${nextScan?.label ?? ''}` : s.legend)
                    .hover((st) =>
                      active
                        ? st.bg(t.cyanFill)
                        : st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
                    )
                    .on_click((_e, cx) =>
                      handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx),
                    )
                    .when(icon !== null, (pill) =>
                      pill.child(
                        svg(icon ?? ICONS.activity)
                          .size(14)
                          .flex_none()
                          .text_color(active ? t.cyan : t.textMuted),
                      ),
                    )
                    .child(cycleScans ? `${s.label} ›` : s.label);
                }),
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
                .bg(t.panelBg)
                .border(1)
                .border_color(decisionCount > 0 ? t.borderStrong : t.hairline)
                .text_size(11.5)
                .text_color(decisionCount > 0 ? t.familyHighlight : t.textDim)
                .cursor_pointer()
                .tooltip('Factory issues awaiting decision (kept separate from live agent alerts)')
                .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                .on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx))
                .child(
                  svg(ICONS.factory)
                    .size(14)
                    .flex_none()
                    .text_color(decisionCount > 0 ? t.familyHighlight : t.textDim),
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
              .bg(snapshot.mode === 'demo' ? t.cyanFill : t.panelBg)
              .border(1)
              .border_color(snapshot.mode === 'demo' ? t.cyan : t.hairline)
              .text_size(11.5)
              .font_semibold()
              .text_color(snapshot.mode === 'demo' ? t.cyan : t.textMuted)
              .cursor_pointer()
              .tooltip('Switch between live Herdr data and private-free synthetic demo')
              .hover((s) =>
                snapshot.mode === 'demo'
                  ? s.bg(t.cyanFill)
                  : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
              )
              .on_click((_e, cx) => handlers.onToggleDemo(cx))
              .child(snapshot.mode === 'demo' ? 'DEMO' : 'LIVE'),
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
  // Exclude offline machines from live totals; treat connected/loading/unknown honestly
  const liveMachines = snapshot.machines.filter((m) => m.connection !== 'offline');
  const workingTotal = liveMachines.reduce((sum, m) => sum + m.workingCount, 0);
  const attentionTotal = snapshot.attentionQueue.length;
  const currentFactory: Factory | null = activeFactory(snapshot, index, factoryId);

  const machineCountLabel =
    unknownMachines.length > 0
      ? `online · ${unknownMachines.length} unknown`
      : loadingMachines.length > 0
        ? `online · ${loadingMachines.length} loading`
        : 'online machines';

  const here = snapshot.systems.find((s) => s.active);
  const showLowerCards = !(narrowWindow && inspectorOpen);

  return (
    v_flex()
      .w(narrowWindow ? 196 : 232)
      .flex_none()
      .p(12)
      .gap(0)
      // Upper-left card: Navigation icon tabs + Global totals
      .child(
        v_flex()
          .w_full()
          .bg(t.panelDenseBg)
          .border(1)
          .border_color(t.hairline)
          .p(12)
          .gap(12)
          .child(
            h_flex()
              .w_full()
              .gap(4)
              .children(
                NAV_ITEMS.map((item) => {
                  const active = tab === item.id;
                  return v_flex()
                    .id(`nav-${item.id}`)
                    .flex_1()
                    .py(7)
                    .items_center()
                    .gap(4)
                    .when(active, (el) => el.bg(t.cyanFill).border_b(1).border_color(t.cyan))
                    .when(!active, (el) => el.border(1).border_color('#00000000'))
                    .cursor_pointer()
                    .tooltip(item.tip)
                    .hover((s) => (active ? s.bg(t.cyanFill) : s.bg(t.hoverBg)))
                    .on_click((_e, cx) => handlers.onSelectTab(item.id, cx))
                    .child(
                      svg(item.icon)
                        .size(21)
                        .flex_none()
                        .text_color(active ? t.cyan : t.textMuted),
                    )
                    .child(
                      div()
                        .text_size(10)
                        .font_medium()
                        .text_color(active ? t.cyan : t.textDim)
                        .child(narrowWindow ? '' : item.label),
                    );
                }),
              ),
          )
          .child(hairlineH(t))
          .child(
            v_flex()
              .gap(6)
              .child(
                metricPill(
                  t,
                  '◎',
                  String(connectedMachines.length),
                  machineCountLabel,
                  connectedMachines.length > 0 ? t.text : t.textMuted,
                ),
              )
              .child(metricPill(t, '◈', String(workingTotal), 'working agents', t.working))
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
      .when(tab === 'universe' && scale === 'all' && Boolean(here), (el) =>
        el.child(
          v_flex()
            .id('current-system')
            .p(12)
            .gap(5)
            .bg(t.panelBg)
            .border(1)
            .border_color(t.hairline)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg).border_color(t.cyan))
            .on_click((_, cx) => {
              if (here) handlers.onCrumbSystem(here.id, cx);
            })
            .child(sectionEyebrow(t, 'Current system'))
            .child(
              div()
                .text_size(14)
                .text_color(t.text)
                .truncate()
                .child(here?.name ?? ''),
            )
            .child(div().text_size(12).text_color(t.cyanMuted).child('Open system  →')),
        ),
      )
      // Contextual lower cards (stacked independently, rail ends with its content)
      .when(showLowerCards && tab === 'universe', (el) =>
        el.child(renderUniverseRailCard(t, index, scale, planetId, handlers)),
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
  return v_flex()
    .w_full()
    .bg(t.panelBg)
    .border(1)
    .border_color(t.hairline)
    .p(12)
    .gap(10)
    .child(sectionEyebrow(t, 'Factory Scope', `${factories.length} board`))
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
              .when(!selected, (el) => el.border_l(2).border_color('#00000000'))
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
        .child(
          h_flex()
            .justify_between()
            .child(div().text_color(t.textDim).child('Line state'))
            .child(
              div()
                .font_semibold()
                .text_color(
                  active.lineState === 'active'
                    ? t.working
                    : active.lineState === 'paused'
                      ? t.blocked
                      : t.textMuted,
                )
                .child(active.lineState.toUpperCase()),
            ),
        )
        .child(
          h_flex()
            .justify_between()
            .child(div().text_color(t.textDim).child('Workforce'))
            .child(
              div()
                .text_color(t.textMuted)
                .child(
                  active.workforceOccupied !== null && active.workforceCapacity !== null
                    ? `${active.workforceOccupied} / ${active.workforceCapacity} WIP`
                    : 'unknown',
                ),
            ),
        )
        .child(
          h_flex()
            .justify_between()
            .child(div().text_color(t.textDim).child('Decisions'))
            .child(
              div()
                .text_color(active.decisionCount > 0 ? t.blocked : t.textDim)
                .child(String(active.decisionCount)),
            ),
        )
        .child(
          h_flex()
            .justify_between()
            .child(div().text_color(t.textDim).child('Refreshed'))
            .child(
              div()
                .text_color(t.textDim)
                .child(formatAgeAgo(active.refreshedAtMs, nowMs) ?? 'Unknown'),
            ),
        )
        .child(
          h_flex()
            .justify_between()
            .child(div().text_color(t.textDim).child('Board changed'))
            .child(
              div()
                .text_color(t.textDim)
                .child(formatAgeAgo(active.boardUpdatedAtMs, nowMs) ?? 'Unknown'),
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
        .child('⬡ refactor · ▤ docs · ⑂ parent'),
    );
}

/** Bottom observation & event strip kept in one stable place across every view. */
export function renderBottomBar(props: ShellProps): NativeElement {
  const { t, snapshot, index, replayEventId, reducedMotion, nowMs, handlers } = props;
  const replayEvent: TimelineEvent | null =
    replayEventId !== null ? (index.eventById.get(replayEventId) ?? null) : null;
  const isInspectingEvent = replayEvent !== null;
  const eventsAsc = index.eventsAsc;

  return (
    h_flex()
      .w_full()
      .h(40)
      .flex_none()
      .px(14)
      .gap(12)
      .items_center()
      .justify_between()
      .bg(isInspectingEvent ? t.blockedFill : t.panelDenseBg)
      .border_t(1)
      .border_color(isInspectingEvent ? t.blocked : t.hairline)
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
              .bg(isInspectingEvent ? t.blocked : t.workingFill)
              .border(1)
              .border_color(isInspectingEvent ? t.blocked : t.working)
              .text_size(11.5)
              .font_semibold()
              .text_color(isInspectingEvent ? '#080b12' : t.working)
              .child(
                svg(isInspectingEvent ? ICONS.replay : ICONS.live)
                  .size(14)
                  .flex_none()
                  .text_color(isInspectingEvent ? '#080b12' : t.working),
              )
              .child(
                isInspectingEvent
                  ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}`
                  : snapshot.mode === 'demo'
                    ? 'DEMO'
                    : 'LIVE',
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
                .child(snapshot.mode === 'demo' ? 'Back to demo' : 'Back to live'),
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
                  const dotColor =
                    ev.kind === 'attention'
                      ? t.blocked
                      : ev.kind === 'gap'
                        ? t.error
                        : ev.kind === 'completion'
                          ? t.done
                          : t.textMuted;
                  return h_flex()
                    .id(`tl-pip-${ev.id}`)
                    .h(26)
                    .px(8)
                    .gap(6)
                    .items_center()
                    .when(selected, (el) => el.bg(t.cyanFill).border(1).border_color(t.cyan))
                    .when(!selected, (el) => el.border(1).border_color('#00000000'))
                    .text_size(11.5)
                    .text_color(selected ? t.cyan : t.textMuted)
                    .cursor_pointer()
                    .tooltip(`${formatClock(ev.atMs)} · ${ev.title}`)
                    .hover((s) =>
                      selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text),
                    )
                    .on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx))
                    .child(div().w(6).h(6).rounded(3).flex_none().bg(dotColor))
                    .child(div().max_w(140).truncate().child(ev.title));
                })
              : [
                  div()
                    .text_size(11.5)
                    .text_color(t.textDim)
                    .child('Live observation · no events recorded yet'),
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
