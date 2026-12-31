/**
 * What Activity shows: the stored days read once, then kept current by the days this window
 * writes, and one built view that is kept until something in it changed. Demo gets its invented
 * record through the same builder.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import { loadRecentHistory, onHistoryDaySaved } from '../io/history.ts';
import type { ActivityInput, ActivityRange, ActivityView } from '../model/activity/types.ts';
import { buildDemoActivity } from '../model/demo/activity-data.ts';
import { formatUnreadableDays } from '../model/format/history-days.ts';
import type { HistoryDayRecord } from '../model/history/types.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { ActivityBuilder, type PrepareActivity } from './activity-builder.ts';

type Load = (
  nowMs: number,
  onReadFailure: (reason: string, dateKey: string) => void,
) => Promise<readonly HistoryDayRecord[]>;

/** What is recorded and not stored yet, and a number that grows with every change in it. */
export interface UnsavedHistory {
  readonly recordedChanges: number;
  unsavedRecords(): readonly HistoryDayRecord[];
}

/** The view, or null while there is none yet; and what could not be read. */
export interface ActivityReading {
  readonly view: ActivityView | null;
  readonly readFailure: string | undefined;
}

const STORED_DAYS = 14;

/** How long a view stays as it is while only the clock moves. */
const CLOCK_STEP_MS: Record<ActivityRange, number> = {
  '1h': 15_000,
  '24h': 60_000,
  '14d': 60_000,
};

export class ActivityRecord {
  private days: readonly HistoryDayRecord[] | null = null;
  private unreadableDays: readonly string[] = [];
  private isUnreadable = false;
  private stopListening: (() => void) | null = null;
  private agents: { readonly bodies: AgentInput; readonly key: string } | null = null;
  private readonly builder: ActivityBuilder;
  private readonly load: Load;

  constructor(
    prepare?: PrepareActivity,
    load: Load = (nowMs, onReadFailure) => loadRecentHistory(nowMs, undefined, { onReadFailure }),
  ) {
    this.builder = new ActivityBuilder(prepare);
    this.load = load;
  }

  /** Views are built only after this, beside the drawing. */
  start(cx: Pick<AsyncContext, 'spawn'>): void {
    this.builder.start(cx);
  }

  /** Reads the stored days the first time Activity can be seen; later calls do nothing. */
  open(nowMs: number, cx: Pick<Context, 'spawn'>): void {
    if (this.stopListening !== null) return;
    const saved = new Map<string, HistoryDayRecord>();
    this.stopListening = onHistoryDaySaved((record) => {
      saved.set(record.date, record);
      if (this.days !== null) this.days = replaceDay(this.days, record);
    });
    const { stopListening } = this;
    cx.spawn(async (task) => {
      const failed: string[] = [];
      let days: readonly HistoryDayRecord[] = [];
      try {
        days = await this.load(nowMs, (_reason, date) => failed.push(date));
      } catch {
        this.isUnreadable = true;
      }
      if (this.stopListening !== stopListening) return;
      for (const record of saved.values()) days = replaceDay(days, record);
      this.days = days;
      this.unreadableDays = failed.sort();
      task.notify();
    });
  }

  close(): void {
    this.stopListening?.();
    this.stopListening = null;
    this.days = null;
    this.agents = null;
    this.builder.close();
  }

  live(
    snapshot: SimianSpaceSnapshot,
    unsaved: UnsavedHistory,
    lastVisitMs: number | null,
    range: ActivityRange,
    nowMs: number,
  ): ActivityReading {
    const { days } = this;
    if (days === null) return { view: null, readFailure: undefined };
    const { bodies: agents, factories } = snapshot;
    const parts: unknown[] = [
      clockStep(nowMs, range),
      days,
      unsaved.recordedChanges,
      this.agentsKey(agents),
      lastVisitMs,
    ];
    for (const { id, name, repositoryActivity } of factories) {
      parts.push(id, name, repositoryActivity);
    }
    const view = this.builder.read({
      source: 'live',
      range,
      parts,
      input: () => ({
        days: [...days, ...unsaved.unsavedRecords()],
        factories,
        agents,
        nowMs,
        range,
        lastVisitMs,
      }),
    });
    return { view, readFailure: view === null ? undefined : this.readFailure(view) };
  }

  demoReading(snapshot: SimianSpaceSnapshot, range: ActivityRange, nowMs: number): ActivityReading {
    const { bodies: agents, capturedAtMs, factories } = snapshot;
    const view = this.builder.read({
      source: 'demo',
      range,
      parts: [clockStep(nowMs, range), capturedAtMs],
      input: () => ({
        ...buildDemoActivity(capturedAtMs, nowMs, factories),
        agents,
        nowMs,
        range,
      }),
    });
    return { view, readFailure: undefined };
  }

  private readFailure({ axis }: ActivityView): string | undefined {
    if (this.isUnreadable) return 'Local history could not be loaded.';
    return formatUnreadableDays(this.unreadableDays, axis.fromMs, axis.toMs);
  }

  private agentsKey(bodies: AgentInput): string {
    if (this.agents?.bodies !== bodies) this.agents = { bodies, key: agentsKey(bodies) };
    return this.agents.key;
  }
}

type AgentInput = ActivityInput['agents'];

function clockStep(nowMs: number, range: ActivityRange): number {
  return Math.floor(nowMs / CLOCK_STEP_MS[range]);
}

/** Everything the view reads from the agents; the snapshot is made anew far more often. */
function agentsKey(agents: AgentInput): string {
  return JSON.stringify(
    agents.map((agent) => [
      agent.id,
      agent.address,
      agent.createdMs,
      agent.label,
      agent.machineName,
      agent.status,
      agent.sinceMs,
      agent.blockedKind,
      agent.blockedRequest,
    ]),
  );
}

function replaceDay(
  days: readonly HistoryDayRecord[],
  record: HistoryDayRecord,
): readonly HistoryDayRecord[] {
  const others = days.filter((day) => day.date !== record.date);
  return [...others, record].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-STORED_DAYS);
}
