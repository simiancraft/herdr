import { expect, test } from 'bun:test';
import type { Factory } from '../../../../../../src/mods/simian-space/model/types.ts';
import { findNodes } from '../../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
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

function drawPage(factories: readonly Factory[], retry?: (id: string) => void): RecordedNode {
  const nothing = () => {};
  return renderFactoryOverview(
    uiTokens(),
    factories,
    NOW,
    1100,
    900,
    null,
    nothing,
    retry,
    nothing,
    undefined,
    null,
  );
}

/** What the skin handed to the charts for a pointer over them, from one draw of the page. */
function chartHovers(factories: readonly Factory[]): unknown[] {
  return findNodes(drawPage(factories), (node) => node.idName?.startsWith('factory-bars-') ?? false)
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

test('a board that could not be read offers Retry in its art strip, where a board can be read', () => {
  const { factories } = buildDemoSnapshot(NOW);
  const asked: string[] = [];
  const art = (page: RecordedNode, id: string) => {
    const strip = findById(page, `factory-open-${id}`)?.childNodes[0];
    if (!strip) throw new Error(id);
    return strip;
  };
  const live = drawPage(factories, (id) => asked.push(id));
  for (const { id, staleError } of factories) {
    expect(lastCallArg(art(live, id), 'h')).toBe(116);
    expect(findById(art(live, id), `factory-retry-${id}`) !== null).toBe(staleError !== null);
  }
  findById(live, 'factory-retry-tidal-archive')?.onClick?.({}, makeFakeContext());
  expect(asked).toEqual(['tidal-archive']);

  const without = art(drawPage(factories), 'tidal-archive');
  expect(findById(without, 'factory-retry-tidal-archive')).toBeNull();
  for (const strip of [art(live, 'tidal-archive'), without])
    expect(collectText(strip).some((text) => /^Cached \d+h \d+m ago$/.test(text))).toBe(true);
});
