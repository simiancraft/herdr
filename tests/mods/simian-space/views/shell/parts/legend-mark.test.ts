/** The mark of the legend in the folded rail carries its own drawing and its name. */

import { expect, test } from 'bun:test';
import {
  collectTooltips,
  importMod,
  installKitStandin,
  type RecordedNode,
  signsOf,
} from '../../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => object }>('ui/tokens.ts');
const { renderLegendMark } = await importMod<{
  renderLegendMark: (
    t: object,
    legend: object,
    hasUnknownStatus: boolean,
    focused: boolean,
  ) => RecordedNode;
}>('views/shell/parts/legend-mark.ts');

test('the closed legend is its drawing alone, with its name as the tooltip', () => {
  const legend = { open: false, onPress: () => {}, setOpen: () => {} };
  const root = renderLegendMark(uiTokens(), legend, false, false);
  expect(signsOf(root)).toBe('[legend]');
  expect(collectTooltips(root)).toEqual(['Legend']);
});
