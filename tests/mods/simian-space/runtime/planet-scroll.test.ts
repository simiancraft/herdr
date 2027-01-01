import { beforeEach, describe, expect, test } from 'bun:test';
import { importMod, installKitStandin, resetHerdrMock, scrollMock } from '../kit-standin.ts';

await installKitStandin();
const { PlanetScroll } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/planet-scroll.ts')
>('runtime/planet-scroll.ts');

const MOONS = () => ['a', 'b', 'c'];

/** The page with one visit begun, and what was asked of its handles. */
function begun() {
  const scroll = new PlanetScroll();
  let redraws = 0;
  const cx = {
    notify: () => {
      redraws += 1;
    },
  };
  scroll.tend();
  return {
    scroll,
    frame: (planet: string, focused: string | null) => scroll.frame(planet, focused, MOONS),
    tend: () => scroll.tend(cx),
    redraws: () => redraws,
    asked: scrollMock.inspectorScrollToCalls,
  };
}

describe('runtime/planet-scroll', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  test('every visit has handles of its own, and those of the last one end after its frame', () => {
    const { scroll, frame, tend } = begun();
    const first = frame('p', null);
    expect(first).not.toBeNull();
    expect(frame('p', null)).toBe(first);
    tend();
    const second = frame('q', null);
    expect(second?.page).not.toBe(first?.page);
    const ended = first?.page as unknown as { readonly released: boolean };
    expect(ended.released).toBe(false);
    tend();
    expect(ended.released).toBe(true);
    scroll.leave();
    expect(frame('q', null)?.page).not.toBe(second?.page);
    scroll.release();
  });

  test('a visit that finds no new handles brings the old ones to the top', () => {
    const { frame, asked } = begun();
    const first = frame('p', null);
    expect(frame('q', null)).toBe(first);
    expect(asked).toEqual([0, 0]);
  });

  test('scrolls once for each control on the page, also to the row of a moon, and draws once more', () => {
    const { frame, tend, redraws, asked } = begun();
    frame('p', 'top-needs-you');
    expect(asked).toEqual([]);
    frame('p', 'planet-terminal-p');
    frame('p', 'planet-terminal-p');
    expect(asked).toEqual([2]);
    frame('p', 'orbit-moon-c');
    expect(asked).toEqual([2, 2, 2]);
    tend();
    tend();
    expect(redraws()).toBe(1);
    frame('p', null);
    frame('p', 'orbit-moon-b');
    expect(asked.slice(3)).toEqual([2, 1]);
    frame('p', 'mini-universe');
    expect(asked).toHaveLength(5);
  });
});
