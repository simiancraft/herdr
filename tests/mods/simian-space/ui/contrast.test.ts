import { describe, expect, test } from 'bun:test';

import { installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const { contrastRatio, quietInk, readableInk } = await import(
  '../../../../src/mods/simian-space/ui/tokens.ts'
);

const SURFACE = '#121b2e';
const MINIMUM = 4.5;
const DARK_INKS = ['#1d4ed8', '#15803d', '#b91c1c', '#92400e'] as const;
const DEFAULT_INKS = ['#4cd49b', '#f2a93b', '#69a7ff', '#e85c68'] as const;

function channelsOf(color: string): number[] {
  return [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
}

function dominantChannel(color: string): number {
  const channels = channelsOf(color);
  return channels.indexOf(Math.max(...channels));
}

describe('contrastRatio', () => {
  test('black on white is 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
  });

  test('ignores the alpha digits', () => {
    expect(contrastRatio('#00000000', '#ffffffff')).toBeCloseTo(21);
  });
});

describe('readableInk', () => {
  test('returns a readable ink unchanged', () => {
    expect(readableInk('#4cd49b', SURFACE, MINIMUM)).toBe('#4cd49b');
  });

  test('keeps the default inks unchanged', () => {
    for (const ink of DEFAULT_INKS) {
      expect(readableInk(ink, SURFACE, MINIMUM)).toBe(ink);
    }
  });

  test('lightens dark inks until they are readable', () => {
    for (const ink of DARK_INKS) {
      const fixed = readableInk(ink, SURFACE, MINIMUM);
      expect(fixed).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrastRatio(fixed, SURFACE)).toBeGreaterThanOrEqual(MINIMUM);
      expect(dominantChannel(fixed)).toBe(dominantChannel(ink));
    }
  });

  test('drops the alpha of eight digit colors', () => {
    const fixed = readableInk('#15803dff', SURFACE, MINIMUM);
    expect(fixed).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastRatio(fixed, SURFACE)).toBeGreaterThanOrEqual(MINIMUM);
  });
});

describe('quietInk', () => {
  test('brings bright and dark inks to one contrast, never below the least', () => {
    for (const ink of ['#fcea5a', '#64edb3', '#e57d10', '#9fb4ff', '#ffffff'] as const) {
      const ratio = contrastRatio(quietInk(ink, '#060913', 3.2), '#060913');
      expect(ratio).toBeGreaterThanOrEqual(3.2);
      expect(ratio).toBeLessThan(4);
    }
    expect(quietInk('#45494d', '#060913', 3.2)).toBe('#45494d');
  });
});
