/**
 * Pure navigation reducer for Simian Space.
 * Imports ONLY from `./state.ts`, `../factory/routes.ts`, `../select/`, and `../types.ts`;
 * zero `herdr`, `gpui-kit`, or `gpui-base` dependencies so `bun test` runs cleanly.
 */

import { stepStationExitStart } from '../factory/layout.ts';
import { defaultCollapsedPhases } from '../factory/routes.ts';
import { activeFactory } from '../select/selection.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../types.ts';
import type { Camera, NavAction, NavState } from './state.ts';
import {
  captureAttentionScrollAnchor,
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
} from './state.ts';

/** Pure state transition function for all Simian Space navigation and view controls. */
export function navigate(
  state: NavState,
  action: NavAction,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): NavState {
  const next = reduceNav(state, action, snapshot, index);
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

function reduceNav(
  state: NavState,
  action: NavAction,
  snapshot: SimianSpaceSnapshot,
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
      // P3: In Agents, Events, and Needs you, Back first closes the list-opened inspector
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
      if (state.history.length === 0) {
        return state;
      }
      const prev = state.history[state.history.length - 1];
      if (prev === undefined) {
        return state;
      }
      let inspectorScrollIndex = prev.inspectorScrollIndex;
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
        selection: prev.selection,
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
              snapshot.attentionQueue.find((item) => item.bodyId === action.bodyId)?.address ??
                null,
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
        selection: { kind: 'body', bodyId: action.bodyId },
        expandedLists: [],
        history: pushHistory(state, undefined, undefined, attentionAnchor),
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
      const nextMachineId = next.placedMachineId;
      return {
        ...state,
        camera: {
          tab: 'universe',
          scale: 'planet',
          machineId: nextMachineId,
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
      return {
        ...state,
        collapsedPhasesByFactory: nextByFactory,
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

    case 'step-station-exits': {
      if (state.selection.kind !== 'station') {
        return state;
      }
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
