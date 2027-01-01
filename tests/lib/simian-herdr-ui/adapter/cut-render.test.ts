import { describe, expect, test } from 'bun:test';
import { CutRender } from '../../../../src/lib/simian-herdr-ui/adapter/cut-render.ts';
import { cutShort } from '../cut-short.ts';

function guarded() {
  let cuts = 0;
  const guard = new CutRender(() => {
    cuts += 1;
  });
  return {
    guard,
    cut: () => cutShort((hold) => guard.draw(hold)),
    /** Looks until a render is asked for, or null when none is. */
    looks: (most = 200) => {
      for (let n = 1; n <= most; n += 1) if (guard.look()) return n;
      return null;
    },
    cuts: () => cuts,
  };
}

describe('CutRender', () => {
  test('asks for nothing while renders finish', () => {
    const { guard, looks, cuts } = guarded();
    expect(looks()).toBeNull();
    for (let n = 0; n < 5; n += 1) expect(guard.draw(() => n)).toBe(n);
    expect(looks()).toBeNull();
    expect(cuts()).toBe(0);
  });

  test('asks for one render after a cut one, and no second time before it was drawn', () => {
    const { guard, cut, looks, cuts } = guarded();
    cut();
    expect(looks()).toBe(1);
    expect(looks()).toBeNull();
    guard.draw(() => 'whole');
    expect(looks()).toBeNull();
    expect(cuts()).toBe(1);
  });

  test('waits twice as long after each further cut, up to 32 looks, and a finished render ends that', () => {
    const { guard, cut, looks, cuts } = guarded();
    const waits = Array.from({ length: 8 }, () => {
      cut();
      return looks();
    });
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 32, 32]);
    guard.draw(() => 'whole');
    cut();
    expect(looks()).toBe(1);
    expect(cuts()).toBe(9);
  });

  test('counts a cut that the next render finds before the watch does', () => {
    const { guard, cut, looks, cuts } = guarded();
    cut();
    guard.draw(() => 'whole');
    expect(cuts()).toBe(1);
    expect(looks()).toBeNull();
  });

  test('passes a thrown error on and does not ask for the same fault again', () => {
    const { guard, looks, cuts } = guarded();
    expect(() =>
      guard.draw(() => {
        throw new Error('broken');
      }),
    ).toThrow('broken');
    expect(looks()).toBeNull();
    expect(cuts()).toBe(0);
  });
});
