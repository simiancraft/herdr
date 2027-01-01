/** An invented agent for the tests of the session records: its terminal, its process, and a host. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryLoaderHost } from '../../../../../src/mods/simian-space/io/async-host.ts';
import type { RawTerminal } from '../../../../../src/mods/simian-space/model/types.ts';

/** Writes a synthetic `/proc/<pid>/stat` line with `comm`, `ppid`, and field-22 `starttime`. */
export function writeProcStat(
  procRoot: string,
  pid: number,
  options: { comm?: string; ppid?: number; startTicks: string },
): void {
  const pidDir = join(procRoot, String(pid));
  mkdirSync(join(pidDir, 'fd'), { recursive: true });
  const comm = options.comm ?? 'agent (worker)';
  const ppid = options.ppid ?? 1;
  // Fields after `(comm) `: index 0=state, 1=ppid, 2..18=zeros, 19=starttime (field 22 in proc(5)).
  const afterComm = [
    'S',
    String(ppid),
    ...Array.from({ length: 17 }, () => '0'),
    options.startTicks,
    '0',
    '0',
  ];
  writeFileSync(join(pidDir, 'stat'), `${pid} (${comm}) ${afterComm.join(' ')}\n`, 'utf8');
}

export function makeTerminal(overrides: Partial<RawTerminal> & { address: string }): RawTerminal {
  return {
    state: 'live',
    name: 'Synthetic Agent',
    template: null,
    title: 'Synthetic task',
    parent: null,
    cwd: '/work/synthetic',
    foregroundCwd: '/work/synthetic',
    status: 'working',
    app: 'claude-code',
    statusMessage: 'Running checks',
    blockedKind: null,
    statusMs: 1_798_700_000_000,
    programName: 'claude',
    spaceLabel: 'sp-1',
    argv: ['claude'],
    foregroundArgv: ['claude'],
    ...overrides,
  };
}

/** A host that starts each task at once; `flush` waits until all of them are done. */
export function makeImmediateHost(onNotify: () => void): {
  host: FactoryLoaderHost;
  flush: () => Promise<void>;
} {
  const pending: Promise<void>[] = [];
  const host: FactoryLoaderHost = {
    spawn: (run) => {
      pending.push(run(host));
      return { cancel: () => {} };
    },
    notify: onNotify,
  };
  return {
    host,
    flush: async () => {
      while (pending.length > 0) {
        const batch = pending.splice(0, pending.length);
        await Promise.all(batch);
      }
    },
  };
}
