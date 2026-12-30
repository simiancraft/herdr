/**
 * Pure FocusPath builder for the shell cycle and active K1 surfaces (Agents roster),
 * plus the single canonical `focusTargetToNavAction` mapping shared by pointer and keyboard.
 *
 * Imports ONLY from `model/` (zero `io/` or `ui/` imports).
 */

import { formatEventTitle } from '../format/event.ts';
import { formatClock } from '../format/time.ts';
import { railNavLayout } from '../geometry.ts';
import type { ShellModePresentation } from '../mode.ts';
import type { NavAction } from '../nav/state.ts';
import { activeFactory, resolveColdStartSystem } from '../select/selection.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import { recentEventsAsc } from '../select/snapshot-index.ts';
import type { ScanMode, SimianSpaceSnapshot, TopTab, UniverseScale } from '../types.ts';
import { buildAgentsRosterStop } from './lists-path.ts';
import type { FocusMember, FocusPath, FocusStop, FocusTarget } from './types.ts';

const NAV_TAB_SPECS: readonly {
  readonly id: TopTab;
  readonly hint: string;
  readonly col: number;
  readonly row: number;
}[] = [
  { id: 'universe', hint: 'Machines, systems, planets, and moons (1)', col: 0, row: 0 },
  { id: 'factories', hint: 'Burndown production lines and cards (2)', col: 1, row: 0 },
  { id: 'agents', hint: 'Priority table across all machines (3)', col: 0, row: 1 },
  { id: 'events', hint: 'Latest reported agent states (4)', col: 1, row: 1 },
];

const SCAN_SPECS: readonly {
  readonly id: ScanMode;
  readonly label: string;
  readonly legend: string;
}[] = [
  { id: 'activity', label: 'Activity', legend: 'Live working state, tasks, and atmosphere' },
  { id: 'attention', label: 'Needs you', legend: 'Highlight agents waiting on you' },
  { id: 'communication', label: 'Comms', legend: 'Highlight inter-agent exchanges' },
  { id: 'consumption', label: 'Rate', legend: 'Highlight output intensity' },
  { id: 'context', label: 'Context', legend: 'Highlight context pressure' },
  { id: 'ownership', label: 'Account', legend: 'Highlight account attribution' },
];

export interface BuildFocusPathInput {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly tab: TopTab;
  readonly scale: UniverseScale;
  readonly scan: ScanMode;
  readonly machineId: string | null;
  readonly systemId: string | null;
  readonly planetId: string | null;
  readonly factoryId: string | null;
  readonly canGoBack: boolean;
  readonly isOverlay: boolean;
  readonly narrowWindow: boolean;
  readonly inspectorOpen: boolean;
  readonly factoryBoardConfigured: boolean;
  readonly replayEventId: string | null;
  readonly actionNotice: string | null;
  readonly modePresentation: ShellModePresentation;
  readonly railWidth: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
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
    case 'return-to-live':
      return { type: 'return-to-live' };
    case 'replay-event':
      return { type: 'toggle-replay-event', eventId: target.eventId };
    case 'motion':
      return { type: 'toggle-reduced-motion' };
    case 'close-overlay':
    case 'notice-dismiss':
      return null;
  }
}

/**
 * Builds the canonical K1 FocusPath in exact visual reading order:
 * 1. View tabs (2x2 grid or 4x1 row matching `railNavLayout`)
 * 2. Needs you
 * 3. Decisions (when a factory board is present)
 * 4. Live / Demo toggle
 * 5. Close overlay (when opened as an overlay)
 * 6. Back and breadcrumbs
 * 7. Scans (Universe tab)
 * 8. Contextual rail actions (when drawn)
 * 9. Active canvas surface (K1: Agents roster; other canvases passed over until K3-K5)
 * 10. Action notice Dismiss (when present)
 * 11. Footer: Return to live (when inspecting event), event pips group, Motion toggle
 */
export function buildFocusPath(input: BuildFocusPathInput): FocusPath {
  const {
    snapshot,
    index,
    tab,
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    factoryId,
    canGoBack,
    isOverlay,
    narrowWindow,
    inspectorOpen,
    factoryBoardConfigured,
    replayEventId,
    actionNotice,
    modePresentation,
    railWidth,
    canvasWidth,
    canvasHeight,
  } = input;

  const stops: FocusStop[] = [];

  // 1. View tabs (2x2 grid on standard/narrow rail, horizontal 4x1 on wider rail)
  const navGrid = railNavLayout(railWidth);
  stops.push({
    id: 'shell:tabs',
    orientation: navGrid.columns === 2 ? 'grid' : 'horizontal',
    members: NAV_TAB_SPECS.map((spec, idx) => ({
      id: `nav-${spec.id}`,
      target: { kind: 'tab', tab: spec.id },
      ...(navGrid.columns === 2
        ? { grid: { col: spec.col, row: spec.row } }
        : { grid: { col: idx, row: 0 } }),
      hint: spec.hint,
    })),
  });

  // 2. Needs you (first forward stop after view tabs on a new visit)
  stops.push({
    id: 'shell:needs-you',
    orientation: 'single',
    members: [
      {
        id: 'top-needs-you',
        target: { kind: 'needs-you' },
        hint: 'Distinct agents waiting on your input (oldest first)',
      },
    ],
  });

  // 3. Decisions (present only when a factory board exists)
  if (snapshot.factories.length > 0) {
    stops.push({
      id: 'shell:decisions',
      orientation: 'single',
      members: [
        {
          id: 'top-factory-decisions',
          target: { kind: 'decisions' },
          hint: 'Factory cards awaiting decision (kept separate from live agent alerts)',
        },
      ],
    });
  }

  // 4. Live / Demo toggle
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

  // 5. Close overlay button (temporary overlay only)
  if (isOverlay) {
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

  // 6. Back and breadcrumbs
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
  stops.push({
    id: 'shell:back-crumbs',
    orientation: backCrumbMembers.length > 1 ? 'horizontal' : 'single',
    members: backCrumbMembers,
  });

  // 7. Scans (Universe tab)
  if (tab === 'universe') {
    const visibleScans = SCAN_SPECS.filter((s) => modePresentation.allowedScanIds.has(s.id));
    const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
    const cycleScans = modePresentation.cycleScansOnNarrow && narrowWindow;
    const nextScan =
      visibleScans.length > 0
        ? visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length]
        : undefined;
    const renderedScans = visibleScans.filter((s) => !cycleScans || s.id === activeScan?.id);
    if (renderedScans.length > 0) {
      stops.push({
        id: 'shell:scans',
        orientation: renderedScans.length > 1 ? 'horizontal' : 'single',
        members: renderedScans.map((s) => ({
          id: `scan-${s.id}`,
          target: { kind: 'scan', scan: cycleScans && nextScan ? nextScan.id : s.id },
          hint: cycleScans ? `Next scan · ${nextScan?.label ?? ''}` : s.legend,
        })),
      });
    }
  }

  // 8. Contextual rail actions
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
  if (tab === 'universe' && !factoryBoardConfigured && showLowerCards) {
    railMembers.push({
      id: 'rail-board-setup',
      target: { kind: 'tab', tab: 'factories' },
      hint: 'Set up Factory board · Connect GitHub Projects',
    });
  }
  if (showLowerCards && tab === 'universe' && scale === 'planet') {
    const activePlanet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;
    if (activePlanet !== null) {
      railMembers.push(
        {
          id: 'rail-peer-prev',
          target: { kind: 'peer-step', delta: -1 },
          hint: 'Previous peer ([)',
        },
        {
          id: 'rail-peer-next',
          target: { kind: 'peer-step', delta: 1 },
          hint: 'Next peer (])',
        },
      );
    }
  }
  if (showLowerCards && tab === 'factories') {
    const currentFactory = activeFactory(snapshot, index, factoryId);
    if (currentFactory !== null) {
      for (const fac of snapshot.factories) {
        railMembers.push({
          id: `rail-fac-${fac.id}`,
          target: { kind: 'select-factory', factoryId: fac.id },
          hint: `${fac.name} · ${fac.sourceLabel}`,
        });
      }
      railMembers.push({
        id: 'rail-factory-decisions',
        target: { kind: 'decisions' },
        hint: `Factory decisions (${currentFactory.decisionCount})`,
      });
    }
  }
  if (railMembers.length > 0) {
    stops.push({
      id: 'shell:rail-actions',
      orientation: railMembers.length > 1 ? 'vertical' : 'single',
      members: railMembers,
    });
  }

  // 9. Active canvas surface (K1: Agents roster only; other surfaces are passed over until K3-K5)
  if (tab === 'agents') {
    const agentsStop = buildAgentsRosterStop(index, canvasWidth, canvasHeight);
    if (agentsStop !== null) {
      stops.push(agentsStop);
    }
  }

  // 10. Action notice Dismiss (when visible)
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

  // 11. Footer: Return to live (when inspecting event), event pips group, Motion toggle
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

  const footerEvents = recentEventsAsc(index.eventsDesc, 6);
  if (footerEvents.length > 0) {
    stops.push({
      id: 'shell:footer-events',
      orientation: 'horizontal',
      members: footerEvents.map((ev) => {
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

  return {
    scope: 'shell',
    wrapAtEnds: isOverlay,
    stops,
  };
}
