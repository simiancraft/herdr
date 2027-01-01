import { expect, test } from 'bun:test';
import { importMod, installKitStandin, runInHostRender } from '../kit-standin.ts';

await installKitStandin();
const { VisitScroll } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/visit-scroll.ts')>(
    'runtime/visit-scroll.ts',
  );

test('every visit has a handle of its own, which ends after the next one was drawn', () => {
  const scroll = new VisitScroll();
  const frame = (page: string) => runInHostRender(() => scroll.frame(page));
  // Before the first watch there is none to be had; the page draws without.
  expect(frame('a')).toBeNull();
  scroll.tend();
  const first = frame('a');
  expect(first).not.toBeNull();
  scroll.tend();
  expect(frame('a')).toBe(first);
  const ended = first as unknown as { readonly released: boolean };
  const second = frame('b');
  expect(second).not.toBe(first);
  expect(ended.released).toBe(false);
  // A third page before the next watch has none, and no handle is lost.
  expect(frame('c')).toBeNull();
  scroll.tend();
  expect(ended.released).toBe(true);
  const third = frame('c');
  expect(third).not.toBe(second);
  scroll.tend();
  // The same page on a new visit begins anew.
  scroll.leave();
  expect(frame('c')).not.toBe(third);
  const last = frame('c') as unknown as { readonly released: boolean };
  scroll.release();
  expect(last.released).toBe(true);
});
