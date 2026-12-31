/**
 * Shared opt-in switch persistence (`data/simian-space/agent-usage.json`),
 * `hc get <terminal> --json` metadata parsing, and live agent target discovery
 * for session-record pollers.
 */

import { isPositiveSafeInt, isRecord } from '../../model/guards.ts';
import { machineIdOf, machineKeyFromAddress } from '../../model/live/draft.ts';
import { isLiveTerminalState } from '../../model/live/parse.ts';
import { isValidEpochMs } from '../../model/time.ts';
import type { LiveInput } from '../../model/types.ts';

export const AGENT_USAGE_CONFIG_REL_PATH = 'data/simian-space/agent-usage.json';
export const AGENT_USAGE_CONFIG_VERSION = 1;

export interface UsageExecResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface HcTerminalMeta {
  readonly createdMs: number | null;
  readonly foregroundPid: number | null;
}

export interface LiveAgentTarget {
  readonly address: string;
  readonly machineKey: string | null;
  readonly createdMs: number | null;
  readonly foregroundPid: number | null;
}

/** Resolves the absolute path to `data/simian-space/agent-usage.json` inside `appHome`. */
export function resolveAgentUsageConfigPath(appHomePath: string): string {
  const clean = appHomePath.endsWith('/') ? appHomePath.slice(0, -1) : appHomePath;
  return `${clean}/${AGENT_USAGE_CONFIG_REL_PATH}`;
}

/** Parses `agent-usage.json`; returns `false` (off by default) when absent, malformed, or not `true`. */
export function parseAgentUsageConfig(raw: string | null): boolean {
  if (raw === null || raw.trim().length === 0) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  return isRecord(parsed) && parsed.enabled === true;
}

/** Loads whether live agent-record reading is switched on in `data/simian-space/agent-usage.json`. */
export async function loadAgentUsageEnabled(deps: {
  readonly appHome: () => string;
  readonly readTextFile: (path: string) => Promise<string | null>;
}): Promise<boolean> {
  try {
    const raw = await deps.readTextFile(resolveAgentUsageConfigPath(deps.appHome()));
    return parseAgentUsageConfig(raw);
  } catch {
    return false;
  }
}

/** Persists the `agent-usage.json` switch atomically under `data/simian-space/`. No-op during `checking()`. */
export async function saveAgentUsageEnabled(
  enabled: boolean,
  deps: {
    readonly appHome: () => string;
    readonly isChecking: () => boolean;
    readonly readTextFile: (path: string) => Promise<string | null>;
    readonly writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  },
): Promise<boolean> {
  if (deps.isChecking() || deps.writeTextFile === undefined) return false;
  const path = resolveAgentUsageConfigPath(deps.appHome());
  const nextText = `${JSON.stringify({ version: AGENT_USAGE_CONFIG_VERSION, enabled })}\n`;
  try {
    const prior = await deps.readTextFile(path);
    await deps.writeTextFile(path, nextText, prior);
    return true;
  } catch {
    return false;
  }
}

/** Parses `hc get <terminal> --json` output for `created_ms` and `foreground.pid` (falling back to `pid`). */
export function parseHcGetTerminalMeta(rawStdout: string): HcTerminalMeta {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawStdout);
  } catch {
    return { createdMs: null, foregroundPid: null };
  }
  if (!isRecord(parsed)) {
    return { createdMs: null, foregroundPid: null };
  }
  const createdMs = isValidEpochMs(parsed.created_ms) ? parsed.created_ms : null;
  const fg = isRecord(parsed.foreground) ? parsed.foreground : null;
  const fgPid = fg !== null && isPositiveSafeInt(fg.pid) ? fg.pid : null;
  const rootPid = isPositiveSafeInt(parsed.pid) ? parsed.pid : null;
  return {
    createdMs,
    foregroundPid: fgPid ?? rootPid,
  };
}

/** Collects active non-finished agent targets on reachable machines from `LiveInput`. */
export function collectLiveAgentTargets(input: LiveInput): LiveAgentTarget[] {
  const unavailableMachines = new Set<string | null>();
  for (const m of input.machines) {
    if (m.layout === 'unavailable' || m.layout === 'loading') {
      unavailableMachines.add(m.name);
    }
  }

  const agentAddresses = new Set<string>(input.agents.map((a) => a.address));
  const seen = new Set<string>();
  const targets: LiveAgentTarget[] = [];

  for (const term of input.terminals) {
    if (seen.has(term.address)) continue;
    seen.add(term.address);
    if (term.state === 'finished') continue;
    const isAgent = isLiveTerminalState(term.state)
      ? term.status !== null
      : agentAddresses.has(term.address);
    if (!isAgent) continue;
    const machineKey = machineKeyFromAddress(term.address);
    if (unavailableMachines.has(machineKey)) continue;
    targets.push({
      address: term.address,
      machineKey,
      createdMs: term.createdMs ?? null,
      foregroundPid: term.foregroundPid ?? term.pid ?? null,
    });
  }

  for (const agent of input.agents) {
    if (seen.has(agent.address)) continue;
    seen.add(agent.address);
    const machineKey = machineKeyFromAddress(agent.address);
    if (unavailableMachines.has(machineKey)) continue;
    targets.push({
      address: agent.address,
      machineKey,
      createdMs: null,
      foregroundPid: null,
    });
  }

  return targets;
}

export interface MachinePidBucket {
  readonly machineKey: string | null;
  readonly addressesByPid: Map<number, string[]>;
}

/** Resolves `created_ms` and foreground PIDs via `hc get` and groups due targets per machine. */
export async function resolveDueMachinePidBuckets(
  dueTargets: readonly LiveAgentTarget[],
  createdMsByAddress: Map<string, number>,
  hcFn: (args: string[]) => Promise<UsageExecResult>,
  isCancelled: () => boolean,
): Promise<{
  readonly pidsByMachine: Map<string, MachinePidBucket>;
  readonly changed: boolean;
  readonly cancelled: boolean;
}> {
  const pidsByMachine = new Map<string, MachinePidBucket>();
  let changed = false;

  for (const target of dueTargets) {
    if (isCancelled()) return { pidsByMachine, changed, cancelled: true };
    let createdMs = target.createdMs ?? createdMsByAddress.get(target.address) ?? null;
    let fgPid = target.foregroundPid;

    if (createdMs === null || fgPid === null) {
      try {
        const res = await hcFn(['get', target.address, '--json']);
        if (res.code === 0 && res.stdout.trim().length > 0) {
          const meta = parseHcGetTerminalMeta(res.stdout);
          if (createdMs === null && meta.createdMs !== null) {
            createdMs = meta.createdMs;
          }
          if (fgPid === null && meta.foregroundPid !== null) {
            fgPid = meta.foregroundPid;
          }
        }
      } catch {
        // Unreachable or vanished terminal stays unreported.
      }
    }
    if (isCancelled()) return { pidsByMachine, changed, cancelled: true };

    if (createdMs !== null && createdMsByAddress.get(target.address) !== createdMs) {
      createdMsByAddress.set(target.address, createdMs);
      changed = true;
    }

    const bKey = machineIdOf(target.machineKey);
    let bucket = pidsByMachine.get(bKey);
    if (bucket === undefined) {
      bucket = { machineKey: target.machineKey, addressesByPid: new Map() };
      pidsByMachine.set(bKey, bucket);
    }
    if (fgPid !== null) {
      const list = bucket.addressesByPid.get(fgPid);
      if (list !== undefined) {
        list.push(target.address);
      } else {
        bucket.addressesByPid.set(fgPid, [target.address]);
      }
    }
  }

  return { pidsByMachine, changed, cancelled: false };
}
