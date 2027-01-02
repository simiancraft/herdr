/**
 * Herdr reactive IO reader for Simian Space.
 * Reads `machines()`, `spaces()`, `agents()`, `panes()`, and `terminals()` from `'herdr'`,
 * validates every untyped field through pure parsers in `model/live/parse.ts`, and returns a pure
 * `LiveInput` for `buildLiveSnapshot`.
 */

import {
  agents,
  appHome,
  checking,
  exec,
  hc,
  window as herdrWindow,
  machines,
  panes,
  readTextFile,
  spaces,
  terminals,
  writeTextFile,
} from 'herdr';
import { isRecord } from '../model/guards.ts';
import {
  parseRawAgent,
  parseRawMachine,
  parseRawPane,
  parseRawSpace,
  parseRawTerminal,
} from '../model/live/parse.ts';
import type {
  LiveInput,
  RawAgent,
  RawMachine,
  RawPane,
  RawSpace,
  RawTerminal,
} from '../model/types.ts';
import { loadRecentHistory, mergeAndSaveHistoryDay } from './history.ts';
import type { MachineIdReaderDeps } from './machine-ids.ts';
import type { AgentAwayPollerDeps } from './session-records/away-poller.ts';
import type { AgentTrailPollerDeps } from './session-records/trail-poller.ts';
import type { AgentUsagePollerDeps } from './session-records/usage-poller.ts';

export interface HerdrReaderDeps {
  agents?: typeof agents;
  checking?: typeof checking;
  window?: typeof herdrWindow;
  machines?: typeof machines;
  panes?: typeof panes;
  spaces?: typeof spaces;
  terminals?: typeof terminals;
}

/** Returns true while Herdr is running headless `herdr-app check`. */
export function isChecking(deps?: Pick<HerdrReaderDeps, 'checking'>): boolean {
  return (deps?.checking ?? checking)();
}

/** Returns false only when Herdr reports the host window is hidden. */
export function isWindowVisible(deps?: Pick<HerdrReaderDeps, 'window'>): boolean {
  return (deps?.window ?? herdrWindow)()?.visible !== false;
}

/** Returns false only when the system reports that another window has the keys. */
export function isWindowActive(hostWindow: unknown = readGlobalHostWindow()): boolean {
  if (!isRecord(hostWindow) || typeof hostWindow.is_window_active !== 'function') return true;
  return Reflect.apply(hostWindow.is_window_active, hostWindow, []) !== false;
}

/** Wires Herdr host I/O functions for `AgentUsagePoller` inside `io/`. */
export function createHerdrAgentUsageDeps(callbacks: {
  isDemoMode: () => boolean;
}): AgentUsagePollerDeps {
  return {
    appHome: () => appHome(),
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: callbacks.isDemoMode,
    localPlatform: () => herdrWindow()?.platform ?? null,
    readTextFile: (path) => readTextFile(path),
    writeTextFile: (path, text, expected) => writeTextFile(path, text, expected),
    hc: (args) => hc(args),
    exec: (cmd, args, options) => exec(cmd, args, options),
    now: () => Date.now(),
    loadRecentHistory: (nowMs, days) => loadRecentHistory(nowMs, days),
    mergeAndSaveHistoryDay: (delta) => mergeAndSaveHistoryDay(delta),
  };
}

/** Wires Herdr host I/O functions for `AgentTrailPoller` inside `io/`. */
export function createHerdrAgentTrailDeps(callbacks: {
  isDemoMode: () => boolean;
  enabled: () => boolean | null;
  confirmEnabled: () => Promise<boolean>;
  repositories: () => readonly string[];
}): AgentTrailPollerDeps {
  return {
    repositories: callbacks.repositories,
    enabled: callbacks.enabled,
    confirmEnabled: callbacks.confirmEnabled,
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: callbacks.isDemoMode,
    localPlatform: () => herdrWindow()?.platform ?? null,
    hc: (args) => hc(args),
    exec: (cmd, args, options) => exec(cmd, args, options),
    now: () => Date.now(),
  };
}

/** Wires Herdr host I/O functions for `MachineIdReader` inside `io/`. */
export function createHerdrMachineIdDeps(): MachineIdReaderDeps {
  return { hc: (args) => hc(args), now: () => Date.now() };
}

/** Wires Herdr host I/O functions for `AgentAwayPoller` inside `io/`. */
export function createHerdrAgentAwayDeps(callbacks: {
  isDemoMode: () => boolean;
  getKnownEnabled?: () => boolean | null;
  confirmEnabled?: () => Promise<boolean>;
  getKnownCreatedMs?: (address: string) => number | null;
  onSavedDays?: (savedDays: number) => void;
  onRecoveredTalks?: AgentAwayPollerDeps['onRecoveredTalks'];
}): AgentAwayPollerDeps {
  return {
    appHome: () => appHome(),
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: callbacks.isDemoMode,
    localPlatform: () => herdrWindow()?.platform ?? null,
    readTextFile: (path) => readTextFile(path),
    hc: (args) => hc(args),
    exec: (cmd, args, options) => exec(cmd, args, options),
    now: () => Date.now(),
    loadRecentHistory: (nowMs, days) => loadRecentHistory(nowMs, days),
    mergeAndSaveHistoryDay: (delta) => mergeAndSaveHistoryDay(delta),
    ...(callbacks.getKnownEnabled !== undefined
      ? { getKnownEnabled: callbacks.getKnownEnabled }
      : {}),
    ...(callbacks.confirmEnabled !== undefined ? { confirmEnabled: callbacks.confirmEnabled } : {}),
    ...(callbacks.getKnownCreatedMs !== undefined
      ? { getKnownCreatedMs: callbacks.getKnownCreatedMs }
      : {}),
    ...(callbacks.onSavedDays !== undefined ? { onSavedDays: callbacks.onSavedDays } : {}),
    ...(callbacks.onRecoveredTalks !== undefined
      ? { onRecoveredTalks: callbacks.onRecoveredTalks }
      : {}),
  };
}

/**
 * Reads the host OS window's drawable size via `globalThis.window.viewport_size()`, validating
 * the untyped return value defensively. Returns `null` when unavailable, when the call throws,
 * or when width/height are not finite positive numbers so callers fall back cleanly.
 */
export function readWindowViewportSize(
  hostWindow: unknown = readGlobalHostWindow(),
): { width: number; height: number } | null {
  if (!isRecord(hostWindow)) return null;
  const viewportSizeFn = hostWindow.viewport_size;
  if (typeof viewportSizeFn !== 'function') return null;
  let raw: unknown;
  try {
    raw = Reflect.apply(viewportSizeFn, hostWindow, []);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const width = raw.width;
  const height = raw.height;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { width, height };
}

/** Reads Herdr's reactive stores and returns a validated `LiveInput` snapshot. */
export function readHerdrInput(deps?: HerdrReaderDeps): LiveInput {
  const readMachines = deps?.machines ?? machines;
  const readSpaces = deps?.spaces ?? spaces;
  const readAgents = deps?.agents ?? agents;
  const readPanes = deps?.panes ?? panes;
  const readTerminals = deps?.terminals ?? terminals;

  return {
    machines: collectParsed<RawMachine>(readMachines(), parseRawMachine),
    spaces: collectParsed<RawSpace>(readSpaces(), parseRawSpace),
    agents: collectParsed<RawAgent>(readAgents(), parseRawAgent),
    panes: collectParsed<RawPane>(readPanes(), parseRawPane),
    terminals: collectParsed<RawTerminal>(readTerminals(), parseRawTerminal),
  };
}

/** The list of machines alone, for what has nothing to do with their agents. */
export function readHerdrMachines(): RawMachine[] {
  return collectParsed<RawMachine>(machines(), parseRawMachine);
}

function collectParsed<T>(rawStore: unknown, parse: (entry: unknown) => T | null): T[] {
  if (!Array.isArray(rawStore)) return [];
  const out: T[] = [];
  for (const entry of rawStore) {
    const parsed = parse(entry);
    if (parsed !== null) {
      out.push(parsed);
    }
  }
  return out;
}

function readGlobalHostWindow(): unknown {
  const root: unknown = globalThis;
  return isRecord(root) ? root.window : undefined;
}
