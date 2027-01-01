import { describe, expect, test } from 'bun:test';
import {
  areMoonsClearOfEachOther,
  computeHelperPillRect,
  HELPER_PILL_HEIGHT_PX,
  HELPER_PILL_RESERVED_WIDTH_PX,
  isMoonClearOfPill,
  layoutPlanetMoons,
  MOON_BASE_THETA,
  MOON_CLEARANCE_PX,
  MOON_DIAMETER_CARD,
  MOON_LAYOUT_CACHE_MAX,
  MOON_MARK_OVERHANG_PX,
  planetMoonLayoutCacheSize,
  selectOrbitalMoons,
} from '../../../../../src/mods/simian-space/model/body/moon-layout.ts';

describe('layoutPlanetMoons', () => {
  test('pins orbital moon and reserved helper-pill constants and proves old fixed angle overlaps at 650', () => {
    expect([
      MOON_BASE_THETA,
      MOON_DIAMETER_CARD,
      MOON_MARK_OVERHANG_PX,
      MOON_CLEARANCE_PX,
      HELPER_PILL_HEIGHT_PX,
      HELPER_PILL_RESERVED_WIDTH_PX,
    ]).toEqual([-0.66, 26, 4, 4, 21, 184]);

    // Proof that today's old fixed placement (-0.66 + 2pi/3) overlaps the helper pill at 650
    // on a system card (frameSize = 140):
    const oldBottomTheta = MOON_BASE_THETA + (2 * Math.PI) / 3;
    const oldCardR = (140 - MOON_DIAMETER_CARD) / 2;
    const oldCardMoon1 = {
      left: Math.round(oldCardR * (1 + Math.cos(oldBottomTheta))),
      top: Math.round(oldCardR * (1 + Math.sin(oldBottomTheta))),
    };
    expect(isMoonClearOfPill(oldCardMoon1, MOON_DIAMETER_CARD, computeHelperPillRect(140))).toBe(
      false,
    );
  });

  test('keeps 1-6 direct moons clear of the reserved pill and each other at 650 and 1600', () => {
    // Every 1..6 count at 650x535 (140 & 169) and 1600x960 (247 & 320)
    // places ALL n moons with >= 4px clearance from the reserved pill and between every pair of moons.
    for (const frameSize of [140, 169, 247, 320]) {
      const pill = computeHelperPillRect(frameSize);
      for (let n = 1; n <= 6; n += 1) {
        const layout = layoutPlanetMoons({
          frameSize,
          moonCount: n,
          hasHelperPill: true,
        });
        expect(layout.positions).toHaveLength(n);
        for (const p of layout.positions) {
          expect(isMoonClearOfPill(p, layout.diameter, pill)).toBe(true);
        }
        for (let i = 0; i < layout.positions.length; i += 1) {
          for (let j = i + 1; j < layout.positions.length; j += 1) {
            const a = layout.positions[i];
            const b = layout.positions[j];
            expect(a && b ? areMoonsClearOfEachOther(a, b, layout.diameter) : false).toBe(true);
          }
        }
      }
    }
  });

  test('preserves exact default ring angles for 1-10 moons on a wide card', () => {
    for (let n = 1; n <= 10; n += 1) {
      const wide = layoutPlanetMoons({
        frameSize: 664,
        moonCount: n,
        hasHelperPill: true,
      });
      expect(wide.mode).toBe('default');
      expect(wide.positions).toHaveLength(n);
      const r = (664 - MOON_DIAMETER_CARD) / 2;
      for (let i = 0; i < n; i += 1) {
        const theta = MOON_BASE_THETA + (i * 2 * Math.PI) / n;
        expect(wide.positions[i]?.left).toBe(Math.round(r * (1 + Math.cos(theta))));
        expect(wide.positions[i]?.top).toBe(Math.round(r * (1 + Math.sin(theta))));
      }
    }
  });

  test('uses Strategy B: smallest rotation first, then even open-arc distribution', () => {
    // Strategy B: smallest rotation when full circle can clear (frame 239 n=3), then open arc (n=5)
    expect(layoutPlanetMoons({ frameSize: 239, moonCount: 3, hasHelperPill: true }).mode).toBe(
      'rotated',
    );
    expect(layoutPlanetMoons({ frameSize: 239, moonCount: 5, hasHelperPill: true }).mode).toBe(
      'arc',
    );
  });

  test('caps 7-10 moons and tight frames only when geometry requires while keeping pill clearance', () => {
    // 7-10 moons: show all that fit with >= 4px clearance; cap only when geometry requires
    const crowded = layoutPlanetMoons({
      frameSize: 150,
      moonCount: 10,
      hasHelperPill: true,
    });
    expect(crowded.positions.length).toBe(8);
    expect(crowded.mode).toBe('arc');
    for (const p of crowded.positions) {
      expect(isMoonClearOfPill(p, crowded.diameter, computeHelperPillRect(150))).toBe(true);
    }

    const cardMinSix = layoutPlanetMoons({
      frameSize: 120,
      moonCount: 6,
      hasHelperPill: true,
    });
    expect(cardMinSix.positions.length).toBe(5);
    expect(cardMinSix.mode).toBe('arc');
  });

  test('breaks rotation-step ties counter-clockwise (-absDelta) deterministically', () => {
    // When both -absDelta and +absDelta clear at the same rotation step
    // (card frame 318, n=3 ties at 26.0deg), counter-clockwise (-absDelta) wins deterministically.
    const tieLayout = layoutPlanetMoons({
      frameSize: 318,
      moonCount: 3,
      hasHelperPill: true,
    });
    expect(tieLayout.mode).toBe('rotated');
    expect(tieLayout.positions[0]?.left).toBe(210);
    expect(tieLayout.positions[0]?.top).toBe(15);
    expect((tieLayout.positions[0]?.theta ?? 0) < MOON_BASE_THETA).toBe(true);
  });
});

describe('selectOrbitalMoons', () => {
  const items = [
    { id: 'm1', blocked: false },
    { id: 'm2', blocked: false },
    { id: 'm3', blocked: true },
    { id: 'm4', blocked: false },
    { id: 'm5', blocked: true },
    { id: 'm6', blocked: false },
  ];

  test('preserves selected first, then blocked/waiting priority, in original order under cap', () => {
    expect(
      selectOrbitalMoons(
        items,
        3,
        (m) => m.blocked,
        (m) => m.id === 'm6',
      ).map((m) => m.id),
    ).toEqual(['m3', 'm5', 'm6']);
  });

  test('never exceeds the geometric cap even when priority items outnumber it', () => {
    expect(
      selectOrbitalMoons(
        items,
        2,
        () => true,
        (m) => m.id === 'm4',
      ).map((m) => m.id),
    ).toEqual(['m1', 'm4']);
  });
});

describe('layoutPlanetMoons cache', () => {
  test('returns identical deeply frozen layout for equivalent normalized keys', () => {
    const first = layoutPlanetMoons({ frameSize: 239.2, moonCount: 5 });
    const second = layoutPlanetMoons({
      frameSize: 239.4,
      moonCount: 5,
      hasHelperPill: true,
    });
    expect(second).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.positions)).toBe(true);
    expect(Object.isFrozen(first.positions[0])).toBe(true);
    expect(Object.isFrozen(first.pillRect)).toBe(true);
  });

  test('distinguishes hasHelperPill, moonCount, and frameSize in the cache key', () => {
    const withPill140 = layoutPlanetMoons({
      frameSize: 140,
      moonCount: 3,
      hasHelperPill: true,
    });
    const noPill140 = layoutPlanetMoons({
      frameSize: 140,
      moonCount: 3,
      hasHelperPill: false,
    });
    expect(withPill140).not.toBe(noPill140);
    expect(withPill140.pillRect).not.toBeNull();
    expect(noPill140.pillRect).toBeNull();
    expect(withPill140.mode).toBe('rotated');
    expect(noPill140.mode).toBe('default');
    expect(withPill140.positions).not.toEqual(noPill140.positions);

    const noPill141 = layoutPlanetMoons({
      frameSize: 141,
      moonCount: 3,
      hasHelperPill: false,
    });
    const withPill141 = layoutPlanetMoons({
      frameSize: 141,
      moonCount: 3,
      hasHelperPill: true,
    });
    expect(noPill141).not.toBe(withPill141);
    expect(noPill141.pillRect).toBeNull();
    expect(withPill141.pillRect).not.toBeNull();
    expect(noPill141.mode).toBe('default');
    expect(withPill141.mode).toBe('rotated');
    expect(noPill141.positions).not.toEqual(withPill141.positions);

    const countTwo = layoutPlanetMoons({ frameSize: 260, moonCount: 2 });
    const countThree = layoutPlanetMoons({ frameSize: 260, moonCount: 3 });
    expect(countTwo).not.toBe(countThree);
    expect(countTwo.positions).toHaveLength(2);
    expect(countThree.positions).toHaveLength(3);

    const frame265 = layoutPlanetMoons({ frameSize: 265, moonCount: 3 });
    expect(countThree).not.toBe(frame265);
    expect(countThree.positions).not.toEqual(frame265.positions);
  });

  test('evicts oldest entries to stay within MOON_LAYOUT_CACHE_MAX', () => {
    for (let f = 200; f < 200 + MOON_LAYOUT_CACHE_MAX + 50; f += 1) {
      layoutPlanetMoons({ frameSize: f, moonCount: 4, hasHelperPill: true });
    }
    expect(planetMoonLayoutCacheSize()).toBe(MOON_LAYOUT_CACHE_MAX);
  });
});
