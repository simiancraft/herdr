/**
 * Pure navigation state machine for Spaces Plus.
 * Imports ONLY from `./types.ts`, `./select.ts`, and `./factory.ts`; zero
 * `herdr`, `gpui-kit`, or `gpui-base` dependencies so `bun test` runs cleanly.
 */

import { defaultCollapsedPhases } from './factory/routes.ts';
import type { SnapshotIndex } from './select.ts';
import { activeFactory } from './select.ts';
import type {
  EventFilter,
  Factory,
  FactoryColumn,
  ScanMode,
  SelectionTarget,
  SpacesPlusSnapshot,
  TopTab,
  UniverseScale,
} from './types.ts';

const MAX_HISTORY_ENTRIES = 40;
const EMPTY_PHASE_SET: ReadonlySet<string> = new Set();

export type Camera =
  | { tab: 'universe'; scale: 'all' }
  | { tab: 'universe'; scale: 'galaxy'; machineId: string }
  | { tab: 'universe'; scale: 'system'; machineId: string | null; systemId: string }
  | {
      tab: 'universe';
      scale: 'planet';
      machineId: string | null;
      systemId: string | null;
      bodyId: string;
    }
  | { tab: 'factories'; factoryId: string | null }
  | { tab: 'agents' }
  | { tab: 'events' };

interface NavHistoryEntry {
  camera: Camera;
  scan: ScanMode;
  selection: SelectionTarget;
  familyKey: string | null;
  laneFilter: string;
  laneScrollAnchorId: string | null;
  inspectorScrollIndex: number | null;
  narrowFactoryBranch: FactoryColumn;
  focusedPhaseId: string | null;
  eventFilter: EventFilter;
  collapsedPhasesByFactory: Record<string, string[]>;
}

export interface NavState {
  demoMode: boolean;
  camera: Camera;
  scan: ScanMode;
  selection: SelectionTarget;
  familyKey: string | null;
  laneFilter: string;
  laneScrollAnchorId: string | null;
  inspectorScrollIndex: number | null;
  narrowFactoryBranch: FactoryColumn;
  focusedPhaseId: string | null;
  eventFilter: EventFilter;
  replayEventId: string | null;
  reducedMotion: boolean;
  expandedLists: string[];
  collapsedPhasesByFactory: Record<string, string[]>;
  history: NavHistoryEntry[];
}

export type NavAction =
  | { type: 'switch-tab'; tab: TopTab }
  | { type: 'select-scan'; scan: ScanMode }
  | { type: 'back' }
  | { type: 'crumb-universe' }
  | { type: 'crumb-machine'; machineId: string }
  | { type: 'crumb-system'; systemId: string }
  | { type: 'select-machine'; machineId: string }
  | { type: 'zoom-machine'; machineId: string }
  | { type: 'select-system'; systemId: string }
  | { type: 'zoom-system'; systemId: string }
  | { type: 'select-body'; bodyId: string }
  | { type: 'zoom-body'; bodyId: string }
  | { type: 'step-peer'; delta: -1 | 1 }
  | { type: 'select-exchange'; exchangeId: string }
  | { type: 'select-workstation'; workstationId: string }
  | { type: 'select-factory'; factoryId: string }
  | { type: 'select-station'; factoryId: string; stationId: string }
  | { type: 'follow-station-exit'; factoryId: string; stationId: string }
  | { type: 'back-to-station'; factoryId: string; stationId: string; anchorCardId: string }
  | { type: 'select-unclassified'; factoryId: string }
  | {
      type: 'select-card';
      factoryId: string;
      cardId: string;
      fromStationId: string | null;
      sourceScrollIndex?: number | null;
    }
  | { type: 'jump-to-card'; factoryId: string; cardKey: string }
  | { type: 'toggle-phase'; factoryId: string; phaseId: string }
  | { type: 'focus-phase'; factoryId: string; phaseId: string }
  | { type: 'select-factory-branch'; branch: FactoryColumn }
  | { type: 'set-lane-filter'; value: string }
  | { type: 'toggle-family'; familyKey: string }
  | { type: 'clear-family' }
  | { type: 'open-needs-you' }
  | { type: 'open-factory-decisions' }
  | { type: 'select-event'; eventId: string }
  | { type: 'toggle-replay-event'; eventId: string }
  | { type: 'return-to-live' }
  | { type: 'filter-event-kind'; kind: EventFilter }
  | { type: 'toggle-demo' }
  | { type: 'toggle-reduced-motion' }
  | { type: 'toggle-expanded-list'; key: string }
  | { type: 'close-inspector' };

function cloneCollapsedPhases(
  byFactory: Readonly<Record<string, readonly string[]>>,
): Record<string, string[]> {
  const copy: Record<string, string[]> = {};
  for (const [factoryId, phaseIds] of Object.entries(byFactory)) {
    copy[factoryId] = [...phaseIds];
  }
  return copy;
}

function makeHistoryEntry(
  state: NavState,
  laneScrollAnchorOverride?: string | null,
  inspectorScrollIndexOverride?: number | null,
): NavHistoryEntry {
  return {
    camera: state.camera,
    scan: state.scan,
    selection: state.selection,
    familyKey: state.familyKey,
    laneFilter: state.laneFilter,
    laneScrollAnchorId:
      laneScrollAnchorOverride !== undefined ? laneScrollAnchorOverride : state.laneScrollAnchorId,
    inspectorScrollIndex:
      inspectorScrollIndexOverride !== undefined
        ? inspectorScrollIndexOverride
        : state.inspectorScrollIndex,
    narrowFactoryBranch: state.narrowFactoryBranch,
    focusedPhaseId: state.focusedPhaseId,
    eventFilter: state.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(state.collapsedPhasesByFactory),
  };
}

function pushHistory(
  state: NavState,
  laneScrollAnchorOverride?: string | null,
  inspectorScrollIndexOverride?: number | null,
): NavHistoryEntry[] {
  const next = [
    ...state.history,
    makeHistoryEntry(state, laneScrollAnchorOverride, inspectorScrollIndexOverride),
  ];
  if (next.length > MAX_HISTORY_ENTRIES) {
    return next.slice(next.length - MAX_HISTORY_ENTRIES);
  }
  return next;
}

function defaultCameraForTab(tab: TopTab): Camera {
  switch (tab) {
    case 'universe':
      return { tab: 'universe', scale: 'all' };
    case 'factories':
      return { tab: 'factories', factoryId: null };
    case 'agents':
      return { tab: 'agents' };
    case 'events':
      return { tab: 'events' };
  }
}

function currentMachineId(camera: Camera): string | null {
  if (camera.tab !== 'universe') return null;
  switch (camera.scale) {
    case 'all':
      return null;
    case 'galaxy':
    case 'system':
    case 'planet':
      return camera.machineId;
  }
}

function currentSystemId(camera: Camera): string | null {
  if (camera.tab !== 'universe') return null;
  switch (camera.scale) {
    case 'all':
    case 'galaxy':
      return null;
    case 'system':
    case 'planet':
      return camera.systemId;
  }
}

function currentFactoryId(camera: Camera): string | null {
  return camera.tab === 'factories' ? camera.factoryId : null;
}

function isInspectorExpandedKey(key: string): boolean {
  return key.startsWith('insp-') || key === 'attention';
}

/**
 * Builds the initial navigation state from parsed launch props.
 * Zoomed universe scales (`galaxy`, `system`, `planet`) require a target id that does not exist
 * before a snapshot is loaded, so universe cameras always initialize safely at `scale: 'all'`.
 */
export function createInitialNavState(opts: {
  demo: boolean;
  initialTab: TopTab | null;
  initialScale: UniverseScale | null;
}): NavState {
  const tab: TopTab = opts.initialTab ?? 'universe';
  const camera =
    tab === 'universe' && opts.initialScale !== null
      ? { tab: 'universe' as const, scale: 'all' as const }
      : defaultCameraForTab(tab);

  return {
    demoMode: opts.demo,
    camera,
    scan: 'activity',
    selection: { kind: 'none' },
    familyKey: null,
    laneFilter: '',
    laneScrollAnchorId: null,
    inspectorScrollIndex: null,
    narrowFactoryBranch: 'delivery',
    focusedPhaseId: null,
    eventFilter: 'all',
    replayEventId: null,
    reducedMotion: false,
    expandedLists: [],
    collapsedPhasesByFactory: {},
    history: [],
  };
}

function universeCameraFields(camera: Extract<Camera, { tab: 'universe' }>): {
  tab: TopTab;
  scale: UniverseScale;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  factoryId: string | null;
} {
  switch (camera.scale) {
    case 'all':
      return {
        tab: 'universe',
        scale: 'all',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null,
      };
    case 'galaxy':
      return {
        tab: 'universe',
        scale: 'galaxy',
        machineId: camera.machineId,
        systemId: null,
        planetId: null,
        factoryId: null,
      };
    case 'system':
      return {
        tab: 'universe',
        scale: 'system',
        machineId: camera.machineId,
        systemId: camera.systemId,
        planetId: null,
        factoryId: null,
      };
    case 'planet':
      return {
        tab: 'universe',
        scale: 'planet',
        machineId: camera.machineId,
        systemId: camera.systemId,
        planetId: camera.bodyId,
        factoryId: null,
      };
  }
}

/** Projects the discriminated `Camera` union into flat nullable fields for view renderers. */
export function selectionSubjectKey(selection: SelectionTarget): string {
  switch (selection.kind) {
    case 'none':
      return 'none';
    case 'machine':
      return `machine:${selection.machineId}`;
    case 'system':
      return `system:${selection.systemId}`;
    case 'body':
      return `body:${selection.bodyId}`;
    case 'exchange':
      return `exchange:${selection.exchangeId}`;
    case 'workstation':
      return `workstation:${selection.workstationId}`;
    case 'station':
      return `station:${selection.factoryId}:${selection.stationId}`;
    case 'unclassified':
      return `unclassified:${selection.factoryId}`;
    case 'decisions':
      return `decisions:${selection.factoryId}`;
    case 'card':
      return `card:${selection.factoryId}:${selection.cardId}`;
    case 'attention':
      return 'attention';
    case 'event':
      return `event:${selection.eventId}`;
  }
}

export function cameraFields(camera: Camera): {
  tab: TopTab;
  scale: UniverseScale;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  factoryId: string | null;
} {
  switch (camera.tab) {
    case 'universe':
      return universeCameraFields(camera);
    case 'factories':
      return {
        tab: 'factories',
        scale: 'all',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: camera.factoryId,
      };
    case 'agents':
      return {
        tab: 'agents',
        scale: 'all',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null,
      };
    case 'events':
      return {
        tab: 'events',
        scale: 'all',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null,
      };
  }
}

/** Resolves the effective collapsed phase set for `factory`, falling back to blueprint defaults. */
export function collapsedPhasesFor(state: NavState, factory: Factory | null): ReadonlySet<string> {
  if (factory === null) {
    return EMPTY_PHASE_SET;
  }
  const recorded = state.collapsedPhasesByFactory[factory.id];
  if (recorded !== undefined) {
    return new Set(recorded);
  }
  return defaultCollapsedPhases(factory);
}

/**
 * Resolves an Escape key press in strict priority order:
 * 1. Exit replay mode if active.
 * 2. Close the current inspector selection if open.
 * 3. Clear focused factory phase routes if active.
 * 4. Signal that the host overlay should close.
 */
export function resolveEscape(state: NavState): {
  nextState: NavState;
  shouldCloseOverlay: boolean;
} {
  if (state.replayEventId !== null) {
    const closingEvent = state.selection.kind === 'event';
    return {
      nextState: {
        ...state,
        replayEventId: null,
        selection: closingEvent ? { kind: 'none' } : state.selection,
        expandedLists: closingEvent
          ? state.expandedLists.filter((key) => !isInspectorExpandedKey(key))
          : state.expandedLists,
      },
      shouldCloseOverlay: false,
    };
  }
  if (state.selection.kind !== 'none') {
    return {
      nextState: {
        ...state,
        selection: { kind: 'none' },
        expandedLists: state.expandedLists.filter((key) => !isInspectorExpandedKey(key)),
      },
      shouldCloseOverlay: false,
    };
  }
  if (state.focusedPhaseId !== null) {
    return {
      nextState: { ...state, focusedPhaseId: null },
      shouldCloseOverlay: false,
    };
  }
  return {
    nextState: state,
    shouldCloseOverlay: true,
  };
}

export type RepeatClickKind = 'machine' | 'system' | 'body';

export interface PointerPoint {
  x: number;
  y: number;
}

export interface RepeatClickState {
  kind: RepeatClickKind;
  id: string;
  atMs: number;
  position: PointerPoint | null;
}

export interface RepeatClickOutcome {
  targetId: string;
  shouldZoom: boolean;
  nextState: RepeatClickState | null;
}

export const SAME_POSITION_CLICK_RADIUS_PX = 8;

/**
 * Resolves a click on a clickable machine, system, or body into selection or zoom.
 * A double click (`clickCount >= 2`) or a fast second click within `windowMs` always
 * targets the id captured by the first click, even if layout changed between clicks
 * (for example when opening the inspector resizes the canvas under the pointer).
 */
export function resolveRepeatClick(
  prev: RepeatClickState | null,
  kind: RepeatClickKind,
  clickedId: string,
  clickCount: number,
  nowMs: number,
  windowMs: number,
  position: PointerPoint | null = null,
): RepeatClickOutcome {
  const withinWindow =
    prev !== null && prev.kind === kind && nowMs - prev.atMs >= 0 && nowMs - prev.atMs <= windowMs;

  if (clickCount >= 2) {
    return {
      targetId: withinWindow ? prev.id : clickedId,
      shouldZoom: true,
      nextState: null,
    };
  }

  if (withinWindow && prev.id === clickedId) {
    return {
      targetId: prev.id,
      shouldZoom: true,
      nextState: null,
    };
  }

  return {
    targetId: clickedId,
    shouldZoom: false,
    nextState: { kind, id: clickedId, atMs: nowMs, position },
  };
}

/**
 * Event-time check for the second press of a double click landing at the same screen
 * position as the first click (within `radiusPx` and `windowMs`).
 * Runs at root `mouse_down` before any `on_click` fires, so a double click on a
 * right-side machine, system, or planet zooms the first click's target even when the
 * newly opened inspector now sits under the pointer, without firing inspector actions.
 */
export function matchSamePositionDoubleClick(
  prev: RepeatClickState | null,
  position: PointerPoint,
  nowMs: number,
  windowMs: number,
  radiusPx = SAME_POSITION_CLICK_RADIUS_PX,
): { kind: RepeatClickKind; targetId: string } | null {
  if (prev === null || prev.position === null) {
    return null;
  }
  const elapsed = nowMs - prev.atMs;
  if (elapsed < 0 || elapsed > windowMs) {
    return null;
  }
  const dx = position.x - prev.position.x;
  const dy = position.y - prev.position.y;
  if (dx * dx + dy * dy > radiusPx * radiusPx) {
    return null;
  }
  return { kind: prev.kind, targetId: prev.id };
}

/** Pure state transition function for all Spaces Plus navigation and view controls. */
export function navigate(
  state: NavState,
  action: NavAction,
  snapshot: SpacesPlusSnapshot,
  index: SnapshotIndex,
): NavState {
  const next = reduceNav(state, action, snapshot, index);
  if (next === state || action.type === 'back') return next;
  if (
    next.inspectorScrollIndex !== null &&
    selectionSubjectKey(next.selection) !== selectionSubjectKey(state.selection)
  ) {
    return { ...next, inspectorScrollIndex: null };
  }
  return next;
}

function reduceNav(
  state: NavState,
  action: NavAction,
  snapshot: SpacesPlusSnapshot,
  index: SnapshotIndex,
): NavState {
  switch (action.type) {
    case 'switch-tab': {
      if (state.camera.tab === action.tab) {
        return state;
      }
      return {
        ...state,
        camera: defaultCameraForTab(action.tab),
        selection: { kind: 'none' },
        inspectorScrollIndex: null,
        focusedPhaseId: null,
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'select-scan': {
      if (state.scan === action.scan) {
        return state;
      }
      return { ...state, scan: action.scan };
    }

    case 'back': {
      if (state.history.length === 0) {
        return state;
      }
      const prev = state.history[state.history.length - 1];
      if (prev === undefined) {
        return state;
      }
      return {
        ...state,
        camera: prev.camera,
        scan: prev.scan,
        selection: prev.selection,
        familyKey: prev.familyKey,
        laneFilter: prev.laneFilter,
        laneScrollAnchorId: prev.laneScrollAnchorId,
        inspectorScrollIndex: prev.inspectorScrollIndex,
        narrowFactoryBranch: prev.narrowFactoryBranch,
        focusedPhaseId: prev.focusedPhaseId,
        eventFilter: prev.eventFilter,
        collapsedPhasesByFactory: cloneCollapsedPhases(prev.collapsedPhasesByFactory),
        expandedLists: [],
        history: state.history.slice(0, -1),
      };
    }

    case 'crumb-universe': {
      return {
        ...state,
        camera: { tab: 'universe', scale: 'all' },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'crumb-machine': {
      return {
        ...state,
        camera: { tab: 'universe', scale: 'galaxy', machineId: action.machineId },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'crumb-system': {
      return {
        ...state,
        camera: {
          tab: 'universe',
          scale: 'system',
          machineId: index.systemById.get(action.systemId)?.machineId ?? null,
          systemId: action.systemId,
        },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'select-machine': {
      return {
        ...state,
        selection: { kind: 'machine', machineId: action.machineId },
      };
    }

    case 'zoom-machine': {
      return {
        ...state,
        camera: { tab: 'universe', scale: 'galaxy', machineId: action.machineId },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'select-system': {
      return {
        ...state,
        selection: { kind: 'system', systemId: action.systemId },
      };
    }

    case 'zoom-system': {
      const machineId =
        index.systemById.get(action.systemId)?.machineId ?? currentMachineId(state.camera);
      return {
        ...state,
        camera: {
          tab: 'universe',
          scale: 'system',
          machineId,
          systemId: action.systemId,
        },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'select-body': {
      return {
        ...state,
        selection: { kind: 'body', bodyId: action.bodyId },
      };
    }

    case 'zoom-body': {
      const body = index.bodyById.get(action.bodyId);
      const machineId = body?.machineId ?? currentMachineId(state.camera);
      const systemId = body?.systemId ?? currentSystemId(state.camera);
      return {
        ...state,
        camera: {
          tab: 'universe',
          scale: 'planet',
          machineId,
          systemId,
          bodyId: action.bodyId,
        },
        selection: { kind: 'body', bodyId: action.bodyId },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'step-peer': {
      if (state.camera.tab !== 'universe' || state.camera.scale !== 'planet') {
        return state;
      }
      const current = index.bodyById.get(state.camera.bodyId);
      if (current === undefined) {
        return state;
      }
      const peers =
        current.role === 'planet'
          ? (index.peersBySystem.get(current.systemId) ?? [])
          : current.parentId !== null
            ? (index.moonsByParent.get(current.parentId) ?? [])
            : [];
      if (peers.length <= 1) {
        return state;
      }
      const idx = peers.findIndex((peer) => peer.id === current.id);
      if (idx < 0) {
        return state;
      }
      const nextIdx = (idx + action.delta + peers.length) % peers.length;
      const next = peers[nextIdx];
      if (next === undefined) {
        return state;
      }
      return {
        ...state,
        camera: {
          tab: 'universe',
          scale: 'planet',
          machineId: next.machineId,
          systemId: next.systemId,
          bodyId: next.id,
        },
        selection: { kind: 'body', bodyId: next.id },
      };
    }

    case 'select-exchange': {
      return {
        ...state,
        selection: { kind: 'exchange', exchangeId: action.exchangeId },
      };
    }

    case 'select-workstation': {
      return {
        ...state,
        selection: { kind: 'workstation', workstationId: action.workstationId },
      };
    }

    case 'select-factory': {
      const sameFactory =
        state.camera.tab === 'factories' && state.camera.factoryId === action.factoryId;
      return {
        ...state,
        camera: { tab: 'factories', factoryId: action.factoryId },
        selection: { kind: 'none' },
        focusedPhaseId: sameFactory ? state.focusedPhaseId : null,
        laneScrollAnchorId: sameFactory ? state.laneScrollAnchorId : null,
      };
    }

    case 'select-station': {
      const sameStation =
        state.selection.kind === 'station' &&
        state.selection.factoryId === action.factoryId &&
        state.selection.stationId === action.stationId;
      const camera: Camera =
        state.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: action.factoryId }
          : state.camera;
      const targetStation = index.factoryIndexById
        .get(action.factoryId)
        ?.stationById.get(action.stationId);
      return {
        ...state,
        camera,
        narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
        focusedPhaseId: null,
        selection: { kind: 'station', factoryId: action.factoryId, stationId: action.stationId },
        laneScrollAnchorId: sameStation ? state.laneScrollAnchorId : null,
      };
    }

    case 'follow-station-exit': {
      const sameStation =
        state.selection.kind === 'station' &&
        state.selection.factoryId === action.factoryId &&
        state.selection.stationId === action.stationId;
      if (sameStation) {
        return state;
      }
      const camera: Camera =
        state.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: action.factoryId }
          : state.camera;
      const targetStation = index.factoryIndexById
        .get(action.factoryId)
        ?.stationById.get(action.stationId);
      return {
        ...state,
        camera,
        narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
        focusedPhaseId: null,
        selection: { kind: 'station', factoryId: action.factoryId, stationId: action.stationId },
        laneFilter: '',
        laneScrollAnchorId: null,
        history: pushHistory(state),
      };
    }

    case 'back-to-station': {
      const camera: Camera =
        state.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: action.factoryId }
          : state.camera;
      const targetStation = index.factoryIndexById
        .get(action.factoryId)
        ?.stationById.get(action.stationId);
      return {
        ...state,
        camera,
        narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
        focusedPhaseId: null,
        selection: { kind: 'station', factoryId: action.factoryId, stationId: action.stationId },
        laneScrollAnchorId: action.anchorCardId,
      };
    }

    case 'select-unclassified': {
      const sameUnclassified =
        state.selection.kind === 'unclassified' && state.selection.factoryId === action.factoryId;
      const camera: Camera =
        state.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: action.factoryId }
          : state.camera;
      return {
        ...state,
        camera,
        focusedPhaseId: null,
        selection: { kind: 'unclassified', factoryId: action.factoryId },
        laneScrollAnchorId: sameUnclassified ? state.laneScrollAnchorId : null,
      };
    }

    case 'select-card': {
      const camera: Camera =
        state.camera.tab === 'factories' && state.camera.factoryId === action.factoryId
          ? state.camera
          : { tab: 'factories', factoryId: action.factoryId };
      return {
        ...state,
        camera,
        focusedPhaseId: null,
        inspectorScrollIndex: null,
        selection: {
          kind: 'card',
          factoryId: action.factoryId,
          cardId: action.cardId,
          fromStationId: action.fromStationId,
        },
        history: pushHistory(state, action.cardId, action.sourceScrollIndex ?? null),
      };
    }

    case 'jump-to-card': {
      const factory = index.factoryById.get(action.factoryId);
      const factoryIndex = index.factoryIndexById.get(action.factoryId);
      const card = factoryIndex?.cardByKey.get(action.cardKey.trim().toLowerCase());
      if (factory === undefined || card === undefined) {
        return state;
      }
      return {
        ...state,
        camera: { tab: 'factories', factoryId: factory.id },
        inspectorScrollIndex: null,
        selection: {
          kind: 'card',
          factoryId: factory.id,
          cardId: card.id,
          fromStationId: null,
        },
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'toggle-phase': {
      const existing = state.collapsedPhasesByFactory[action.factoryId];
      let currentPhases: string[];
      if (existing !== undefined) {
        currentPhases = existing;
      } else {
        const factory = index.factoryById.get(action.factoryId);
        currentPhases = factory !== undefined ? [...defaultCollapsedPhases(factory)] : [];
      }
      const nextPhases = currentPhases.includes(action.phaseId)
        ? currentPhases.filter((id) => id !== action.phaseId)
        : [...currentPhases, action.phaseId];
      return {
        ...state,
        collapsedPhasesByFactory: {
          ...state.collapsedPhasesByFactory,
          [action.factoryId]: nextPhases,
        },
      };
    }

    case 'focus-phase': {
      const nextPhaseId = state.focusedPhaseId === action.phaseId ? null : action.phaseId;
      const camera: Camera =
        state.camera.tab === 'factories'
          ? { tab: 'factories', factoryId: action.factoryId }
          : state.camera;
      return {
        ...state,
        camera,
        focusedPhaseId: nextPhaseId,
        selection: { kind: 'none' },
        history: pushHistory(state),
      };
    }

    case 'select-factory-branch': {
      if (state.narrowFactoryBranch === action.branch) {
        return state;
      }
      return { ...state, narrowFactoryBranch: action.branch };
    }

    case 'set-lane-filter': {
      if (state.laneFilter === action.value) {
        return state;
      }
      return { ...state, laneFilter: action.value };
    }

    case 'toggle-family': {
      const normalized = action.familyKey.trim().toLowerCase();
      return {
        ...state,
        familyKey: state.familyKey === normalized ? null : normalized,
      };
    }

    case 'clear-family': {
      if (state.familyKey === null) {
        return state;
      }
      return { ...state, familyKey: null };
    }

    case 'open-needs-you': {
      if (state.selection.kind === 'attention') {
        return {
          ...state,
          selection: { kind: 'none' },
          expandedLists: state.expandedLists.filter((key) => key !== 'attention'),
        };
      }
      return {
        ...state,
        selection: { kind: 'attention' },
      };
    }

    case 'open-factory-decisions': {
      const fac = activeFactory(snapshot, index, currentFactoryId(state.camera));
      if (fac === null) {
        return state;
      }
      if (
        state.camera.tab === 'factories' &&
        state.selection.kind === 'decisions' &&
        state.selection.factoryId === fac.id
      ) {
        return {
          ...state,
          selection: { kind: 'none' },
        };
      }
      return {
        ...state,
        camera: { tab: 'factories', factoryId: fac.id },
        narrowFactoryBranch: 'decisions',
        focusedPhaseId: null,
        selection: { kind: 'decisions', factoryId: fac.id },
        laneScrollAnchorId: null,
        expandedLists: [],
        history: pushHistory(state),
      };
    }

    case 'select-event': {
      return {
        ...state,
        replayEventId: action.eventId,
        selection: { kind: 'event', eventId: action.eventId },
      };
    }

    case 'toggle-replay-event': {
      if (state.replayEventId === action.eventId) {
        return {
          ...state,
          replayEventId: null,
          selection: state.selection.kind === 'event' ? { kind: 'none' } : state.selection,
        };
      }
      return {
        ...state,
        replayEventId: action.eventId,
        selection: { kind: 'event', eventId: action.eventId },
      };
    }

    case 'return-to-live': {
      if (state.replayEventId === null) {
        return state;
      }
      return {
        ...state,
        replayEventId: null,
        selection: state.selection.kind === 'event' ? { kind: 'none' } : state.selection,
      };
    }

    case 'filter-event-kind': {
      if (state.eventFilter === action.kind) {
        return state;
      }
      return { ...state, eventFilter: action.kind };
    }

    case 'toggle-demo': {
      return {
        ...state,
        demoMode: !state.demoMode,
        camera: { tab: 'universe', scale: 'all' },
        selection: { kind: 'none' },
        familyKey: null,
        laneFilter: '',
        laneScrollAnchorId: null,
        inspectorScrollIndex: null,
        narrowFactoryBranch: 'delivery',
        focusedPhaseId: null,
        eventFilter: 'all',
        replayEventId: null,
        expandedLists: [],
        collapsedPhasesByFactory: {},
        history: [],
      };
    }

    case 'toggle-reduced-motion': {
      return { ...state, reducedMotion: !state.reducedMotion };
    }

    case 'toggle-expanded-list': {
      const expandedLists = state.expandedLists.includes(action.key)
        ? state.expandedLists.filter((key) => key !== action.key)
        : [...state.expandedLists, action.key];
      return { ...state, expandedLists };
    }

    case 'close-inspector': {
      const expandedLists = state.expandedLists.filter((key) => !isInspectorExpandedKey(key));
      const clearingEventInspection =
        state.selection.kind === 'event' && state.replayEventId !== null;
      if (
        state.selection.kind === 'none' &&
        expandedLists.length === state.expandedLists.length &&
        !clearingEventInspection
      ) {
        return state;
      }
      return {
        ...state,
        selection: { kind: 'none' },
        inspectorScrollIndex: null,
        replayEventId: clearingEventInspection ? null : state.replayEventId,
        expandedLists,
      };
    }
  }
}
