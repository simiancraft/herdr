/**
 * Pure navigation reducer for Simian Space.
 * Imports ONLY from `./state.ts`, `../factory/routes.ts`, `../select/`, and `../types.ts`;
 * zero `herdr`, `gpui-kit`, or `gpui-base` dependencies so `bun test` runs cleanly.
 */

import { stepStationExitStart } from '../factory/layout.ts';
import { defaultCollapsedPhases } from '../factory/routes.ts';
import { stepPeer } from '../select/planet-steps.ts';
import { activeFactory } from '../select/selection.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../types.ts';
import { resolveSettingsSection } from './settings.ts';
import type { Camera, NavAction, NavState } from './state.ts';
import {
  captureAttentionScrollAnchor,
  chosenAfterSteps,
  cloneCollapsedPhases,
  currentFactoryId,
  currentMachineId,
  currentSystemId,
  defaultCameraForTab,
  isInspectorExpandedKey,
  isListInspectorOpen,
  MAX_ATTENTION_ITEMS,
  pushHistory,
  readCollapsedPhases,
  resolveAttentionScrollRestore,
  selectionSubjectKey,
  systemFromTree,
} from './state.ts';

/** Pure state transition function for all Simian Space navigation and view controls. */
export function navigate(
  state: NavState,
  action: NavAction,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  const result = reduceNav(state, action, snapshot, index);
  const next =
    result.inspectedMoon && result.camera !== state.camera
      ? { ...result, inspectedMoon: undefined }
      : result;
  if (next === state) return next;
  const subjectChanged =
    selectionSubjectKey(next.selection) !== selectionSubjectKey(state.selection);
  if (!subjectChanged) return next;
  if (action.type === 'back') {
    return next.stationExitStart !== 0 ? { ...next, stationExitStart: 0 } : next;
  }
  if (next.inspectorScrollIndex !== null || next.stationExitStart !== 0) {
    return { ...next, inspectorScrollIndex: null, stationExitStart: 0 };
  }
  return next;
}

/** Keep the most recent live name and host, even when there was no new click. */
export function refreshInspectedMoon(state: NavState, index: SnapshotIndex): NavState {
  const seen = state.inspectedMoon;
  if (seen === undefined) return state;
  const camera = state.camera;
  if (camera.tab !== 'universe' || camera.scale !== 'planet' || !index.bodyById.has(camera.bodyId))
    return { ...state, inspectedMoon: undefined };
  const moon = index.bodyById.get(seen.id);
  if (!moon || (moon.label === seen.label && moon.machineId === seen.machineId)) return state;
  return { ...state, inspectedMoon: { id: moon.id, label: moon.label, machineId: moon.machineId } };
}

function reduceNav(
  state: NavState,
  action: NavAction,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  switch (action.type) {
    case 'switch-tab':
      if (action.tab === 'tree' && systemFromTree(state))
        return reduceBack({ ...state, selection: { kind: 'none' } }, snapshot, index);
      return reduceCameraAction(state, action, index);
    case 'select-settings-section':
    case 'select-scan':
    case 'crumb-universe':
    case 'crumb-machine':
    case 'crumb-system':
    case 'zoom-machine':
    case 'zoom-system':
      return reduceCameraAction(state, action, index);
    case 'zoom-body':
      return reduceZoomBody(state, action, snapshot, index);
    case 'step-peer':
      return reduceStepPeer(state, action, index);
    case 'back':
      return reduceBack(state, snapshot, index);
    case 'select-body': {
      if (state.camera.tab !== 'universe' || state.camera.scale !== 'planet')
        return reduceSelectionAction(state, action, snapshot, index);
      const root = state.camera.bodyId;
      if (action.bodyId === root)
        return state.inspectedMoon ? { ...state, inspectedMoon: undefined } : state;
      const moon = index.bodyById.get(action.bodyId);
      // The request above the rows can refer to a helper several levels down.
      if (
        moon &&
        (moon.parentId === root || index.helperSummaryByBody.get(root)?.blocked.includes(moon))
      ) {
        return {
          ...state,
          inspectedMoon: { id: moon.id, label: moon.label, machineId: moon.machineId },
        };
      }
      return reduceZoomBody(state, { type: 'zoom-body', bodyId: action.bodyId }, snapshot, index);
    }
    case 'select-machine':
    case 'select-system':
    case 'select-exchange':
    case 'select-workstation':
    case 'open-needs-you':
    case 'open-factory-decisions':
    case 'toggle-expanded-list':
    case 'close-inspector':
      return reduceSelectionAction(state, action, snapshot, index);
    case 'select-factory':
    case 'select-station':
    case 'follow-station-exit':
    case 'back-to-station':
    case 'select-unclassified':
    case 'select-card':
    case 'jump-to-card':
      return reduceFactorySelectionAction(state, action, index);
    case 'toggle-phase':
    case 'focus-phase':
    case 'select-factory-branch':
    case 'set-lane-filter':
    case 'toggle-family':
    case 'clear-family':
    case 'step-station-exits':
      return reduceFactoryControlAction(state, action, index);
    case 'select-event':
    case 'toggle-replay-event':
    case 'return-to-live':
    case 'filter-event-kind':
    case 'toggle-demo':
    case 'toggle-reduced-motion':
      return reduceReplayAndModeAction(state, action);
  }
}

type CameraAction = Extract<
  NavAction,
  {
    type:
      | 'switch-tab'
      | 'select-settings-section'
      | 'select-scan'
      | 'crumb-universe'
      | 'crumb-machine'
      | 'crumb-system'
      | 'zoom-machine'
      | 'zoom-system';
  }
>;

function reduceCameraAction(state: NavState, action: CameraAction, index: SnapshotIndex): NavState {
  switch (action.type) {
    case 'switch-tab': {
      if (
        state.camera.tab === action.tab &&
        !(state.camera.tab === 'universe' && state.camera.scale !== 'all')
      ) {
        if (state.camera.tab !== 'factories' || state.camera.factoryId === null) return state;
        return {
          ...state,
          camera: { tab: 'factories', factoryId: null },
          selection: { kind: 'none' },
          focusedPhaseId: null,
          familyKey: null,
          laneFilter: '',
          laneScrollAnchorId: null,
          history:
            state.history.at(-1)?.camera.tab === 'factories'
              ? state.history.slice(0, -1)
              : state.history,
        };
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
    case 'select-settings-section': {
      const targetSection = resolveSettingsSection(action.section);
      if (state.camera.tab === 'settings' && state.camera.section === targetSection) {
        return state;
      }
      return {
        ...state,
        camera: { tab: 'settings', section: targetSection },
        selection: { kind: 'none' },
        inspectorScrollIndex: null,
        focusedPhaseId: null,
        expandedLists: [],
        history: pushHistory(state),
      };
    }
    case 'select-scan':
      // A second press on the same one takes it off.
      if (state.scan === action.scan)
        return state.scan === 'activity' ? state : { ...state, scan: 'activity' };
      return { ...state, scan: action.scan };
    case 'crumb-universe':
      return {
        ...state,
        camera: { tab: 'universe', scale: 'all' },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    case 'crumb-machine':
    case 'zoom-machine':
      return {
        ...state,
        camera: { tab: 'universe', scale: 'galaxy', machineId: action.machineId },
        selection: { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    case 'crumb-system':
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
    case 'zoom-system': {
      const id =
        action.bodyId ??
        (state.camera.tab === 'tree' && state.selection.kind === 'body'
          ? state.selection.bodyId
          : undefined);
      const agent = id ? index.bodyById.get(id) : undefined;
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
        selection:
          agent?.systemId === action.systemId
            ? { kind: 'body', bodyId: agent.id }
            : { kind: 'none' },
        expandedLists: [],
        history: pushHistory(state),
      };
    }
  }
}

function reduceZoomBody(
  state: NavState,
  action: Extract<NavAction, { type: 'zoom-body' }>,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  const body = index.bodyById.get(action.bodyId);
  const systemId = body?.systemId ?? currentSystemId(state.camera);
  const machineId =
    body?.placedMachineId ??
    (systemId !== null ? index.systemById.get(systemId)?.machineId : undefined) ??
    currentMachineId(state.camera);
  const attentionExpanded = state.expandedLists.includes('attention');
  const attentionVisibleCount = attentionExpanded
    ? snapshot.attentionQueue.length
    : Math.min(snapshot.attentionQueue.length, MAX_ATTENTION_ITEMS);
  const attentionAnchor =
    state.selection.kind === 'attention'
      ? (action.attentionScrollAnchor ??
        captureAttentionScrollAnchor(
          snapshot.attentionQueue.map((item) => item.address),
          snapshot.attentionQueue.find((item) => item.bodyId === action.bodyId)?.address ?? null,
          null,
          attentionVisibleCount,
          attentionExpanded,
        ))
      : null;
  return {
    ...state,
    camera: {
      tab: 'universe',
      scale: 'planet',
      machineId,
      systemId,
      bodyId: action.bodyId,
    },
    // The screen itself says what the detail column would.
    selection: { kind: 'none' },
    expandedLists: [],
    history: pushHistory(state, undefined, undefined, attentionAnchor, action.bodyId),
  };
}

function reduceStepPeer(
  state: NavState,
  action: Extract<NavAction, { type: 'step-peer' }>,
  index: SnapshotIndex,
): NavState {
  if (state.camera.tab !== 'universe' || state.camera.scale !== 'planet') return state;
  const next = stepPeer(index, state.camera.bodyId, action.delta);
  if (next === null) return state;
  return {
    ...state,
    camera: {
      tab: 'universe',
      scale: 'planet',
      machineId: next.placedMachineId,
      systemId: next.systemId,
      bodyId: next.id,
    },
    selection: { kind: 'none' },
  };
}

function reduceBack(
  state: NavState,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  // In Agents, Events, and Needs you, Back first closes the list-opened inspector
  // (keeping the list view and its scroll) before popping prior tab/camera history.
  if (isListInspectorOpen(state)) {
    const expandedLists = state.expandedLists.filter((key) => !isInspectorExpandedKey(key));
    const clearingEventInspection =
      state.selection.kind === 'event' && state.replayEventId !== null;
    return {
      ...state,
      selection: { kind: 'none' },
      inspectorScrollIndex: null,
      replayEventId: clearingEventInspection ? null : state.replayEventId,
      expandedLists,
    };
  }
  const prev = state.history[state.history.length - 1];
  if (prev === undefined) return state;

  const restored = chosenAfterSteps(state, prev.selection);
  const body = restored.kind === 'body' ? index.bodyById.get(restored.bodyId) : undefined;
  // The place in the side panel belongs to the agent that was chosen.
  let inspectorScrollIndex = restored === prev.selection ? prev.inspectorScrollIndex : null;
  let expandedLists: string[] = [];
  if (prev.selection.kind === 'attention' && prev.attentionScrollAnchor !== null) {
    const restore = resolveAttentionScrollRestore(
      prev.attentionScrollAnchor,
      snapshot.attentionQueue.map((item) => item.address),
    );
    inspectorScrollIndex = restore !== null ? restore.childIndex : 0;
    if (restore?.expandAttention) {
      expandedLists = ['attention'];
    }
  }
  return {
    ...state,
    camera: prev.camera,
    scan: prev.scan,
    selection:
      prev.camera.tab === 'tree' &&
      restored.kind === 'body' &&
      !(body && index.systemById.has(body.systemId))
        ? { kind: 'none' }
        : restored,
    familyKey: prev.familyKey,
    laneFilter: prev.laneFilter,
    laneScrollAnchorId: prev.laneScrollAnchorId,
    inspectorScrollIndex,
    narrowFactoryBranch: prev.narrowFactoryBranch,
    focusedPhaseId: prev.focusedPhaseId,
    eventFilter: prev.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(prev.collapsedPhasesByFactory),
    expandedLists,
    history: state.history.slice(0, -1),
  };
}

type SelectionAction = Extract<
  NavAction,
  {
    type:
      | 'select-machine'
      | 'select-system'
      | 'select-body'
      | 'select-exchange'
      | 'select-workstation'
      | 'open-needs-you'
      | 'open-factory-decisions'
      | 'toggle-expanded-list'
      | 'close-inspector';
  }
>;

function reduceSelectionAction(
  state: NavState,
  action: SelectionAction,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  switch (action.type) {
    case 'select-machine':
      return { ...state, selection: { kind: 'machine', machineId: action.machineId } };
    case 'select-system':
      return { ...state, selection: { kind: 'system', systemId: action.systemId } };
    case 'select-body':
      return { ...state, selection: { kind: 'body', bodyId: action.bodyId } };
    case 'select-exchange':
      return { ...state, selection: { kind: 'exchange', exchangeId: action.exchangeId } };
    case 'select-workstation':
      return { ...state, selection: { kind: 'workstation', workstationId: action.workstationId } };
    case 'open-needs-you': {
      if (state.selection.kind === 'attention') {
        return {
          ...state,
          selection: { kind: 'none' },
          expandedLists: state.expandedLists.filter((key) => key !== 'attention'),
        };
      }
      return { ...state, selection: { kind: 'attention' } };
    }
    case 'open-factory-decisions': {
      const active = activeFactory(snapshot, index, currentFactoryId(state.camera));
      if (active === null && snapshot.factories.length > 1) {
        return {
          ...state,
          camera: { tab: 'factories', factoryId: null },
          selection: { kind: 'none' },
          history: pushHistory(state),
        };
      }
      const fac = active ?? snapshot.factories[0] ?? null;
      if (fac === null) return state;
      if (
        state.camera.tab === 'factories' &&
        state.selection.kind === 'decisions' &&
        state.selection.factoryId === fac.id
      ) {
        return { ...state, selection: { kind: 'none' } };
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

type FactorySelectionAction = Extract<
  NavAction,
  {
    type:
      | 'select-factory'
      | 'select-station'
      | 'follow-station-exit'
      | 'back-to-station'
      | 'select-unclassified'
      | 'select-card'
      | 'jump-to-card';
  }
>;

function reduceFactorySelectionAction(
  state: NavState,
  action: FactorySelectionAction,
  index: SnapshotIndex,
): NavState {
  switch (action.type) {
    case 'select-factory': {
      if (!index.factoryById.has(action.factoryId)) return state;
      const sameFactory =
        state.camera.tab === 'factories' && state.camera.factoryId === action.factoryId;
      return {
        ...state,
        camera: { tab: 'factories', factoryId: action.factoryId },
        selection: { kind: 'none' },
        history: isFactoryListing(state.camera) ? pushHistory(state) : state.history,
        familyKey: sameFactory ? state.familyKey : null,
        laneFilter: sameFactory ? state.laneFilter : '',
        narrowFactoryBranch: sameFactory ? state.narrowFactoryBranch : 'delivery',
        expandedLists: [],
        focusedPhaseId: sameFactory ? state.focusedPhaseId : null,
        laneScrollAnchorId: sameFactory ? state.laneScrollAnchorId : null,
      };
    }
    case 'select-station':
      return reduceStationTarget(state, action.factoryId, action.stationId, index, 'select');
    case 'follow-station-exit':
      return reduceStationTarget(state, action.factoryId, action.stationId, index, 'follow-exit');
    case 'back-to-station':
      return reduceStationTarget(
        state,
        action.factoryId,
        action.stationId,
        index,
        'back',
        action.anchorCardId,
      );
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
      if (factory === undefined || card === undefined) return state;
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
  }
}

function reduceStationTarget(
  state: NavState,
  factoryId: string,
  stationId: string,
  index: SnapshotIndex,
  mode: 'select' | 'follow-exit' | 'back',
  anchorCardId?: string,
): NavState {
  const sameStation =
    state.selection.kind === 'station' &&
    state.selection.factoryId === factoryId &&
    state.selection.stationId === stationId;
  if (mode === 'follow-exit' && sameStation) return state;

  const camera: Camera =
    state.camera.tab === 'factories' ? { tab: 'factories', factoryId } : state.camera;
  const targetStation = index.factoryIndexById.get(factoryId)?.stationById.get(stationId);
  const base: NavState = {
    ...state,
    camera,
    narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
    focusedPhaseId: null,
    selection: { kind: 'station', factoryId, stationId },
  };
  if (mode === 'follow-exit') {
    return {
      ...base,
      laneFilter: '',
      laneScrollAnchorId: null,
      history: pushHistory(state),
    };
  }
  if (mode === 'back') {
    return {
      ...base,
      laneScrollAnchorId: anchorCardId ?? null,
    };
  }
  return {
    ...base,
    laneScrollAnchorId: sameStation ? state.laneScrollAnchorId : null,
  };
}

type FactoryControlAction = Extract<
  NavAction,
  {
    type:
      | 'toggle-phase'
      | 'focus-phase'
      | 'select-factory-branch'
      | 'set-lane-filter'
      | 'toggle-family'
      | 'clear-family'
      | 'step-station-exits';
  }
>;

function reduceFactoryControlAction(
  state: NavState,
  action: FactoryControlAction,
  index: SnapshotIndex,
): NavState {
  switch (action.type) {
    case 'toggle-phase': {
      const existing = readCollapsedPhases(state.collapsedPhasesByFactory, action.factoryId);
      let currentPhases: string[];
      if (existing !== undefined) {
        currentPhases = [...existing];
      } else {
        const factory = index.factoryById.get(action.factoryId);
        currentPhases = factory !== undefined ? [...defaultCollapsedPhases(factory)] : [];
      }
      const nextPhases = currentPhases.includes(action.phaseId)
        ? currentPhases.filter((id) => id !== action.phaseId)
        : [...currentPhases, action.phaseId];
      const nextByFactory = cloneCollapsedPhases(state.collapsedPhasesByFactory);
      Object.defineProperty(nextByFactory, action.factoryId, {
        value: nextPhases,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      return { ...state, collapsedPhasesByFactory: nextByFactory };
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
    case 'select-factory-branch':
      return state.narrowFactoryBranch === action.branch
        ? state
        : { ...state, narrowFactoryBranch: action.branch };
    case 'set-lane-filter':
      return state.laneFilter === action.value ? state : { ...state, laneFilter: action.value };
    case 'toggle-family': {
      const normalized = action.familyKey.trim().toLowerCase();
      return { ...state, familyKey: state.familyKey === normalized ? null : normalized };
    }
    case 'clear-family':
      return state.familyKey === null ? state : { ...state, familyKey: null };
    case 'step-station-exits': {
      if (state.selection.kind !== 'station') return state;
      const nextStart = stepStationExitStart(
        state.stationExitStart,
        action.direction,
        action.step,
        action.visibleCount,
        action.totalExits,
      );
      return nextStart === state.stationExitStart
        ? state
        : { ...state, stationExitStart: nextStart };
    }
  }
}

type ReplayAndModeAction = Extract<
  NavAction,
  {
    type:
      | 'select-event'
      | 'toggle-replay-event'
      | 'return-to-live'
      | 'filter-event-kind'
      | 'toggle-demo'
      | 'toggle-reduced-motion';
  }
>;

function reduceReplayAndModeAction(state: NavState, action: ReplayAndModeAction): NavState {
  switch (action.type) {
    case 'select-event':
      return {
        ...state,
        replayEventId: action.eventId,
        selection: { kind: 'event', eventId: action.eventId },
      };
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
      if (state.replayEventId === null) return state;
      return {
        ...state,
        replayEventId: null,
        selection: state.selection.kind === 'event' ? { kind: 'none' } : state.selection,
      };
    }
    case 'filter-event-kind':
      return state.eventFilter === action.kind ? state : { ...state, eventFilter: action.kind };
    case 'toggle-demo':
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
    case 'toggle-reduced-motion':
      return { ...state, reducedMotion: !state.reducedMotion };
  }
}

// Places that list factories and stay the place to come back to after opening one.
function isFactoryListing(camera: NavState['camera']): boolean {
  return camera.tab === 'events' || (camera.tab === 'factories' && camera.factoryId === null);
}
