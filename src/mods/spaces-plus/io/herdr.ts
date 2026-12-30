/**
 * Herdr reactive IO reader for Spaces Plus.
 * Reads `machines()`, `spaces()`, `agents()`, `panes()`, and `terminals()` from `'herdr'`,
 * validates every untyped field through pure parsers in `model/live.ts`, and returns a pure
 * `LiveInput` for `buildLiveSnapshot`.
 */

import { agents, checking, window as herdrWindow, machines, panes, spaces, terminals } from 'herdr';
import { extractProgramName, parseAgentStatus, parseRawTerminal } from '../model/live.ts';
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

function trimToNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function nonEmptyToNull(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Returns true while Herdr is running headless `herdr-app check`. */
export function isChecking(deps?: Pick<HerdrReaderDeps, 'checking'>): boolean {
  return (deps?.checking ?? checking)();
}

/** Returns false only when Herdr reports the host window is hidden. */
export function isWindowVisible(deps?: Pick<HerdrReaderDeps, 'window'>): boolean {
  return (deps?.window ?? herdrWindow)()?.visible !== false;
}

/** Reads Herdr's reactive stores and returns a validated `LiveInput` snapshot. */
export function readHerdrInput(deps?: HerdrReaderDeps): LiveInput {
  const readMachines = deps?.machines ?? machines;
  const readSpaces = deps?.spaces ?? spaces;
  const readAgents = deps?.agents ?? agents;
  const readPanes = deps?.panes ?? panes;
  const readTerminals = deps?.terminals ?? terminals;

  const rawMachines: RawMachine[] = readMachines().map((m) => ({
    name: trimToNull(m.name),
    layout: m.layout,
  }));

  const rawSpaces: RawSpace[] = readSpaces().map((s) => ({
    id: s.id,
    name: s.name,
    named: s.named,
    folder: nonEmptyToNull(s.folder),
    machine: trimToNull(s.machine),
    branch: trimToNull(s.branch),
    active: s.active,
  }));

  const rawAgents: RawAgent[] = [];
  for (const a of readAgents()) {
    const status = parseAgentStatus(a.status);
    if (status === null) continue;
    rawAgents.push({
      address: a.address,
      pane: trimToNull(a.pane),
      space: trimToNull(a.space),
      spaceName: trimToNull(a.space_name),
      tab: trimToNull(a.tab),
      status,
      sinceMs: typeof a.since === 'number' && Number.isFinite(a.since) ? a.since : null,
      app: trimToNull(a.app),
      programName: extractProgramName(a.program),
      title: trimToNull(a.title),
      paneName: trimToNull(a.pane_name),
      pinned: a.pinned,
      focused: a.focused,
    });
  }

  const rawPanes: RawPane[] = readPanes().map((p) => ({
    pane: p.pane,
    terminal: trimToNull(p.terminal),
    tab: p.tab,
    title: trimToNull(p.title),
    name: trimToNull(p.name),
    cwd: nonEmptyToNull(p.cwd),
    branch: trimToNull(p.branch),
    focused: p.focused,
  }));

  const rawTerminals: RawTerminal[] = [];
  const terminalEntries: readonly unknown[] = readTerminals();
  for (const entry of terminalEntries) {
    const parsed = parseRawTerminal(entry);
    if (parsed !== null) {
      rawTerminals.push(parsed);
    }
  }

  return {
    machines: rawMachines,
    spaces: rawSpaces,
    agents: rawAgents,
    panes: rawPanes,
    terminals: rawTerminals,
  };
}
