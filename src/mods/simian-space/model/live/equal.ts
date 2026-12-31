/**
 * Allocation-free field-by-field equality for `LiveInput` snapshots.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type {
  LiveInput,
  RawAgent,
  RawBackgroundTask,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../types.ts';

const NO_TASKS: readonly RawBackgroundTask[] = [];

/**
 * Allocation-free field-by-field comparison of two `LiveInput` snapshots.
 * Replaces per-render `JSON.stringify` cache key generation.
 */
export function sameLiveInput(a: LiveInput, b: LiveInput): boolean {
  if (a === b) return true;
  return (
    sameArray(a.machines, b.machines, sameMachine) &&
    sameArray(a.spaces, b.spaces, sameSpace) &&
    sameArray(a.agents, b.agents, sameAgent) &&
    sameArray(a.panes, b.panes, samePane) &&
    sameArray(a.terminals, b.terminals, sameTerminal)
  );
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameArray<T>(
  a: readonly T[],
  b: readonly T[],
  sameItem: (x: T, y: T) => boolean,
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined || !sameItem(x, y)) return false;
  }
  return true;
}

function sameMachine(a: RawMachine, b: RawMachine): boolean {
  if (a === b) return true;
  return a.name === b.name && a.layout === b.layout;
}

function sameSpace(a: RawSpace, b: RawSpace): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.named === b.named &&
    a.folder === b.folder &&
    a.machine === b.machine &&
    a.branch === b.branch &&
    a.active === b.active
  );
}

function sameAgent(a: RawAgent, b: RawAgent): boolean {
  if (a === b) return true;
  return (
    a.address === b.address &&
    a.pane === b.pane &&
    a.space === b.space &&
    a.tab === b.tab &&
    a.status === b.status &&
    a.sinceMs === b.sinceMs &&
    a.app === b.app &&
    a.programName === b.programName &&
    a.title === b.title &&
    a.paneName === b.paneName &&
    a.pinned === b.pinned &&
    a.focused === b.focused
  );
}

function samePane(a: RawPane, b: RawPane): boolean {
  if (a === b) return true;
  return (
    a.pane === b.pane &&
    a.terminal === b.terminal &&
    a.tab === b.tab &&
    a.title === b.title &&
    a.name === b.name &&
    a.cwd === b.cwd &&
    a.branch === b.branch &&
    a.focused === b.focused
  );
}

function sameTerminal(a: RawTerminal, b: RawTerminal): boolean {
  if (a === b) return true;
  return (
    a.address === b.address &&
    a.state === b.state &&
    a.name === b.name &&
    a.template === b.template &&
    a.title === b.title &&
    a.parent === b.parent &&
    a.cwd === b.cwd &&
    a.foregroundCwd === b.foregroundCwd &&
    a.status === b.status &&
    a.app === b.app &&
    a.statusMessage === b.statusMessage &&
    a.blockedKind === b.blockedKind &&
    a.statusMs === b.statusMs &&
    (a.turn ?? null) === (b.turn ?? null) &&
    (a.createdMs ?? null) === (b.createdMs ?? null) &&
    a.programName === b.programName &&
    a.spaceLabel === b.spaceLabel &&
    (a.pid ?? null) === (b.pid ?? null) &&
    (a.foregroundPid ?? null) === (b.foregroundPid ?? null) &&
    sameStringArray(a.argv, b.argv) &&
    sameStringArray(a.foregroundArgv, b.foregroundArgv) &&
    sameArray(a.backgroundTasks ?? NO_TASKS, b.backgroundTasks ?? NO_TASKS, sameTask)
  );
}

function sameTask(a: RawBackgroundTask, b: RawBackgroundTask): boolean {
  return a.id === b.id && a.app === b.app && a.title === b.title && a.state === b.state;
}
