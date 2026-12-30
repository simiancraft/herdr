/**
 * Pure navigation state, camera projections, history helpers, and Escape resolution.
 * Imports ONLY from `../types.ts` and `../factory/routes.ts`; zero
 * `herdr`, `gpui-kit`, or `gpui-base` dependencies so `bun test` runs cleanly.
 */

import { defaultCollapsedPhases } from '../factory/routes.ts';
import type {
  EventFilter,
  Factory,
  FactoryColumn,
  ScanMode,
  SelectionTarget,
  TopTab,
  UniverseScale,
} from '../types.ts';

const MAX_HISTORY_ENTRIES = 40;
export const MAX_ATTENTION_ITEMS = 12;
const ATTENTION_INTRO_OVERHEAD_PX = 74;
const EMPTY_PHASE_SET: ReadonlySet<string> = new Set();

export interface AttentionScrollAnchor {
  /** First visible request's address when leaving Needs you. */
  readonly anchorAddress: string;
  /** Snapshot of request addresses in queue order when leaving Needs you. */
  readonly previousAddresses: readonly string[];
}

interface ScrollMetrics {
  readonly offsetY: number;
  readonly contentHeight: number;
  readonly viewportHeight: number;
}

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
  attentionScrollAnchor: AttentionScrollAnchor | null;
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
  | {
      type: 'zoom-body';
      bodyId: string;
      attentionScrollAnchor?: AttentionScrollAnchor | null;
    }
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

export function cloneCollapsedPhases(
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
  attentionScrollAnchorOverride?: AttentionScrollAnchor | null,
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
    attentionScrollAnchor:
      attentionScrollAnchorOverride !== undefined ? attentionScrollAnchorOverride : null,
    narrowFactoryBranch: state.narrowFactoryBranch,
    focusedPhaseId: state.focusedPhaseId,
    eventFilter: state.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(state.collapsedPhasesByFactory),
  };
}

export function pushHistory(
  state: NavState,
  laneScrollAnchorOverride?: string | null,
  inspectorScrollIndexOverride?: number | null,
  attentionScrollAnchorOverride?: AttentionScrollAnchor | null,
): NavHistoryEntry[] {
  const next = [
    ...state.history,
    makeHistoryEntry(
      state,
      laneScrollAnchorOverride,
      inspectorScrollIndexOverride,
      attentionScrollAnchorOverride,
    ),
  ];
  if (next.length > MAX_HISTORY_ENTRIES) {
    return next.slice(next.length - MAX_HISTORY_ENTRIES);
  }
  return next;
}

/**
 * Captures the first visible request's address in Needs you when leaving to inspect a request.
 * Uses measured scroll geometry (`offsetY`, `contentHeight`) when available (`contentHeight > 0`),
 * clamped to `<= clickedIndex` since the clicked card is visible; falls back to the clicked
 * request's address when scroll geometry is unavailable (e.g. before layout).
 */
export function captureAttentionScrollAnchor(
  addresses: readonly string[],
  clickedAddress: string | null,
  scroll: ScrollMetrics | null,
  visibleCount?: number,
): AttentionScrollAnchor | null {
  if (addresses.length === 0) return null;
  const renderedCount = Math.min(
    addresses.length,
    Math.max(1, visibleCount !== undefined ? Math.floor(visibleCount) : addresses.length),
  );
  const clickedIdx = clickedAddress !== null ? addresses.indexOf(clickedAddress) : -1;
  let anchorIdx = Math.max(clickedIdx, 0);

  if (scroll !== null && scroll.contentHeight > 0 && Number.isFinite(scroll.offsetY)) {
    const listHeight = Math.max(1, scroll.contentHeight - ATTENTION_INTRO_OVERHEAD_PX);
    const avgCardHeight = listHeight / renderedCount;
    const scrolledPastIntro = Math.max(0, scroll.offsetY - ATTENTION_INTRO_OVERHEAD_PX);
    const estimatedFirst = Math.min(
      renderedCount - 1,
      Math.max(0, Math.floor((scrolledPastIntro + avgCardHeight * 0.25) / avgCardHeight)),
    );
    anchorIdx = clickedIdx >= 0 ? Math.min(estimatedFirst, clickedIdx) : estimatedFirst;
  }

  const anchorAddress = addresses[anchorIdx];
  if (anchorAddress === undefined) return null;
  return {
    anchorAddress,
    previousAddresses: [...addresses],
  };
}

/**
 * Resolves the target item index in `currentAddresses` for a saved Needs you anchor (P2):
 * 1. If the anchored address survives, returns its current index (new arrivals never displace it).
 * 2. If it cleared, returns the next surviving address in `anchor.previousAddresses` order.
 * 3. If nothing after it survived (it was at the end), returns the nearest preceding survivor.
 * 4. If no address from the previous queue survived (or current queue is empty), returns `null`.
 */
export function resolveAttentionAnchorIndex(
  anchor: AttentionScrollAnchor | null,
  currentAddresses: readonly string[],
): number | null {
  if (anchor === null || currentAddresses.length === 0) return null;
  const currentIndexByAddress = new Map<string, number>();
  for (let i = 0; i < currentAddresses.length; i += 1) {
    const addr = currentAddresses[i];
    if (addr !== undefined && !currentIndexByAddress.has(addr)) {
      currentIndexByAddress.set(addr, i);
    }
  }

  const direct = currentIndexByAddress.get(anchor.anchorAddress);
  if (direct !== undefined) return direct;

  const anchorPrevIdx = anchor.previousAddresses.indexOf(anchor.anchorAddress);
  if (anchorPrevIdx < 0) return null;

  for (let i = anchorPrevIdx + 1; i < anchor.previousAddresses.length; i += 1) {
    const candidate = anchor.previousAddresses[i];
    if (candidate === undefined) continue;
    const found = currentIndexByAddress.get(candidate);
    if (found !== undefined) return found;
  }

  for (let i = anchorPrevIdx - 1; i >= 0; i -= 1) {
    const candidate = anchor.previousAddresses[i];
    if (candidate === undefined) continue;
    const found = currentIndexByAddress.get(candidate);
    if (found !== undefined) return found;
  }

  return null;
}

/** Maps a 0-based Needs you request index to its direct child index in `#inspector-body-scroll`. */
export function attentionCardChildIndex(itemIndex: number): number {
  return itemIndex <= 0 ? 0 : itemIndex + 1;
}

/**
 * Unified Back rule for list-opened inspectors (P3):
 * True when Back should first close the inspector opened in the current list view (keeping
 * the list and its scroll position) before navigating back through prior tabs:
 * - Agents tab with a selected agent row inspector
 * - Events tab with a selected event row inspector
 * - Needs you list inspector itself (after Back returns from an inspected request, a second
 *   Back closes Needs you before leaving the current tab)
 */
export function isListInspectorOpen(state: Pick<NavState, 'camera' | 'selection'>): boolean {
  if (state.camera.tab === 'agents' && state.selection.kind === 'body') return true;
  if (state.camera.tab === 'events' && state.selection.kind === 'event') return true;
  if (state.selection.kind === 'attention') return true;
  return false;
}

/** True whenever Back (button or Backspace) has a list inspector to close or history to pop. */
export function canNavigateBack(
  state: Pick<NavState, 'camera' | 'selection' | 'history'>,
): boolean {
  return isListInspectorOpen(state) || state.history.length > 0;
}

export function defaultCameraForTab(tab: TopTab): Camera {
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

export function currentMachineId(camera: Camera): string | null {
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

export function currentSystemId(camera: Camera): string | null {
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

export function currentFactoryId(camera: Camera): string | null {
  return camera.tab === 'factories' ? camera.factoryId : null;
}

export function isInspectorExpandedKey(key: string): boolean {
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
