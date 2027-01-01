import { expect, test } from 'bun:test';
import { createNode, importMod, installKitStandin, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();
const { factoryCardRows } = await importMod<{
  factoryCardRows: (t: unknown, cards: readonly RecordedNode[], width: number) => RecordedNode[];
}>('runtime/factory-cards.ts');
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');

const idsInRows = (count: number, width: number) => {
  const cards = Array.from({ length: count }, (_, i) => {
    const card = createNode('card');
    card.idName = `card-${i}`;
    return card;
  });
  return factoryCardRows(uiTokens(), cards, width).map((row) =>
    row.childNodes.map((cell) => cell.idName),
  );
};

test('factory cards stand in two columns from 756 px on, and an empty cell fills the last row', () => {
  expect(idsInRows(0, 1000)).toEqual([]);
  expect(idsInRows(2, 755)).toEqual([['card-0'], ['card-1']]);
  expect(idsInRows(2, 756)).toEqual([['card-0', 'card-1']]);
  expect(idsInRows(3, 756)).toEqual([
    ['card-0', 'card-1'],
    ['card-2', null],
  ]);
});
