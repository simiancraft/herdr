/**
 * Wall-clock render-time guard and evaluated skin-part ceiling across all budget scenes.
 *
 * Grounded in the Herdr host's 50 ms QuickJS render execution deadline:
 * - On Linux, QuickJS interprets UI renders roughly 15 to 25x slower than Bun/JavaScriptCore
 *   and spends ~0.035 to 0.052 ms per kit part evaluation.
 * - Keeping Linux QuickJS under 16 ms (one-third of the 50 ms host deadline, leaving margin
 *   for slower hosts) corresponds to <= 320 rendered kit skin parts per screen.
 * - For CI stability in Bun, the fastest run counts, under a generous wall-clock ceiling:
 *   20 ms for normal scenes, 35 ms for the 415-card Factory canvas.
 */

import { describe, expect, test } from 'bun:test';
import { getPartMeta } from '../../../../src/lib/simian-herdr-ui/adapter/meta.ts';
import { fastestMs } from '../../../fastest-ms.ts';
import { installKitStandin, measureRender, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();

const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { ALL_BUDGET_SCENES } = await import('./scenes.ts');

const DEFAULT_CEILING_MS = 20;
const HEAVY_SCENE_CEILINGS_MS: ReadonlyMap<string, number> = new Map([
  ['Routed Factory canvas (415 cards, wide 1368px)', 35],
]);
const MAX_RENDERED_SKIN_PARTS_PER_SCREEN = 320;

function countRenderedSkinParts(node: RecordedNode): number {
  let count = getPartMeta(node) !== undefined ? 1 : 0;
  for (const child of node.childNodes) {
    count += countRenderedSkinParts(child);
  }
  return count;
}

describe('render time and evaluated skin-part guards (all budget scenes)', () => {
  test('skin-part counter detects rendered simian-herdr-ui parts (guard is live)', () => {
    const measured = measureRender(() =>
      renderButton({}, { id: 'guard-probe-btn', label: 'Probe' }),
    );
    expect(
      countRenderedSkinParts(measured.result as unknown as RecordedNode),
    ).toBeGreaterThanOrEqual(2);
  });

  for (const row of ALL_BUDGET_SCENES) {
    const ceilingMs = HEAVY_SCENE_CEILINGS_MS.get(row.name) ?? DEFAULT_CEILING_MS;
    test(`${row.name}: fastest run <= ${ceilingMs} ms and skin parts <= ${MAX_RENDERED_SKIN_PARTS_PER_SCREEN}`, () => {
      const draw = () => measureRender(row.render, { virtualViewport: row.virtualViewport });
      const skinParts = countRenderedSkinParts(draw().result as RecordedNode);
      expect(
        skinParts,
        `Rendered skin parts for "${row.name}" (${skinParts}) exceeded ${MAX_RENDERED_SKIN_PARTS_PER_SCREEN} ceiling`,
      ).toBeLessThanOrEqual(MAX_RENDERED_SKIN_PARTS_PER_SCREEN);

      const fastest = fastestMs(ceilingMs, draw);
      expect(
        fastest,
        `Bun fastest render for "${row.name}" (${fastest.toFixed(2)} ms) exceeded ${ceilingMs} ms ceiling`,
      ).toBeLessThanOrEqual(ceilingMs);
    });
  }
});
