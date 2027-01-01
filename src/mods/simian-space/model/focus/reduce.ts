/**
 * Pure keyboard focus reducer for Simian Space.
 * Handles Tab / Shift+Tab, 1D/2D arrow traversal, Home / End, PageUp / PageDown,
 * guarded activation, Escape-hint dismissal, pointer adoption, and survivor reconciliation.
 *
 * Uses `ReadonlyMap` everywhere (never `Record<string, ...>` indexed by outside IDs).
 * Imports ONLY from `./types.ts` and `../types.ts`.
 */

import type { TopTab } from '../types.ts';
import type {
  FocusAction,
  FocusEffect,
  FocusMember,
  FocusMemberId,
  FocusPath,
  FocusReduceResult,
  FocusState,
  FocusStop,
  FocusStopId,
} from './types.ts';

export function createInitialFocusState(options: {
  readonly isOverlay: boolean;
  readonly initialTab: TopTab;
}): FocusState {
  if (!options.isOverlay) {
    return {
      visible: false,
      activeStopId: null,
      activeMemberId: null,
      rememberedByStop: new Map(),
      lastOrderByStop: new Map(),
      invokerStack: [],
      hintDismissedFor: null,
      displaced: false,
    };
  }
  const initialId = `nav-${options.initialTab}`;
  const remembered = new Map<FocusStopId, FocusMemberId>([['shell:tabs', initialId]]);
  return {
    visible: true,
    activeStopId: 'shell:tabs',
    activeMemberId: initialId,
    rememberedByStop: remembered,
    lastOrderByStop: new Map(),
    invokerStack: [],
    // The mark stands ready for the keys; nobody has asked yet what the destination is.
    hintDismissedFor: initialId,
    displaced: false,
  };
}

/** Returns the focus hint string to display above the footer, or null if hidden/dismissed/empty. */
export function resolveVisibleFocusHint(state: FocusState, path: FocusPath): string | null {
  if (!state.visible) return null;
  const active = resolveActiveFocusMember(state, path);
  if (active === null) return null;
  if (active.member.hint === null || active.member.hint.length === 0) return null;
  if (state.hintDismissedFor === active.member.id) return null;
  return active.member.hint;
}

/**
 * Reconciles `state` against a freshly built `path` after a refresh, filter change, or navigation.
 * Preserves exact active member ID when still present; otherwise picks next survivor -> previous
 * survivor -> first valid stop. Never mutates `visible`.
 */
export function reconcileFocus(state: FocusState, path: FocusPath): FocusState {
  if (path.stops.length === 0) {
    if (state.activeStopId === null && state.activeMemberId === null) return state;
    return {
      ...state,
      activeStopId: null,
      activeMemberId: null,
      hintDismissedFor: null,
    };
  }

  if (state.activeStopId === null) {
    return withSnapshotOrders(state, path);
  }

  const currentStop = findStop(path, state.activeStopId);
  if (currentStop !== null && currentStop.members.length > 0) {
    if (state.activeMemberId !== null && findMember(currentStop, state.activeMemberId) !== null) {
      return withSnapshotOrders(state, path);
    }
    const survivor =
      state.activeMemberId !== null
        ? pickSurvivor(
            currentStop.members,
            state.activeMemberId,
            state.lastOrderByStop.get(currentStop.id),
          )
        : (currentStop.members[0] ?? null);
    if (survivor !== null) {
      return focusOn(state, currentStop, survivor, path, { visible: state.visible }).state;
    }
  }

  // The stop is gone. On a planet's own screen the keys stay there, as when its agent ends; else
  // the first stop of the window takes them.
  const open = path.stops.filter((s) => s.members.length > 0);
  const fallbackStop =
    (state.activeStopId.startsWith('shell:')
      ? undefined
      : open.find(({ id }) => id.startsWith('planet:'))) ??
    open[0] ??
    null;
  if (fallbackStop === null) return state;
  const fallbackMember = resolveMemberForStop(state, fallbackStop);
  if (fallbackMember === null) return state;
  return focusOn(state, fallbackStop, fallbackMember, path, { visible: state.visible }).state;
}

export function reduceFocus(
  rawState: FocusState,
  action: FocusAction,
  path: FocusPath,
): FocusReduceResult {
  const nonEmptyStops = path.stops.filter((s) => s.members.length > 0);

  switch (action.type) {
    case 'hide-mark':
      return {
        state: rawState.visible
          ? { ...rawState, visible: false, hintDismissedFor: null }
          : rawState,
        effect: { kind: 'none' },
      };
    case 'pointer-adopt':
      return reducePointerAdopt(rawState, action, path);
    case 'sync-tab':
      return reduceSyncTab(rawState, action, path);
    case 'enter-modal':
      return reduceEnterModal(rawState, action, path);
    case 'exit-modal':
      return reduceExitModal(rawState, action, path);
    case 'focus-stop': {
      const stop = findStop(path, action.stopId);
      const member = stop !== null ? resolveMemberForStop(rawState, stop) : null;
      if (stop !== null && member !== null) {
        return focusOn(rawState, stop, member, path, { visible: true, reveal: true });
      }
      return { state: rawState, effect: { kind: 'none' } };
    }
    case 'reconcile':
      return { state: reconcileFocus(rawState, path), effect: { kind: 'none' } };
    case 'enter-keyboard': {
      // The mark only becomes visible; what the next Enter would do has not been chosen yet.
      const { state, effect } = enterKeyboardState(
        rawState,
        action.defaultTab,
        path,
        nonEmptyStops,
      );
      return { state: { ...state, displaced: rawState.displaced }, effect };
    }
    case 'tab-next':
    case 'tab-prev':
      return reduceTabMove(rawState, action, path, nonEmptyStops);
    case 'arrow':
      return reduceArrowMove(rawState, action, path, nonEmptyStops);
    case 'home':
    case 'end':
      return reduceBoundaryMove(rawState, action, path, nonEmptyStops);
    case 'page':
      return reducePageMove(rawState, action, path, nonEmptyStops);
    case 'activate':
      return reduceActivate(rawState, action, path);
    case 'escape-hint':
      return reduceEscapeHint(rawState, path);
  }
}

// ---------------------------------------------------------------------------
// Action reducers
// ---------------------------------------------------------------------------

function reducePointerAdopt(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'pointer-adopt' }>,
  path: FocusPath,
): FocusReduceResult {
  const stop = findStop(path, action.stopId);
  if (stop === null) {
    return {
      state: { ...rawState, visible: false, hintDismissedFor: null },
      effect: { kind: 'none' },
    };
  }
  const member = findMember(stop, action.memberId);
  if (member === null) {
    return {
      state: { ...rawState, visible: false, hintDismissedFor: null },
      effect: { kind: 'none' },
    };
  }
  return focusOn(rawState, stop, member, path, { visible: false });
}

function reduceSyncTab(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'sync-tab' }>,
  path: FocusPath,
): FocusReduceResult {
  const tabsStop = findStop(path, 'shell:tabs');
  if (tabsStop === null) return { state: rawState, effect: { kind: 'none' } };
  const tabMember = findMember(tabsStop, `nav-${action.tab}`);
  if (tabMember === null) return { state: rawState, effect: { kind: 'none' } };
  const nextRemembered = new Map(rawState.rememberedByStop);
  nextRemembered.set('shell:tabs', tabMember.id);
  if (rawState.activeStopId === 'shell:tabs') {
    return focusOn({ ...rawState, rememberedByStop: nextRemembered }, tabsStop, tabMember, path, {
      visible: rawState.visible,
    });
  }
  return {
    state: withSnapshotOrders({ ...rawState, rememberedByStop: nextRemembered }, path),
    effect: { kind: 'none' },
  };
}

function reduceEnterModal(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'enter-modal' }>,
  path: FocusPath,
): FocusReduceResult {
  const nextStack = [...rawState.invokerStack, action.invoker];
  const stop = findStop(path, action.initialStopId);
  const member = stop !== null ? findMember(stop, action.initialMemberId) : null;
  if (stop !== null && member !== null) {
    return focusOn({ ...rawState, invokerStack: nextStack }, stop, member, path, {
      visible: action.visible,
    });
  }
  return {
    state: withSnapshotOrders(
      {
        ...rawState,
        invokerStack: nextStack,
        visible: action.visible,
        activeStopId: action.initialStopId,
        activeMemberId: action.initialMemberId,
        hintDismissedFor: null,
      },
      path,
    ),
    effect: { kind: 'none' },
  };
}

function reduceExitModal(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'exit-modal' }>,
  path: FocusPath,
): FocusReduceResult {
  const invoker = rawState.invokerStack[rawState.invokerStack.length - 1] ?? null;
  const nextStack = rawState.invokerStack.slice(0, -1);
  const baseState: FocusState = { ...rawState, invokerStack: nextStack };
  if (invoker !== null) {
    const stop = findStop(path, invoker.stopId);
    const member = stop !== null ? findMember(stop, invoker.memberId) : null;
    if (stop !== null && member !== null) {
      return focusOn(baseState, stop, member, path, { visible: action.visible });
    }
  }
  return {
    state: reconcileFocus({ ...baseState, visible: action.visible, hintDismissedFor: null }, path),
    effect: { kind: 'none' },
  };
}

function reduceTabMove(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'tab-next' | 'tab-prev' }>,
  path: FocusPath,
  nonEmptyStops: readonly FocusStop[],
): FocusReduceResult {
  if (nonEmptyStops.length === 0) return { state: rawState, effect: { kind: 'none' } };
  if (rawState.activeStopId === null && action.defaultTab !== undefined) {
    return enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops);
  }
  const state = reconcileFocus(rawState, path);
  const currentIdx = findStopIndex(path, state.activeStopId);
  const step = action.type === 'tab-next' ? 1 : -1;

  if (currentIdx < 0) {
    const entryStop =
      action.type === 'tab-next' ? nonEmptyStops[0] : nonEmptyStops[nonEmptyStops.length - 1];
    const entryMember = entryStop ? resolveMemberForStop(state, entryStop) : null;
    if (entryStop && entryMember) {
      return focusOn(state, entryStop, entryMember, path, { visible: true, reveal: true });
    }
    return { state, effect: { kind: 'none' } };
  }

  const currentNonEmptyIdx = nonEmptyStops.findIndex((s) => s.id === state.activeStopId);
  const nextIdx = currentNonEmptyIdx + step;

  if (nextIdx < 0 || nextIdx >= nonEmptyStops.length) {
    if (!path.wrapAtEnds) {
      return {
        state: { ...state, visible: false, hintDismissedFor: null },
        effect: { kind: 'leave-host', direction: action.type === 'tab-next' ? 'next' : 'prev' },
      };
    }
    const wrappedStop = nonEmptyStops[nextIdx < 0 ? nonEmptyStops.length - 1 : 0];
    const wrappedMember = wrappedStop ? resolveMemberForStop(state, wrappedStop) : null;
    if (wrappedStop && wrappedMember) {
      return focusOn(state, wrappedStop, wrappedMember, path, { visible: true, reveal: true });
    }
    return { state, effect: { kind: 'none' } };
  }

  const nextStop = nonEmptyStops[nextIdx];
  const nextMember = nextStop ? resolveMemberForStop(state, nextStop) : null;
  if (nextStop && nextMember) {
    return focusOn(state, nextStop, nextMember, path, { visible: true, reveal: true });
  }
  return { state, effect: { kind: 'none' } };
}

function reduceArrowMove(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'arrow' }>,
  path: FocusPath,
  nonEmptyStops: readonly FocusStop[],
): FocusReduceResult {
  const entered =
    rawState.activeStopId === null
      ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state
      : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null) return { state, effect: { kind: 'none' } };
  const { stop, member } = active;
  const idx = stop.members.findIndex((m) => m.id === member.id);
  if (idx < 0) return { state, effect: { kind: 'none' } };

  let nextIdx = idx;
  if (stop.orientation === 'horizontal') {
    if (action.direction === 'left') nextIdx = Math.max(0, idx - 1);
    else if (action.direction === 'right') nextIdx = Math.min(stop.members.length - 1, idx + 1);
  } else if (stop.orientation === 'vertical') {
    if (action.direction === 'up') nextIdx = Math.max(0, idx - 1);
    else if (action.direction === 'down') nextIdx = Math.min(stop.members.length - 1, idx + 1);
  } else if (stop.orientation === 'grid') {
    nextIdx = moveGrid(stop.members, idx, action.direction);
  }

  const targetMember = stop.members[nextIdx];
  if (!targetMember) return { state, effect: { kind: 'none' } };
  return focusOn(state, stop, targetMember, path, {
    visible: true,
    reveal: nextIdx !== idx || !rawState.visible,
  });
}

function reduceBoundaryMove(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'home' | 'end' }>,
  path: FocusPath,
  nonEmptyStops: readonly FocusStop[],
): FocusReduceResult {
  const entered =
    rawState.activeStopId === null
      ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state
      : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null || active.stop.members.length === 0) {
    return { state, effect: { kind: 'none' } };
  }
  const targetMember =
    action.type === 'home'
      ? active.stop.members[0]
      : active.stop.members[active.stop.members.length - 1];
  if (!targetMember) return { state, effect: { kind: 'none' } };
  return focusOn(state, active.stop, targetMember, path, { visible: true, reveal: true });
}

function reducePageMove(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'page' }>,
  path: FocusPath,
  nonEmptyStops: readonly FocusStop[],
): FocusReduceResult {
  const entered =
    rawState.activeStopId === null
      ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state
      : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null || active.stop.members.length === 0) {
    return { state, effect: { kind: 'none' } };
  }
  const idx = active.stop.members.findIndex((m) => m.id === active.member.id);
  if (idx < 0) return { state, effect: { kind: 'none' } };
  const delta = Math.max(1, active.stop.pageSize ?? 8);
  const nextIdx =
    action.direction === 'up'
      ? Math.max(0, idx - delta)
      : Math.min(active.stop.members.length - 1, idx + delta);
  const targetMember = active.stop.members[nextIdx];
  if (!targetMember) return { state, effect: { kind: 'none' } };
  return focusOn(state, active.stop, targetMember, path, { visible: true, reveal: true });
}

function reduceActivate(
  rawState: FocusState,
  action: Extract<FocusAction, { type: 'activate' }>,
  path: FocusPath,
): FocusReduceResult {
  // Never repeat activation on a held key
  if (action.isHeld) {
    return { state: rawState, effect: { kind: 'none' } };
  }
  if (rawState.displaced) {
    return {
      state: { ...reconcileFocus(rawState, path), displaced: false, visible: true },
      effect: { kind: 'none' },
    };
  }
  // Look up against the LIVE path WITHOUT falling back to a survivor:
  // a disappeared target must NEVER transfer an in-flight activation to the next row.
  const live = resolveActiveFocusMember(rawState, path);
  if (live === null) {
    return { state: reconcileFocus(rawState, path), effect: { kind: 'none' } };
  }
  if (live.member.disabled === true) {
    return {
      state: rawState.visible ? rawState : { ...rawState, visible: true },
      effect: { kind: 'none' },
    };
  }
  return {
    state: rawState.visible ? rawState : { ...rawState, visible: true },
    effect: { kind: 'activate', target: live.member.target },
  };
}

function reduceEscapeHint(rawState: FocusState, path: FocusPath): FocusReduceResult {
  const hint = resolveVisibleFocusHint(rawState, path);
  if (hint === null || rawState.activeMemberId === null) {
    return { state: rawState, effect: { kind: 'none' } };
  }
  return {
    state: { ...rawState, hintDismissedFor: rawState.activeMemberId },
    effect: { kind: 'none' },
  };
}

// ---------------------------------------------------------------------------
// Lookup, survivor, and grid helpers
// ---------------------------------------------------------------------------

function findStop(path: FocusPath, stopId: FocusStopId | null): FocusStop | null {
  if (stopId === null) return null;
  for (const stop of path.stops) {
    if (stop.id === stopId) return stop;
  }
  return null;
}

function findStopIndex(path: FocusPath, stopId: FocusStopId | null): number {
  if (stopId === null) return -1;
  return path.stops.findIndex((s) => s.id === stopId);
}

function findMember(stop: FocusStop, memberId: FocusMemberId | null): FocusMember | null {
  if (memberId === null) return null;
  for (const m of stop.members) {
    if (m.id === memberId) return m;
  }
  return null;
}

function resolveActiveFocusMember(
  state: FocusState,
  path: FocusPath,
): { readonly stop: FocusStop; readonly member: FocusMember } | null {
  const stop = findStop(path, state.activeStopId);
  if (stop === null) return null;
  const member = findMember(stop, state.activeMemberId);
  if (member === null) return null;
  return { stop, member };
}

function pickSurvivor(
  members: readonly FocusMember[],
  missingId: FocusMemberId,
  previousOrder: readonly FocusMemberId[] | undefined,
): FocusMember | null {
  if (members.length === 0) return null;
  if (previousOrder === undefined || previousOrder.length === 0) {
    return members[0] ?? null;
  }
  const presentById = new Map<FocusMemberId, FocusMember>(members.map((m) => [m.id, m]));
  const prevIdx = previousOrder.indexOf(missingId);
  if (prevIdx >= 0) {
    for (let i = prevIdx + 1; i < previousOrder.length; i += 1) {
      const candidateId = previousOrder[i];
      if (candidateId !== undefined) {
        const hit = presentById.get(candidateId);
        if (hit !== undefined) return hit;
      }
    }
    for (let i = prevIdx - 1; i >= 0; i -= 1) {
      const candidateId = previousOrder[i];
      if (candidateId !== undefined) {
        const hit = presentById.get(candidateId);
        if (hit !== undefined) return hit;
      }
    }
  }
  return members[0] ?? null;
}

function resolveMemberForStop(state: FocusState, stop: FocusStop): FocusMember | null {
  if (stop.members.length === 0) return null;
  const rememberedId = state.rememberedByStop.get(stop.id) ?? stop.initialMemberId ?? null;
  if (rememberedId !== null) {
    const exact = findMember(stop, rememberedId);
    if (exact !== null) return exact;
    return pickSurvivor(stop.members, rememberedId, state.lastOrderByStop.get(stop.id));
  }
  return stop.members[0] ?? null;
}

/** Runs for every stop in every render, so it makes no list of its own to compare. */
function isInOrder(members: readonly FocusMember[], order: readonly string[] | undefined): boolean {
  if (order?.length !== members.length) return false;
  for (let i = 0; i < members.length; i += 1) if (members[i]?.id !== order[i]) return false;
  return true;
}

function withSnapshotOrders(state: FocusState, path: FocusPath): FocusState {
  let nextOrders: Map<FocusStopId, readonly string[]> | null = null;
  for (const { id, members } of path.stops) {
    if (isInOrder(members, (nextOrders ?? state.lastOrderByStop).get(id))) continue;
    nextOrders ??= new Map(state.lastOrderByStop);
    nextOrders.set(
      id,
      members.map((m) => m.id),
    );
  }
  return nextOrders === null ? state : { ...state, lastOrderByStop: nextOrders };
}

function focusOn(
  state: FocusState,
  stop: FocusStop,
  member: FocusMember,
  path: FocusPath,
  options: { readonly visible: boolean; readonly reveal?: boolean },
): FocusReduceResult {
  const nextRemembered = new Map(state.rememberedByStop);
  nextRemembered.set(stop.id, member.id);
  const nextOrders = new Map(state.lastOrderByStop);
  nextOrders.set(
    stop.id,
    stop.members.map((m) => m.id),
  );
  const moved = state.activeStopId !== stop.id || state.activeMemberId !== member.id;
  const nextState = withSnapshotOrders(
    {
      ...state,
      visible: options.visible,
      activeStopId: stop.id,
      activeMemberId: member.id,
      rememberedByStop: nextRemembered,
      lastOrderByStop: nextOrders,
      hintDismissedFor: moved ? null : state.hintDismissedFor,
      displaced: false,
    },
    path,
  );
  const effect: FocusEffect =
    options.reveal === true && member.scrollIndex !== undefined
      ? { kind: 'reveal', stopId: stop.id, scrollIndex: member.scrollIndex }
      : { kind: 'none' };
  return { state: nextState, effect };
}

function moveGrid(
  members: readonly FocusMember[],
  currentIdx: number,
  direction: 'up' | 'down' | 'left' | 'right',
): number {
  const current = members[currentIdx];
  if (!current?.grid) return currentIdx;
  const { col, row } = current.grid;

  let bestIdx = -1;
  let bestPrimary = Number.POSITIVE_INFINITY;
  let bestSecondary = Number.POSITIVE_INFINITY;

  for (let i = 0; i < members.length; i += 1) {
    if (i === currentIdx) continue;
    const candidate = members[i]?.grid;
    if (!candidate) continue;

    let primary: number;
    let secondary: number;
    if (direction === 'up') {
      if (candidate.row >= row) continue;
      primary = row - candidate.row;
      secondary = Math.abs(candidate.col - col);
    } else if (direction === 'down') {
      if (candidate.row <= row) continue;
      primary = candidate.row - row;
      secondary = Math.abs(candidate.col - col);
    } else if (direction === 'left') {
      if (candidate.col >= col) continue;
      primary = col - candidate.col;
      secondary = Math.abs(candidate.row - row);
    } else {
      if (candidate.col <= col) continue;
      primary = candidate.col - col;
      secondary = Math.abs(candidate.row - row);
    }

    // Nearest in target row/column; tie-break in reading order (earlier array index wins)
    if (primary < bestPrimary || (primary === bestPrimary && secondary < bestSecondary)) {
      bestPrimary = primary;
      bestSecondary = secondary;
      bestIdx = i;
    }
  }

  return bestIdx >= 0 ? bestIdx : currentIdx;
}

function enterKeyboardState(
  rawState: FocusState,
  defaultTab: TopTab | undefined,
  path: FocusPath,
  nonEmptyStops: readonly FocusStop[],
): FocusReduceResult {
  if (nonEmptyStops.length === 0) return { state: rawState, effect: { kind: 'none' } };
  const active = resolveActiveFocusMember(rawState, path);
  if (active !== null) {
    return focusOn(rawState, active.stop, active.member, path, {
      visible: true,
      reveal: true,
    });
  }
  if (defaultTab !== undefined) {
    const tabsStop = findStop(path, 'shell:tabs');
    const tabMember = tabsStop ? findMember(tabsStop, `nav-${defaultTab}`) : null;
    if (tabsStop !== null && tabMember !== null) {
      return focusOn(rawState, tabsStop, tabMember, path, { visible: true });
    }
  }
  const firstStop = nonEmptyStops[0];
  const firstMember = firstStop ? resolveMemberForStop(rawState, firstStop) : null;
  if (firstStop && firstMember) {
    return focusOn(rawState, firstStop, firstMember, path, { visible: true, reveal: true });
  }
  return { state: rawState, effect: { kind: 'none' } };
}
