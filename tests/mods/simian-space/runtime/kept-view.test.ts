import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../kit-standin.ts';

interface Kept {
  readonly shown: boolean;
  readonly waits: boolean;
  place(key: readonly unknown[], news?: unknown): unknown;
  redraw(): boolean;
  renew(): void;
  flush(cx: unknown): void;
  release(): void;
}

await installKitStandin();
const { KeptView } = await importMod<{ KeptView: new (draw: () => unknown) => Kept }>(
  'runtime/kept-view.ts',
);

function harness() {
  const kept = new KeptView(() => 'in place');
  const made: object[] = [];
  const released: object[] = [];
  const asked: unknown[] = [];
  const cx = {
    new() {
      const view = { release: () => released.push(view) > 0 };
      made.push(view);
      return view;
    },
    notify: (target: unknown) => asked.push(target),
  };
  const frame = (key: string, host: unknown = cx, news: unknown = null) => {
    const placed = kept.place([key], news);
    kept.flush(host);
    return placed === 'in place' ? placed : 'view';
  };
  return { kept, cx, made, released, asked, frame };
}

test('a part that changed is drawn in place, then by the same view again', () => {
  const { kept, made, released, asked, frame } = harness();
  expect(['a', 'a', 'a'].map((key) => frame(key))).toEqual(['in place', 'in place', 'view']);
  expect(asked).toEqual([]);
  expect(['b', 'b', 'b'].map((key) => frame(key))).toEqual(['in place', 'in place', 'view']);
  expect(asked).toEqual(made);
  expect(made).toHaveLength(1);
  expect(released).toEqual([]);
  kept.release();
  expect(released).toEqual(made);
  expect(kept.shown).toBe(false);
});

test('a renewed part is drawn again under the same key', () => {
  const { kept, made, asked, frame } = harness();
  for (const key of ['a', 'a']) frame(key);
  expect(kept.shown).toBe(true);
  kept.renew();
  expect(kept.shown).toBe(false);
  expect(frame('a')).toBe('in place');
  expect(frame('a')).toBe('view');
  expect(asked).toEqual(made);
});

test('something new under the same key leaves the view in place and redraws it once', () => {
  const { kept, cx, made, asked } = harness();
  const [former, newer] = [{}, {}];
  const placed = (key: string, news: object) => kept.place([key], news);
  for (const _frame of ['in place', 'then a view']) {
    placed('a', former);
    kept.flush(cx);
  }
  expect(placed('a', newer)).toBe(made[0]);
  expect(kept.waits).toBe(true);
  expect(asked).toEqual([]);
  for (const _watch of ['asks', 'has nothing to ask']) kept.flush(cx);
  expect(kept.waits).toBe(false);
  expect(asked).toEqual(made);
  expect(placed('b', newer)).toBe('in place');
  expect(made).toHaveLength(1);
});

test('only a view that stands for the part can be redrawn alone', () => {
  const { kept, asked, frame } = harness();
  frame('a');
  expect(kept.redraw()).toBe(false);
  frame('a');
  expect(kept.redraw()).toBe(true);
  kept.renew();
  expect(kept.waits).toBe(false);
  expect(asked).toEqual([]);
});

test('a host without nested views gets the part in place', () => {
  const { made, frame } = harness();
  expect(['a', 'a', 'a'].map((key) => frame(key, {}))).toEqual(Array(3).fill('in place'));
  expect(made).toEqual([]);
});
