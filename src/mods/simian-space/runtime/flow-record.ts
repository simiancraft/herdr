import type { Context } from 'gpui-kit';
import { loadRecentHistory } from '../io/history.ts';
import { type FlowWindows, flowWindows, liveWindows } from '../model/flow/live.ts';
import { type FlowRange, type FlowSummary, STEP_MS } from '../model/flow/summary.ts';
import { formatLocalDateKey } from '../model/history/time.ts';
import {
  formatHistoryAgentKey,
  HISTORY_FLUSH_INTERVAL_MS,
  type HistoryAgentKey,
  type HistoryDayRecord,
  parseHistoryAgentAddress,
} from '../model/history/types.ts';
import { isValidEpochMs } from '../model/time.ts';
import type { Body, LiveInput } from '../model/types.ts';

type Load = (
  nowMs: number,
  onReadFailure: (reason: string, dateKey: string) => void,
) => Promise<readonly HistoryDayRecord[]>;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

type Input = {
  readonly terminals: readonly Pick<
    LiveInput['terminals'][number],
    'address' | 'createdMs' | 'state'
  >[];
};

/** Per-window live history. Only immutable, precomputed summaries reach render. */
export class FlowRecord {
  private generation = 0;
  private input: Input | null = null;
  private bodies: readonly Body[] | null = null;
  private agents = new Map<string, HistoryAgentKey>();
  private ready = new Map<string, FlowWindows>();
  private empty = flowWindows(0, []);
  private readAt = -Infinity;
  private readonly load: Load;
  private failure: string | undefined;
  private failedDays: readonly string[] = [];
  private warnings = new Map<FlowRange, string | undefined>();
  constructor(
    load: Load = (now, onReadFailure) => loadRecentHistory(now, undefined, { onReadFailure }),
  ) {
    this.load = load;
  }

  /** A body is matched by its address and start time, so a newer snapshot of the same
   * agent keeps its reading and a restarted agent never inherits one. */
  summary(body: Body, range: FlowRange, nowMs: number): FlowSummary {
    const agent = agentKey(body.address, body.createdMs);
    const data = agent ? this.ready.get(formatHistoryAgentKey(agent)) : undefined;
    const at = Math.floor(nowMs / STEP_MS) * STEP_MS;
    if (this.empty[range].endMs !== at) {
      this.empty = flowWindows(nowMs, []);
      this.warnings.clear();
    }
    // One step old is the last reading, kept while the files are read again.
    const known = data?.[range];
    const age = known ? at - known.endMs : -1;
    const summary = known && age >= 0 && age <= STEP_MS ? known : this.empty[range];
    if (!(this.failure || this.failedDays.length)) return summary;
    if (!this.warnings.has(range))
      this.warnings.set(range, this.failure ?? warning(this.failedDays, this.empty[range]));
    const readFailure = this.warnings.get(range);
    return readFailure ? { ...summary, readFailure } : summary;
  }

  reset(): void {
    if (!this.input) return;
    this.generation++;
    this.agents.clear();
    this.ready.clear();
    this.failure = undefined;
    this.failedDays = [];
    this.warnings.clear();
    this.input = null;
    this.bodies = null;
    this.readAt = -Infinity;
  }

  /** Called from the existing visible-window tick, independently of recording. */
  tick(
    input: Input | null,
    bodies: readonly Body[],
    nowMs: number,
    cx: Pick<Context, 'spawn' | 'notify'>,
  ): void {
    if (!(input && bodies.length && isValidEpochMs(nowMs))) {
      this.reset();
      return;
    }
    const changed = (this.input !== input || this.bodies !== bodies) && this.bind(input, bodies);
    const at = Math.floor(nowMs / STEP_MS) * STEP_MS;
    if (
      !changed &&
      this.readAt <= nowMs &&
      nowMs - this.readAt < HISTORY_FLUSH_INTERVAL_MS &&
      this.readAt >= at
    )
      return;
    this.readAt = nowMs;
    const generation = ++this.generation;
    const targets = this.agents;
    if (!targets.size) return;
    cx.spawn(async (task) => {
      let records: readonly HistoryDayRecord[];
      let failure: string | undefined;
      const days = new Set<string>();
      try {
        records = await this.load(nowMs, (_reason, day) => {
          days.add(day);
        });
      } catch {
        failure = 'Local history could not be loaded.';
        records = [];
      }
      const next = new Map<string, FlowWindows>();
      let slice = Date.now();
      for (const [id, agent] of targets) {
        if (this.generation !== generation) return;
        const compute = liveWindows(records, agent, nowMs);
        let result = compute.next();
        while (!result.done) {
          if (Date.now() - slice >= 2) {
            await task.sleep(1);
            if (this.generation !== generation) return;
            slice = Date.now();
          }
          result = compute.next();
        }
        next.set(id, result.value);
      }
      if (this.generation !== generation) return;
      this.failure = failure;
      this.failedDays = [...days].sort();
      this.warnings.clear();
      this.ready = next;
      task.notify();
    });
  }

  private bind(input: Input, bodies: readonly Body[]): boolean {
    this.input = input;
    this.bodies = bodies;
    const byAddress = new Map<string, HistoryAgentKey | null>();
    for (const terminal of input.terminals) {
      if (terminal.state !== 'live') continue;
      const agent = agentKey(terminal.address, terminal.createdMs);
      byAddress.set(terminal.address, byAddress.has(terminal.address) ? null : agent);
    }
    const agents = new Map<string, HistoryAgentKey>();
    for (const body of bodies) {
      const agent = byAddress.get(body.address);
      if (agent) agents.set(formatHistoryAgentKey(agent), agent);
    }
    const changed =
      agents.size !== this.agents.size ||
      Array.from(agents.keys()).some((id) => !this.agents.has(id));
    this.agents = agents;
    for (const id of this.ready.keys()) if (!agents.has(id)) this.ready.delete(id);
    return changed;
  }
}

function agentKey(address: string, since: number | null | undefined) {
  return isValidEpochMs(since) && since > 0 ? parseHistoryAgentAddress(address, since) : null;
}

// Files follow local midnight. A range ending at midnight excludes the new day.
function warning(days: readonly string[], window: FlowSummary) {
  const first = formatLocalDateKey(window.startMs);
  const last = formatLocalDateKey(window.endMs - 1);
  const affected = days.filter((day) => day >= first && day <= last);
  const latest = affected.at(-1);
  if (!latest) return undefined;
  const label = `${MONTHS[Number(latest.slice(5, 7)) - 1]} ${Number(latest.slice(8))}`;
  return affected.length === 1
    ? `The record for ${label} cannot be read.`
    : `${affected.length} daily records cannot be read. The latest is ${label}.`;
}
