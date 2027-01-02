/** Reads which ID belongs to which machine, once and again when the list of machines changes. */

import {
  type MachineIds,
  NO_MACHINE_IDS,
  parseMachineNames,
  parseOwnId,
  sameMachineIds,
} from '../model/live/machine-ids.ts';
import type { RawMachine } from '../model/types.ts';
import type { FactoryLoaderHost } from './async-host.ts';

/** How soon Herdr is asked again when it gave no answer, or none that can be read. */
const ASK_AGAIN_MS = 5 * 60_000;

export interface MachineIdReaderDeps {
  readonly hc: (args: string[]) => Promise<{ readonly code: number; readonly stdout: string }>;
  readonly now: () => number;
}

export class MachineIdReader {
  private readonly deps: MachineIdReaderDeps;
  private known = NO_MACHINE_IDS;
  /** The list of machines that the last question was about. */
  private askedFor: string | null = null;
  private askAgainMs = Number.POSITIVE_INFINITY;
  private question = 0;
  private hasNews = false;

  constructor(deps: MachineIdReaderDeps) {
    this.deps = deps;
  }

  /** The same object while nothing changes. */
  get ids(): MachineIds {
    return this.known;
  }

  /** Asks when there is another machine and something may have changed. Nobody waits for it. */
  maybeRead(machines: readonly RawMachine[], host: FactoryLoaderHost): void {
    const others = machines.filter(({ name }) => name !== null);
    if (others.length === 0) return;
    const list = JSON.stringify(others.map(({ name, layout }) => [name, layout]));
    if (list === this.askedFor && this.deps.now() < this.askAgainMs) return;
    this.askedFor = list;
    this.askAgainMs = this.deps.now() + ASK_AGAIN_MS;
    this.question += 1;
    const { question } = this;
    host.spawn(() => this.read(question));
  }

  consumeNews(): boolean {
    const { hasNews } = this;
    this.hasNews = false;
    return hasNews;
  }

  close(): void {
    this.question += 1;
  }

  private async read(question: number): Promise<void> {
    const [status, list] = await Promise.all([
      this.ask(['server', 'status', '--json']),
      this.ask(['machine', 'ls', '--json']),
    ]);
    // Only the latest question counts; an earlier one may still be under way.
    if (question !== this.question) return;
    const own = status === null ? null : parseOwnId(status);
    const names = list === null ? null : parseMachineNames(list);
    if (own !== null && names !== null) this.askAgainMs = Number.POSITIVE_INFINITY;
    const next: MachineIds = { own: own ?? this.known.own, names: names ?? this.known.names };
    if (sameMachineIds(this.known, next)) return;
    this.known = next;
    this.hasNews = true;
  }

  private async ask(args: string[]): Promise<string | null> {
    try {
      const { code, stdout } = await this.deps.hc(args);
      return code === 0 ? stdout : null;
    } catch {
      return null;
    }
  }
}
