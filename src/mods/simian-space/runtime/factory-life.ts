/**
 * The top of an opened factory in one window: the chosen tab, axis, and fold, what has been
 * worked out from the records, and the presses the kit reports without a context.
 */

import type { Context, NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { demoRecordState } from '../model/demo/factory-records.ts';
import {
  createLifeScoreReader,
  type Gate,
  keptOf,
  type LifeScore,
  type LifeSubject,
} from '../model/factory/life.ts';
import { createLifeWeekReader, type LifeFlow, type LifeWeek } from '../model/factory/life-week.ts';
import type { ResolvedFactoryLook } from '../model/factory/looks.ts';
import type { ScoreAxis } from '../model/factory/race.ts';
import type { FactoryRecordState } from '../model/factory/record-progress.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderLifeBlock, renderLifeWaiting } from '../views/factory/life/block.ts';
import { lifeRowHeight, renderLifeRow } from '../views/factory/life/row.ts';
import type { LifeHandlers, LifeProps, LifeTab } from '../views/factory/life/types.ts';

/** Where the records of live factories come from. */
export interface LifeSource {
  readonly record: (factoryId: string) => FactoryRecordState;
  readonly repositories: (factoryId: string) => readonly string[];
  readonly retry: (factoryId: string, cx: Context) => void;
}

export interface LifeRequest {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly snapshot: SimianSpaceSnapshot;
  readonly openedId: string;
  readonly looks: ReadonlyMap<string, ResolvedFactoryLook>;
  readonly pictures: ReadonlyMap<string, string> | undefined;
  readonly rowWidth: number;
  readonly blockWidth: number;
  readonly nowMs: number;
  readonly openFactory: (factoryId: string, cx: Context) => void;
  readonly openUrl: (url: string, cx: Context) => void;
}

export interface LifeZones {
  readonly rowZone: NativeElement;
  readonly rowHeight: number;
  /** `null` while folded. */
  readonly blockZone: NativeElement | null;
}

/** How long one turn may count before it leaves the rest to the next. */
const SLICE_MS = 25;
/** A record's state is asked for again after this long. */
const STATE_AGE_MS = 1000;
const HOUR_MS = 3_600_000;
const UNREAD: FactoryRecordState = { kind: 'waiting', on: 'file' };

interface Wanted {
  readonly snapshot: SimianSpaceSnapshot;
  readonly openedId: string;
  readonly nowMs: number;
}

/** What was counted for one choice of factory, tab, and axis. */
interface Prepared {
  readonly key: readonly unknown[];
  readonly mode: SimianSpaceSnapshot['mode'];
  readonly openedId: string;
  readonly tab: LifeTab;
  readonly axis: ScoreAxis;
  readonly subjects: readonly LifeSubject[];
  readonly score: LifeScore;
  readonly week: LifeWeek | null;
  readonly flow: LifeFlow | null;
}

export class FactoryLife {
  private tab: LifeTab = 'merged';
  private axis: ScoreAxis = 'age';
  private folded = false;
  private readonly scores = createLifeScoreReader();
  private readonly weeks = createLifeWeekReader();
  private pending: ((cx: Context) => void) | null = null;
  private readonly source: LifeSource | null;
  private wanted: Wanted | null = null;
  private readonly states = new Map<
    string,
    { readonly readMs: number; readonly state: FactoryRecordState }
  >();
  private ready: Prepared | null = null;

  constructor(source: LifeSource | null = null) {
    this.source = source;
  }

  /**
   * Carries out the last press on a line, a tick, or a tile, and counts what is waiting. While
   * no factory is open there is nothing to count.
   */
  flush(cx: Context, open = true): void {
    if (!open) {
      this.pending = null;
      this.wanted = null;
      return;
    }
    const pending = this.pending;
    this.pending = null;
    pending?.(cx);
    if (this.prepare()) cx.notify();
  }

  /**
   * Passes over the records of the factory last drawn, for a few milliseconds, outside any
   * render. Returns whether there is something new to draw; call again until there is not.
   */
  prepare(): boolean {
    const wanted = this.wanted;
    if (wanted === null) return false;
    const start = Date.now();
    let passes = 0;
    const may: Gate = () => {
      passes += 1;
      return passes === 1 || Date.now() - start < SLICE_MS;
    };
    const subjects = this.subjects(wanted, may);
    if (subjects === null) return false;
    const key = keyOf(this.tab, this.axis, wanted, subjects);
    if (this.ready !== null && sameKey(this.ready.key, key)) return false;
    const opened = subjects.find((subject) => subject.id === wanted.openedId);
    const kept = opened === undefined ? null : keptOf(opened.state);
    const metric = this.tab === 'flow' ? 'merged' : this.tab;
    const score = this.scores(subjects, wanted.openedId, metric, this.axis, may);
    const week = kept === null ? null : this.weeks.week(kept, wanted.nowMs, may);
    const flow =
      kept === null || this.tab !== 'flow' ? null : this.weeks.flow(kept, wanted.nowMs, may);
    if (score.pending || week === undefined || flow === undefined) return false;
    this.ready = {
      key,
      mode: wanted.snapshot.mode,
      openedId: wanted.openedId,
      tab: this.tab,
      axis: this.axis,
      subjects,
      score,
      week,
      flow,
    };
    return true;
  }

  /** Draws what `prepare` has counted; reads no record item itself. */
  render(request: LifeRequest): LifeZones {
    const { snapshot, openedId, nowMs } = request;
    this.wanted = { snapshot, openedId, nowMs };
    const ready = this.ready;
    const names = snapshot.factories.map((factory) => ({
      id: factory.id,
      name: factory.name,
      state: UNREAD,
      repositories: [],
    }));
    // Until these very factories have been counted, the row claims no age.
    const counted =
      ready !== null &&
      ready.mode === snapshot.mode &&
      ready.subjects.length === names.length &&
      ready.subjects.every((subject, i) => subject.id === names[i]?.id);
    const shown =
      counted && ready.openedId === openedId && ready.tab === this.tab && ready.axis === this.axis
        ? ready
        : null;
    const props: LifeProps = {
      t: request.t,
      kit: request.kit,
      width: request.rowWidth,
      subjects: counted ? ready.subjects : names,
      openedId,
      looks: request.looks,
      tab: this.tab,
      axis: this.axis,
      folded: this.folded,
      nowMs,
      handlers: this.handlers(request),
    };
    const rowZone = renderLifeRow(props, request.pictures, counted);
    const rowHeight = lifeRowHeight(request.rowWidth);
    if (this.folded) return { rowZone, rowHeight, blockZone: null };
    const blockZone =
      shown === null
        ? renderLifeWaiting(props.t)
        : renderLifeBlock({
            ...props,
            width: request.blockWidth,
            subjects: shown.subjects,
            score: shown.score,
            week: shown.week,
            flow: shown.flow,
          });
    return { rowZone, rowHeight, blockZone };
  }

  /** The factories with their record states, or `null` while some are still to be read. */
  private subjects({ snapshot, nowMs }: Wanted, may: Gate): LifeSubject[] | null {
    const demo = snapshot.mode === 'demo';
    const subjects: LifeSubject[] = [];
    let waiting = false;
    for (const factory of snapshot.factories) {
      const kept = `${snapshot.mode}:${factory.id}`;
      let known = this.states.get(kept);
      const due = known === undefined || Date.now() - known.readMs >= STATE_AGE_MS;
      if (due && may()) {
        const state = demo
          ? demoRecordState(factory.id, factory.repository, nowMs)
          : (this.source?.record(factory.id) ?? UNREAD);
        known = { readMs: Date.now(), state };
        this.states.set(kept, known);
      }
      if (known === undefined) {
        waiting = true;
        continue;
      }
      subjects.push({
        id: factory.id,
        name: factory.name,
        state: known.state,
        repositories: demo ? [factory.repository] : (this.source?.repositories(factory.id) ?? []),
      });
    }
    return waiting ? null : subjects;
  }

  private handlers(request: LifeRequest): LifeHandlers {
    // A press counts at once when it can, so that the next render already has it.
    const redraw = (cx: Context) => {
      this.prepare();
      cx.notify();
    };
    return {
      onTab: (tab, cx) => {
        this.tab = tab;
        redraw(cx);
      },
      onAxis: (axis, cx) => {
        this.axis = axis;
        redraw(cx);
      },
      onFold: (cx) => {
        this.folded = !this.folded;
        redraw(cx);
      },
      onRetry: (factoryId, cx) => {
        this.source?.retry(factoryId, cx);
        this.states.delete(`${request.snapshot.mode}:${factoryId}`);
        redraw(cx);
      },
      openFactory: (factoryId) => {
        this.pending = (cx) => {
          request.openFactory(factoryId, cx);
          // Counted now, so that the next render already has it.
          if (this.wanted !== null) this.wanted = { ...this.wanted, openedId: factoryId };
        };
      },
      openPull: (repository, number) => {
        const url = `https://github.com/${repository}/pull/${number}`;
        this.pending = (cx) => request.openUrl(url, cx);
      },
    };
  }
}

/** Equal while nothing that could change the drawing has changed. */
function keyOf(
  tab: LifeTab,
  axis: ScoreAxis,
  { snapshot, openedId, nowMs }: Wanted,
  subjects: readonly LifeSubject[],
): readonly unknown[] {
  const key: unknown[] = [snapshot.mode, tab, axis, openedId, Math.floor(nowMs / HOUR_MS)];
  for (const { id, name, state, repositories } of subjects) {
    key.push(id, name, state.kind, repositories.join(' '), keptOf(state)?.record ?? null);
    if (state.kind === 'paused') key.push(state.untilMs);
    if (state.kind === 'stale' || state.kind === 'failed') key.push(state.reason);
    if (state.kind === 'waiting') key.push(state.on);
    if (state.kind === 'reading') key.push(state.from, state.reachesMs);
  }
  return key;
}

function sameKey(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((part, i) => part === b[i]);
}
