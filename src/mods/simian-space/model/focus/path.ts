import { usageSummary } from '../format/usage.ts';
import { type GuideLink, guideLinks, guideTarget } from '../guide.ts';
/**
 * Pure FocusPath builder for the shell cycle and keyboard-navigable list surfaces (Agents roster),
 * plus the single canonical `focusTargetToNavAction` mapping shared by pointer and keyboard.
 *
 * Imports ONLY from `model/` (zero `io/` or `ui/` imports).
 */

import { ABOUT_LINKS, ABOUT_TITLE, ABOUT_TRIGGER_ID } from '../about.ts';
import { factoryHome } from '../factory/activity.ts';
import { decisionBadge } from '../factory/totals.ts';
import { formatEventTitle } from '../format/event.ts';
import { MEASURE_MEMORY_ID } from '../format/loads.ts';
import { formatClock } from '../format/time.ts';
import {
  AGENT_USAGE_RETRY_SAVE_ID,
  AGENT_USAGE_SWITCH_ID,
  AGENT_USAGE_SWITCH_LABEL,
} from '../format/usage.ts';
import { railNavLayout } from '../geometry.ts';
import { nextScanChip, type ShellModePresentation } from '../mode.ts';
import { destinationGridCell, destinationHint, NAV_DESTINATIONS } from '../nav/destinations.ts';
import { visibleSettingsSections } from '../nav/settings.ts';
import type { NavAction } from '../nav/state.ts';
import { needsYouHint } from '../next-need.ts';
import { planetSteps } from '../select/planet-steps.ts';
import { NO_SCAN_GAPS, type ScanGaps } from '../select/scan-gaps.ts';
import {
  activeFactory,
  resolveColdStartSystem,
  showsFactoryOverview,
} from '../select/selection.ts';
import { recentEventsAsc, type SnapshotIndex } from '../select/snapshot-index.ts';
import type {
  ScanMode,
  SettingsSection,
  SimianSpaceSnapshot,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from '../types.ts';
import { buildAgentsRosterStop } from './lists-path.ts';
import { planetStops } from './planet-path.ts';
import { type AgentLayout, type AgentOrder, rosterToolbar } from './roster-controls.ts';
import type { FocusMember, FocusPath, FocusStop, FocusTarget } from './types.ts';

const SCAN_SPECS: readonly {
  readonly id: ScanMode;
  readonly label: string;
  readonly legend: string;
}[] = [
  { id: 'activity', label: 'Activity', legend: 'Live working state, tasks, and atmosphere' },
  { id: 'attention', label: 'Needs you', legend: 'Highlight agents that need you' },
  { id: 'communication', label: 'Comms', legend: 'Highlight inter-agent exchanges' },
  { id: 'consumption', label: 'Rate', legend: 'Highlight output intensity' },
  { id: 'context', label: 'Context', legend: 'Highlight context pressure' },
  { id: 'ownership', label: 'Account', legend: 'Highlight account attribution' },
];

interface BuildFocusPathInput {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly tab: TopTab;
  readonly scale: UniverseScale;
  readonly scan: ScanMode;
  /** The person's choice, also while it is not drawn; `scan` when it is not given. */
  readonly chosenScan?: ScanMode;
  /** None when it is not given. */
  readonly scanGaps?: ScanGaps;
  readonly machineId: string | null;
  readonly systemId: string | null;
  readonly planetId: string | null;
  readonly inspectedMoonId?: string | undefined;
  readonly factoryId: string | null;
  readonly settingsSection?: SettingsSection | null;
  readonly canGoBack: boolean;
  readonly isOverlay: boolean;
  readonly narrowWindow: boolean;
  readonly inspectorOpen: boolean;
  readonly nowMs?: number;
  readonly replayEventId: string | null;
  readonly actionNotice: string | null;
  readonly modePresentation: ShellModePresentation;
  /** The events drawn in the foot bar; the latest six when it is not given. */
  readonly footerEvents?: readonly TimelineEvent[];
  readonly railWidth: number;
  readonly compactMap?: boolean;
  /** The large form of the small map stands beside the folded rail. */
  readonly smallMapOpen?: boolean;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly agentsView?:
    | { readonly layout: AgentLayout; readonly order: AgentOrder; readonly outdated?: boolean }
    | undefined;
  readonly aboutLaunchAvailable?: boolean;
  readonly agentUsageSaveFailed?: boolean;
}

/**
 * Pure mapping from a `FocusTarget` to its `NavAction` when navigation-owned,
 * or `null` for shell-owned side effects (`close-overlay`, `notice-dismiss`).
 * Pointer clicks and keyboard activation both flow through this mapping.
 */
export function focusTargetToNavAction(target: FocusTarget): NavAction | null {
  switch (target.kind) {
    case 'tab':
      return { type: 'switch-tab', tab: target.tab };
    case 'guide-agents':
      return { type: 'switch-tab', tab: 'agents' };
    case 'events-activity':
      return { type: 'switch-tab', tab: 'events' };
    case 'settings-section':
      return { type: 'select-settings-section', section: target.section };
    case 'open-about':
      return { type: 'select-settings-section', section: 'about' };
    case 'needs-you':
      return { type: 'open-needs-you' };
    case 'decisions':
      return { type: 'open-factory-decisions' };
    case 'toggle-demo':
      return { type: 'toggle-demo' };
    case 'back':
      return { type: 'back' };
    case 'crumb-all':
      return { type: 'crumb-universe' };
    case 'crumb-machine':
      return { type: 'crumb-machine', machineId: target.machineId };
    case 'crumb-system':
      return { type: 'crumb-system', systemId: target.systemId };
    case 'scan':
      return { type: 'select-scan', scan: target.scan };
    case 'peer-step':
      return { type: 'step-peer', delta: target.delta };
    case 'select-factory':
      return { type: 'select-factory', factoryId: target.factoryId };
    case 'body':
      return { type: 'select-body', bodyId: target.bodyId };
    case 'open-body':
      return { type: 'zoom-body', bodyId: target.bodyId };
    case 'return-to-live':
      return { type: 'return-to-live' };
    case 'replay-event':
      return { type: 'toggle-replay-event', eventId: target.eventId };
    case 'motion':
      return { type: 'toggle-reduced-motion' };
    case 'close-overlay':
    case 'legend':
    case 'minimap':
    case 'agents-control':
    case 'notice-dismiss':
    case 'about-close':
    case 'about-open-link':
    case 'toggle-agent-usage':
    case 'retry-save-agent-usage':
    case 'measure-script-memory':
    case 'agent-action':
      return null;
  }
}

/**
 * Builds the canonical FocusPath in exact visual reading order:
 * 1. View tabs (2x2 grid or 4x1 row matching `railNavLayout`)
 * 2. Needs you
 * 3. Decisions (when a factory board is present)
 * 4. Live / Demo toggle
 * 5. Close overlay (when opened as an overlay)
 * 6. Back and breadcrumbs
 * 7. Scans (Universe tab)
 * 8. Contextual rail actions (when drawn)
 * 9. Active canvas surface (Agents roster; other canvases are skipped)
 * 10. Action notice Dismiss (when present)
 * 11. Footer: Return to live (when inspecting event), event pips group, Motion toggle
 */
export function buildFocusPath(input: BuildFocusPathInput): FocusPath {
  const stops: FocusStop[] = [];
  appendTopBarStops(stops, input);
  appendBackAndScanStops(stops, input);
  appendRailStops(stops, input);
  appendCanvasStops(stops, input);
  appendFooterStops(stops, input);

  return {
    scope: 'shell',
    wrapAtEnds: input.isOverlay,
    stops,
  };
}

export const LEGEND_MARK_ID = 'rail-legend';

/** The full rail shows the legend as a card; folded, it keeps a mark for it. */
export function showsLegendMark(
  at: Pick<BuildFocusPathInput, 'tab' | 'compactMap' | 'narrowWindow' | 'inspectorOpen'>,
): boolean {
  return at.tab === 'universe' && at.compactMap === true && !(at.narrowWindow && at.inspectorOpen);
}

function appendTopBarStops(stops: FocusStop[], input: BuildFocusPathInput): void {
  const navGrid = railNavLayout(input.railWidth);
  const vertical = input.compactMap === true;
  const columns: 1 | 2 = !vertical && navGrid.columns === 2 ? 2 : 1;
  stops.push({
    id: 'shell:tabs',
    orientation: vertical ? 'vertical' : columns === 2 ? 'grid' : 'horizontal',
    members: NAV_DESTINATIONS.map((dest, idx) => ({
      id: `nav-${dest.id}`,
      target: { kind: 'tab', tab: dest.id },
      grid: destinationGridCell(idx, columns),
      hint: destinationHint(dest, idx),
    })),
  });

  stops.push({
    id: 'shell:needs-you',
    orientation: 'single',
    members: [
      {
        id: 'top-needs-you',
        target: { kind: 'needs-you' },
        hint: needsYouHint(input.index, input.tab),
      },
    ],
  });

  if (
    input.snapshot.factories.length > 0 &&
    !showsFactoryOverview(input.snapshot, input.tab, input.factoryId)
  ) {
    const current = activeFactory(input.snapshot, input.index, input.factoryId);
    const badge = decisionBadge(input.snapshot.factories, current);
    if (badge)
      stops.push({
        id: 'shell:decisions',
        orientation: 'single',
        members: [
          {
            id: 'top-factory-decisions',
            target: { kind: 'decisions' },
            hint: badge.hint,
          },
        ],
      });
  }

  stops.push({
    id: 'shell:mode',
    orientation: 'single',
    members: [
      {
        id: 'top-demo-toggle',
        target: { kind: 'toggle-demo' },
        hint: 'Switch between live Herdr data and private-free synthetic demo',
      },
    ],
  });

  if (input.isOverlay) {
    stops.push({
      id: 'shell:close-overlay',
      orientation: 'single',
      members: [
        {
          id: 'top-close-overlay',
          target: { kind: 'close-overlay' },
          hint: 'Close Simian Space overlay (Esc)',
        },
      ],
    });
  }
}

function appendBackAndScanStops(stops: FocusStop[], input: BuildFocusPathInput): void {
  const { tab, scale, scan, machineId, systemId, planetId, canGoBack, narrowWindow, index } = input;
  const backCrumbMembers: FocusMember[] = [
    {
      id: 'top-back',
      target: { kind: 'back' },
      disabled: !canGoBack,
      hint: canGoBack ? 'Back (Backspace)' : 'Back · Already at top level',
    },
  ];
  if (tab === 'universe' && !narrowWindow) {
    const machine = machineId !== null ? (index.machineById.get(machineId) ?? null) : null;
    const sys = systemId !== null ? (index.systemById.get(systemId) ?? null) : null;
    backCrumbMembers.push({
      id: 'crumb-universe',
      target: { kind: 'crumb-all' },
      hint: 'Universe · All machines',
    });
    if (machine !== null && scale !== 'all') {
      backCrumbMembers.push({
        id: 'crumb-machine',
        target: { kind: 'crumb-machine', machineId: machine.id },
        hint: `Machine · ${machine.displayName}`,
      });
    }
    if (sys !== null && (scale === 'system' || scale === 'planet')) {
      backCrumbMembers.push({
        id: 'crumb-system',
        target: { kind: 'crumb-system', systemId: sys.id },
        hint: `System · ${sys.name}`,
      });
    }
  }
  if (tab === 'universe' && scale === 'system' && systemId !== null) {
    const ids = machineId !== null ? (index.machineById.get(machineId)?.systemIds ?? []) : [];
    const at = ids.indexOf(systemId);
    const sides = [
      ['system-prev', -1, 'Previous'],
      ['system-next', 1, 'Next'],
    ] as const;
    for (const [id, delta, word] of ids.length > 1 && at >= 0 ? sides : []) {
      const other = index.systemById.get(ids[(at + delta + ids.length) % ids.length] ?? '');
      if (other === undefined) continue;
      backCrumbMembers.push({
        id,
        target: { kind: 'crumb-system', systemId: other.id },
        hint: `${word}: ${other.name}`,
      });
    }
  }
  if (tab === 'universe' && scale === 'planet' && planetId !== null) {
    for (const step of planetSteps(index, planetId)) {
      backCrumbMembers.push({
        id: step.id,
        target: { kind: 'peer-step', delta: step.delta },
        hint: `${step.word}: ${step.body.label} (${step.key})`,
      });
    }
  }
  if (
    tab === 'factories' &&
    !showsFactoryOverview(input.snapshot, tab, input.factoryId) &&
    input.snapshot.factories.length > 1
  ) {
    const current = activeFactory(input.snapshot, index, input.factoryId);
    const factories = input.snapshot.factories;
    const idx = current ? factories.findIndex((item) => item.id === current.id) : -1;
    if (idx >= 0) {
      const prev = factories[(idx - 1 + factories.length) % factories.length];
      const next = factories[(idx + 1) % factories.length];
      if (prev && next) {
        backCrumbMembers.push(
          {
            id: 'factory-prev',
            target: { kind: 'select-factory', factoryId: prev.id },
            hint: `Previous: ${prev.name}`,
          },
          {
            id: 'factory-next',
            target: { kind: 'select-factory', factoryId: next.id },
            hint: `Next: ${next.name}`,
          },
        );
      }
    }
  }
  stops.push({
    id: 'shell:back-crumbs',
    orientation: backCrumbMembers.length > 1 ? 'horizontal' : 'single',
    members: backCrumbMembers,
  });

  if (tab !== 'universe') return;
  const { modePresentation } = input;
  const visibleScans = SCAN_SPECS.filter((s) => modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = modePresentation.cycleScansOnNarrow && narrowWindow;
  const gaps = input.scanGaps ?? NO_SCAN_GAPS;
  const one = cycleScans
    ? nextScanChip(
        modePresentation,
        scan,
        input.chosenScan ?? scan,
        gaps,
        (id) => visibleScans.find((s) => s.id === id)?.label ?? '',
      )
    : null;
  const renderedScans = visibleScans.filter((s) => !cycleScans || s.id === activeScan?.id);
  if (renderedScans.length > 0) {
    stops.push({
      id: 'shell:scans',
      orientation: renderedScans.length > 1 ? 'horizontal' : 'single',
      members: renderedScans.map((s) => ({
        id: `scan-${s.id}`,
        target: { kind: 'scan', scan: one?.next ?? s.id },
        ...((one?.isIdle ?? gaps.has(s.id)) ? { disabled: true } : {}),
        hint: one?.hint ?? gaps.get(s.id) ?? s.legend,
      })),
    });
  }
}

function appendRailStops(stops: FocusStop[], input: BuildFocusPathInput): void {
  const { snapshot, index, tab, scale, factoryId, narrowWindow, inspectorOpen } = input;
  const railMembers: FocusMember[] = [];
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const coldStartSystem =
    tab === 'universe' && scale === 'all' ? resolveColdStartSystem(snapshot) : null;
  if (coldStartSystem !== null) {
    railMembers.push({
      id: 'current-system',
      target: { kind: 'crumb-system', systemId: coldStartSystem.system.id },
      hint: `${coldStartSystem.heading} · ${coldStartSystem.system.name} (${coldStartSystem.machineName})`,
    });
  }
  if (
    (tab === 'universe' || (tab === 'tree' && input.compactMap)) &&
    (snapshot.registered || snapshot.factories.length === 0) &&
    showLowerCards
  ) {
    const home = factoryHome(snapshot, input.nowMs ?? snapshot.capturedAtMs);
    railMembers.push({
      id: 'rail-board-setup',
      target: home.settings
        ? { kind: 'settings-section', section: 'factories' }
        : { kind: 'tab', tab: 'factories' },
      hint: home.hint,
    });
  }
  if (showLowerCards && tab === 'factories' && !input.compactMap) {
    const currentFactory = activeFactory(snapshot, index, factoryId);
    if (currentFactory !== null) {
      const hasOverview = showsFactoryOverview(snapshot, tab, null);
      railMembers.push({
        id: `rail-fac-${currentFactory.id}`,
        target: hasOverview
          ? { kind: 'tab', tab: 'factories' }
          : { kind: 'select-factory', factoryId: currentFactory.id },
        hint: hasOverview
          ? 'All factories'
          : `${currentFactory.name} · ${currentFactory.sourceLabel}`,
      });
      railMembers.push({
        id: 'rail-factory-decisions',
        target: { kind: 'decisions' },
        hint: `Factory decisions (${currentFactory.decisionCount})`,
      });
    }
  }
  if (showsLegendMark(input))
    railMembers.push({ id: LEGEND_MARK_ID, target: { kind: 'legend' }, hint: 'Legend' });
  if (railMembers.length > 0) {
    stops.push({
      id: 'shell:rail-actions',
      orientation: railMembers.length > 1 ? 'vertical' : 'single',
      members: railMembers,
    });
  }
  const full = minimapStop(input.snapshot);
  stops.push(input.compactMap ? foldedMapStop(full, input.smallMapOpen === true) : full);
}

/** The small map in the strip of the folded rail. */
export const MINI_OPEN_KEY = 'open';
export const MINI_OPEN_ID = `mini-${MINI_OPEN_KEY}`;
const minimapStops = new WeakMap<SimianSpaceSnapshot, FocusStop>();
/** One target in the strip; what it opens follows it, and only while it is open. */
function foldedMapStop(full: FocusStop, isOpen: boolean): FocusStop {
  return {
    ...full,
    orientation: isOpen ? 'horizontal' : 'single',
    members: [
      { id: MINI_OPEN_ID, target: { kind: 'minimap', key: MINI_OPEN_KEY }, hint: 'Map' },
      ...(isOpen ? full.members : []),
    ],
  };
}

function minimapStop(snapshot: SimianSpaceSnapshot): FocusStop {
  const previous = minimapStops.get(snapshot);
  if (previous) return previous;
  const member = (key: string, hint: string): FocusMember => ({
    id: `mini-${key}`,
    target: { kind: 'minimap', key },
    hint,
  });
  const stop: FocusStop = {
    id: 'shell:small-map',
    orientation: 'horizontal',
    members: [
      member('universe', 'Fit Universe'),
      member('tree', 'Fit Tree'),
      ...snapshot.machines.map((m) => member(`galaxy/${m.id}`, m.displayName)),
      ...snapshot.systems.map((s) => member(`star/${s.id}`, s.name)),
      ...snapshot.bodies.map((b) => member(`world/${b.id}`, b.label)),
    ],
  };
  minimapStops.set(snapshot, stop);
  return stop;
}

function appendCanvasStops(stops: FocusStop[], input: BuildFocusPathInput): void {
  const onPlanet = input.tab === 'universe' && input.scale === 'planet';
  if (onPlanet) stops.push(...planetStops(input));

  if (input.tab === 'settings') {
    const sections = visibleSettingsSections();
    if (sections.length > 0) {
      stops.push({
        id: 'settings:sections',
        initialMemberId: `settings-sec-${input.settingsSection ?? 'factories'}`,
        orientation: sections.length > 1 ? 'horizontal' : 'single',
        members: sections.map((sec) => ({
          id: `settings-sec-${sec.id}`,
          target: { kind: 'settings-section', section: sec.id },
          hint: sec.summary,
        })),
      });
    }
    if (input.settingsSection === 'guide')
      stops.push({
        id: 'settings:guide',
        orientation: 'vertical',
        members: (Object.keys(guideLinks) as GuideLink[]).map((link) => ({
          id: `guide-${link}`,
          hint: guideLinks[link],
          target: guideTarget(link, input.index.usage === 'on'),
        })),
      });
    if (input.settingsSection === 'data') {
      const dataMembers: FocusMember[] = [
        {
          id: AGENT_USAGE_SWITCH_ID,
          target: { kind: 'toggle-agent-usage' },
          hint: `${AGENT_USAGE_SWITCH_LABEL} · Tokens, context, finished turns, and messages between agents`,
        },
      ];
      if (input.agentUsageSaveFailed === true) {
        dataMembers.push({
          id: AGENT_USAGE_RETRY_SAVE_ID,
          target: { kind: 'retry-save-agent-usage' },
          hint: 'Try saving token and context choice again',
        });
      }
      stops.push({
        id: 'settings:data-usage',
        orientation: dataMembers.length > 1 ? 'horizontal' : 'single',
        members: dataMembers,
      });
      stops.push({
        id: 'settings:data-memory',
        orientation: 'single',
        members: [
          {
            id: MEASURE_MEMORY_ID,
            target: { kind: 'measure-script-memory' },
            hint: 'Measure the script memory left',
          },
        ],
      });
    }
    if (input.settingsSection === 'about') {
      const launchAvailable = input.aboutLaunchAvailable !== false;
      stops.push({
        id: 'settings:about-links',
        orientation: 'vertical',
        members: ABOUT_LINKS.map((link) => ({
          id: link.id,
          target: { kind: 'about-open-link', targetId: link.id },
          ...(launchAvailable ? {} : { disabled: true }),
          hint: link.url,
        })),
      });
    }
    return;
  }
  if (
    showsFactoryOverview(input.snapshot, input.tab, input.factoryId) &&
    input.snapshot.factories.length > 0
  ) {
    stops.push({
      id: 'factory:overview',
      orientation: 'vertical',
      members: input.snapshot.factories.map((f) => ({
        id: `factory-open-${f.id}`,
        target: { kind: 'select-factory', factoryId: f.id },
        hint: `Open ${f.name}`,
      })),
    });
    return;
  }
  if (input.tab !== 'agents') return;
  const agentsStop = buildAgentsRosterStop(
    input.index,
    input.canvasWidth,
    input.canvasHeight,
    input.agentsView?.layout,
  );
  if (agentsStop !== null) {
    const enabled = input.index.usage === 'on';
    const members: FocusMember[] = rosterToolbar(
      input.canvasWidth,
      input.agentsView?.order ?? 'priority',
      enabled,
      input.agentsView?.outdated,
    ).map(({ control, id, hint, disabled }) => ({
      id,
      hint,
      disabled,
      target: { kind: 'agents-control', control },
    }));
    if (enabled) {
      const top = usageSummary(input.index.orderedBodies).highest;
      if (top)
        members.push({
          id: 'agents-most-tokens',
          hint: 'Open the busiest agent',
          target: { kind: 'body', bodyId: top.id },
        });
      members.push({
        id: 'agents-full',
        hint: 'Show highest context first',
        target: { kind: 'agents-control', control: 'full' },
      });
    }
    stops.push({ id: 'canvas:agents-controls', orientation: 'horizontal', members });
    stops.push(agentsStop);
  }
}

function appendFooterStops(stops: FocusStop[], input: BuildFocusPathInput): void {
  const { actionNotice, replayEventId, index, modePresentation } = input;
  if (actionNotice !== null) {
    stops.push({
      id: 'shell:notice',
      orientation: 'single',
      members: [
        {
          id: 'action-notice-dismiss',
          target: { kind: 'notice-dismiss' },
          hint: `Dismiss notice · ${actionNotice}`,
        },
      ],
    });
  }

  if (replayEventId !== null) {
    stops.push({
      id: 'shell:return-to-live',
      orientation: 'single',
      members: [
        {
          id: 'return-to-live',
          target: { kind: 'return-to-live' },
          hint: modePresentation.returnFromEventLabel,
        },
      ],
    });
  }

  const events = input.footerEvents ?? recentEventsAsc(index.eventsDesc, 6);
  if (events.length > 0) {
    stops.push({
      id: 'shell:footer-events',
      orientation: 'horizontal',
      members: events.map((ev) => {
        const title = formatEventTitle(ev);
        return {
          id: `tl-pip-${ev.id}`,
          target: { kind: 'replay-event', eventId: ev.id },
          hint:
            ev.atMs !== null
              ? `${modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${title}`
              : `${modePresentation.footerTimePrefix}: not reported · ${title}`,
        };
      }),
    });
  }

  stops.push({
    id: 'shell:motion',
    orientation: 'single',
    members: [
      {
        id: 'toggle-reduced-motion',
        target: { kind: 'motion' },
        hint: 'Toggle static alternative to motion (M)',
      },
    ],
  });

  stops.push({
    id: 'shell:about',
    orientation: 'single',
    members: [
      {
        id: ABOUT_TRIGGER_ID,
        target: { kind: 'open-about' },
        hint: ABOUT_TITLE,
      },
    ],
  });
}
