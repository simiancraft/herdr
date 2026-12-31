/**
 * Builds Activity's view beside the drawing, a few milliseconds at a time: two weeks of many
 * agents take longer than the host lets one drawing take. The last view stays until the next
 * one is ready, and a record that changes all the time is not built anew all the time.
 */

import type { AsyncContext, Context } from 'gpui-kit';
import { activitySteps } from '../model/activity/build.ts';
import type { ActivityInput, ActivityRange, ActivityView } from '../model/activity/types.ts';
import type { Steps } from '../model/steps.ts';
import { runInSlices } from './slices.ts';

/** What to build a view from, and everything it depends on. */
export interface ActivityRequest {
  /** A view of invented data is never shown in Live, nor the other way round. */
  readonly source: 'demo' | 'live';
  readonly range: ActivityRange;
  /** Two requests with equal parts get the same view. */
  readonly parts: readonly unknown[];
  readonly input: () => ActivityInput;
}

/** Work on a finished view that its first drawing would otherwise do. */
export type PrepareActivity = (view: ActivityView) => Iterable<void>;

type Host = Pick<Context | AsyncContext, 'spawn'>;

/** After a build of the same range, wait this many times as long as it took. */
const REST_FACTOR = 20;

export class ActivityBuilder {
  private host: Host | null = null;
  private built: { readonly request: ActivityRequest; readonly view: ActivityView } | null = null;
  private wanted: ActivityRequest | null = null;
  /** The request being built or waited for, or null when nothing is going on. */
  private current: ActivityRequest | null = null;
  private generation = 0;
  private restUntilMs = 0;
  private readonly prepare: PrepareActivity;

  constructor(prepare: PrepareActivity = () => []) {
    this.prepare = prepare;
  }

  start(host: Host): void {
    this.host = host;
  }

  close(): void {
    this.host = null;
    this.built = null;
    this.stop();
  }

  /** The newest view there is; a newer one is built when `request` asks for something else. */
  read(request: ActivityRequest): ActivityView | null {
    const { built, host, current } = this;
    if (built !== null && isSameRequest(built.request, request)) {
      this.stop();
      return built.view;
    }
    this.wanted = request;
    if (host !== null && (current === null || !hasSameSubject(current, request))) this.work(host);
    return built !== null && built.request.source === request.source ? built.view : null;
  }

  private stop(): void {
    this.generation += 1;
    this.wanted = null;
    this.current = null;
  }

  private work(host: Host): void {
    this.generation += 1;
    const { generation } = this;
    this.current = this.wanted;
    host.spawn(async (task) => {
      try {
        while (this.wanted !== null) {
          await task.sleep(this.restBefore(this.wanted));
          if (this.generation !== generation || this.wanted === null) return;
          const request: ActivityRequest = this.wanted;
          this.current = request;
          const built = await runInSlices(
            this.steps(request),
            task,
            () => this.generation === generation,
          );
          if (built === null) return;
          this.built = { request, view: built.value };
          this.restUntilMs = Date.now() + REST_FACTOR * built.busyMs;
          if (isSameRequest(this.wanted, request)) this.wanted = null;
          task.notify();
        }
      } finally {
        if (this.generation === generation) this.current = null;
      }
    });
  }

  private restBefore(request: ActivityRequest): number {
    const { built } = this;
    if (built === null || !hasSameSubject(built.request, request)) return 0;
    return Math.max(0, this.restUntilMs - Date.now());
  }

  private *steps(request: ActivityRequest): Steps<ActivityView> {
    const view = yield* activitySteps(request.input());
    yield* this.prepare(view);
    return view;
  }
}

function hasSameSubject(a: ActivityRequest, b: ActivityRequest): boolean {
  return a.source === b.source && a.range === b.range;
}

function isSameRequest(a: ActivityRequest | null, b: ActivityRequest): boolean {
  return (
    a !== null &&
    hasSameSubject(a, b) &&
    a.parts.length === b.parts.length &&
    a.parts.every((part, index) => Object.is(part, b.parts[index]))
  );
}
