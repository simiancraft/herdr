import { expect, test } from 'bun:test';
import type { Factory } from '../../../../../../src/mods/simian-space/model/types.ts';
import { findNodes } from '../../../../../drawn-tree.ts';
import {
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();

const { buildDemoSnapshot } = await importMod<{
  buildDemoSnapshot: (nowMs: number) => { factories: Factory[] };
}>('model/demo.ts');
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { renderFactoryOverview } = await importMod<{
  renderFactoryOverview: (...props: unknown[]) => RecordedNode;
}>('views/factory/parts/overview.ts');

const NOW = 1_760_000_000_000;

/** What the skin handed to the charts for a pointer over them, from one draw of the page. */
function chartHovers(factories: readonly Factory[]): unknown[] {
  const nothing = () => {};
  const page = renderFactoryOverview(
    uiTokens(),
    factories,
    NOW,
    1100,
    900,
    null,
    nothing,
    undefined,
    nothing,
    undefined,
    null,
  );
  return findNodes(page, (node) => node.idName?.startsWith('factory-bars-') ?? false)
    .map((node) => lastCallArg(node, 'hover'))
    .filter((hover) => hover !== undefined);
}

test('two draws hand the skin the same colors, so it makes no style twice', () => {
  const { factories } = buildDemoSnapshot(NOW);
  const first = chartHovers(factories);
  const second = chartHovers(factories);

  expect(first.length).toBeGreaterThan(1);
  expect(second.length).toBe(first.length);
  for (const [index, hover] of second.entries()) expect(hover).toBe(first[index]);
  // One color, one style: factories of different colors do not share theirs.
  expect(new Set(first).size).toBe(first.length);
});
