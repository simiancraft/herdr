import { expect, test } from 'bun:test';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

interface Parts {
  begin(): void;
  part(id: string, key: readonly unknown[], draw: () => unknown): unknown;
  flush(cx: unknown): void;
  release(): void;
}

await installKitStandin();
const { StillParts } = await importMod<{ StillParts: new () => Parts }>('runtime/still-parts.ts');

function harness() {
  const parts = new StillParts();
  const live = new Set<object>();
  let made = 0;
  const cx = {
    new(ViewClass: NestedViewClass, props: unknown) {
      made += 1;
      const view = {
        drawn: nestedView(ViewClass, props).render(),
        release: () => live.delete(view),
      };
      live.add(view);
      return view;
    },
  };
  let drawn = 0;
  return {
    parts,
    live,
    made: () => made,
    drawn: () => drawn,
    frame(keys: Record<string, readonly unknown[]>) {
      parts.begin();
      const shown = Object.entries(keys).map(([id, key]) =>
        parts.part(id, key, () => {
          drawn += 1;
          return `${id}:${key.join()}`;
        }),
      );
      parts.flush(cx);
      return shown;
    },
  };
}

test('a part that stays the same is drawn by its own view from then on', () => {
  const h = harness();
  expect(h.frame({ a: [1] })).toEqual(['a:1']);
  expect(h.made()).toBe(0);
  h.frame({ a: [1] });
  expect(h.made()).toBe(1);
  const before = h.drawn();
  expect(h.frame({ a: [1] })).toEqual([[...h.live][0]]);
  expect(h.frame({ a: [1] })).toEqual([[...h.live][0]]);
  expect(h.drawn()).toBe(before);
});

test('a changed part shows its new content in the same frame, and its old view goes', () => {
  const h = harness();
  h.frame({ a: [1] });
  h.frame({ a: [1] });
  expect(h.live.size).toBe(1);
  expect(h.frame({ a: [2] })).toEqual(['a:2']);
  expect(h.live.size).toBe(0);
  h.frame({ a: [2] });
  expect(h.frame({ a: [2] })).toMatchObject([{ drawn: 'a:2' }]);
});

test('a part that changes in every frame never gets a view', () => {
  const h = harness();
  for (let i = 0; i < 5; i += 1) h.frame({ a: [i] });
  expect(h.made()).toBe(0);
});

test('views go when their part leaves the screen and when the window closes', () => {
  const h = harness();
  h.frame({ a: [1], b: [1] });
  h.frame({ a: [1], b: [1] });
  expect(h.live.size).toBe(2);
  h.frame({ b: [1] });
  expect(h.live.size).toBe(1);
  h.parts.release();
  expect(h.live.size).toBe(0);
});
