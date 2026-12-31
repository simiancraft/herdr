import { describe, expect, test } from 'bun:test';
import type {
  ActivityInput,
  ActivityRange,
  ActivityView,
} from '../../../../src/mods/simian-space/model/activity/types.ts';
import {
  ActivityBuilder,
  type ActivityRequest,
} from '../../../../src/mods/simian-space/runtime/activity-builder.ts';
import { taskTracker } from '../settle.ts';

const now = Date.parse('2026-06-16T09:00:00Z');

/** A host whose sleeps last until they are let go, so a test stands between two slices. */
function harness(prepare?: (view: ActivityView) => Iterable<void>) {
  const { track, settled } = taskTracker();
  const sleeping: { readonly ms: number; readonly wake: () => void }[] = [];
  let notified = 0;
  const builder = new ActivityBuilder(prepare);
  const task = {
    sleep: (ms: number) =>
      new Promise<void>((resolve) => {
        sleeping.push({ ms, wake: resolve });
      }),
    notify: () => {
      notified += 1;
    },
  };
  type Host = Parameters<typeof builder.start>[0];
  const host = { spawn: (run: (cx: typeof task) => Promise<void>) => track(run(task)) };
  builder.start(host as unknown as Host);
  return {
    builder,
    notified: () => notified,
    pauses: () => sleeping.map((item) => item.ms),
    /** Lets every pause end, one after the other, until the build is done. */
    finish: async () => {
      let isDone = false;
      const end = settled().then(() => {
        isDone = true;
      });
      while (!isDone) {
        sleeping.shift()?.wake();
        await Promise.resolve();
      }
      await end;
    },
  };
}

function request(
  key: unknown,
  range: ActivityRange = '24h',
  source: ActivityRequest['source'] = 'live',
): ActivityRequest & { readonly inputs: () => number } {
  let inputs = 0;
  return {
    source,
    range,
    parts: [key],
    input: (): ActivityInput => {
      inputs += 1;
      return { days: [], factories: [], agents: [], nowMs: now, range, lastVisitMs: null };
    },
    inputs: () => inputs,
  };
}

describe('runtime/activity-builder', () => {
  test('builds beside the drawing: no view at first, then the same one every time', async () => {
    const h = harness();
    const first = request('a');
    expect(h.builder.read(first)).toBeNull();
    expect(h.builder.read(first)).toBeNull();
    await h.finish();
    expect(h.notified()).toBe(1);
    const view = h.builder.read(request('a'));
    expect(view?.axis.range).toBe('24h');
    expect(h.builder.read(request('a'))).toBe(view);
    expect(first.inputs()).toBe(1);
  });

  test('the last view stays until the next one is ready, also over a change of range', async () => {
    const h = harness();
    h.builder.read(request('a'));
    await h.finish();
    const day = h.builder.read(request('a'));
    expect(h.builder.read(request('a', '1h'))).toBe(day);
    await h.finish();
    expect(h.builder.read(request('a', '1h'))?.axis.range).toBe('1h');
  });

  test('a view of Demo is never shown in Live', async () => {
    const h = harness();
    h.builder.read(request('a', '24h', 'demo'));
    await h.finish();
    expect(h.builder.read(request('a', '24h', 'demo'))).not.toBeNull();
    expect(h.builder.read(request('a', '24h', 'live'))).toBeNull();
  });

  test('a record that changes all the time is built from its newest state only', async () => {
    const h = harness();
    h.builder.read(request('a'));
    await h.finish();
    const changes = Array.from({ length: 5 }, (_, index) => request(index));
    for (const change of changes) h.builder.read(change);
    await h.finish();
    expect(changes.map((change) => change.inputs())).toEqual([0, 0, 0, 0, 1]);
  });

  test('a finished view is prepared before it is shown', async () => {
    const seen: string[] = [];
    const h = harness(function* (view) {
      seen.push(view.axis.range);
      yield;
      seen.push(h.builder.read(request('a')) === null ? 'not shown yet' : 'shown');
    });
    h.builder.read(request('a'));
    await h.finish();
    expect(seen).toEqual(['24h', 'not shown yet']);
  });

  test('after close nothing is built and nothing is notified', async () => {
    const h = harness();
    h.builder.read(request('a'));
    h.builder.close();
    await h.finish();
    expect(h.notified()).toBe(0);
    expect(h.builder.read(request('a'))).toBeNull();
    expect(h.pauses()).toEqual([]);
  });
});
