/**
 * Herdr reactive IO reader for Simian Space.
 * Reads `machines()`, `spaces()`, `agents()`, `panes()`, and `terminals()` from `'herdr'`,
 * validates every untyped field through pure parsers in `model/live/parse.ts`, and returns a pure
 * `LiveInput` for `buildLiveSnapshot`.
 */

import { agents, checking, window as herdrWindow, machines, panes, spaces, terminals } from 'herdr';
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

export interface HerdrReaderDeps {
  agents?: typeof agents;
  checking?: typeof checking;
  window?: typeof herdrWindow;
  machines?: typeof machines;
  panes?: typeof panes;
  spaces?: typeof spaces;
  terminals?: typeof terminals;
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

/** Returns true while Herdr is running headless `herdr-app check`. */
export function isChecking(deps?: Pick<HerdrReaderDeps, 'checking'>): boolean {
  return (deps?.checking ?? checking)();
}

/** Returns false only when Herdr reports the host window is hidden. */
export function isWindowVisible(deps?: Pick<HerdrReaderDeps, 'window'>): boolean {
  return (deps?.window ?? herdrWindow)()?.visible !== false;
}

function readGlobalHostWindow(): unknown {
  const root: unknown = globalThis;
  return isRecord(root) ? root.window : undefined;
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
