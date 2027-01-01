/**
 * What Activity shows: the stored days, kept current, and one built view that is kept until
 * something in it changed. Demo gets its invented record through the same builder.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import type { ActivityInput, ActivityRange, ActivityView } from '../model/activity/types.ts';
import { buildDemoActivity } from '../model/demo/activity-data.ts';
import type { HistoryDayRecord } from '../model/history/types.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { ActivityBuilder, type PrepareActivity } from './activity-builder.ts';
import { type LoadDays, StoredDays } from './stored-days.ts';

/** What is recorded and not stored yet, and a number that grows with every change in it. */
export interface UnsavedHistory {
  readonly recordedChanges: number;
  /** Says that the last save failed. */
  readonly saveFailure: string | undefined;
  unsavedRecords(): readonly HistoryDayRecord[];
}

/** The view, or null while there is none yet; and what could not be read or saved. */
export interface ActivityReading {
  readonly view: ActivityView | null;
  readonly readFailure: string | undefined;
  readonly saveFailure: string | undefined;
}

const STORED_DAYS = 14;

/** How long a view stays as it is while only the clock moves. */
const CLOCK_STEP_MS: Record<ActivityRange, number> = {
  '1h': 15_000,
  '24h': 60_000,
  '14d': 60_000,
};

export class ActivityRecord {
  private agents: { readonly bodies: AgentInput; readonly key: string } | null = null;
  private readonly builder: ActivityBuilder;
  private readonly stored: StoredDays;

  constructor(prepare?: PrepareActivity, load?: LoadDays) {
    this.builder = new ActivityBuilder(prepare);
    this.stored = new StoredDays(STORED_DAYS, load);
  }

  /** Views are built only after this, beside the drawing. */
  start(cx: Pick<AsyncContext, 'spawn'>): void {
    this.builder.start(cx);
  }

  /** Reads the stored days the first time Activity can be seen; later calls do nothing. */
  open(nowMs: number, cx: Pick<Context, 'spawn'>): void {
    this.stored.open(nowMs, cx);
  }

  close(): void {
    this.stored.close();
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
    const { days } = this.stored;
    const { saveFailure } = unsaved;
    if (days === null) return { view: null, readFailure: undefined, saveFailure };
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
    const readFailure =
      view === null ? undefined : this.stored.readFailure(view.axis.fromMs, view.axis.toMs);
    return { view, readFailure, saveFailure };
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
    return { view, readFailure: undefined, saveFailure: undefined };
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
