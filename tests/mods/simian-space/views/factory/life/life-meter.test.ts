/** The name and the value of a bar are never shortened, whatever room there is. */

import { describe, expect, test } from 'bun:test';
import { findNodes } from '../../../../../drawn-tree.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();

const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { renderLifeMeter } = await importMod<{
  renderLifeMeter: (kit: object, width: number, options: object) => RecordedNode;
}>('views/factory/life/life-meter.ts');

/** A letter of the readout font at the size of a bar beside its name. */
const LETTER_W = 7.8;
const TRACK_W = 96;
const VALUE_MIN_W = 96;
const GAPS_W = 16;

const ROWS = [
  ['Evening', '120'],
  ['Nov 23', '19 of 22 (86%)'],
  ['Dec 21', '113 of 115 so far'],
] as const;

describe('views/factory/life/life-meter', () => {
  test.each(ROWS)('%s, %s stands whole at every width', (label, valueLabel) => {
    const beside: number[] = [];
    for (let width = 200; width <= 400; width += 4) {
      const root = renderLifeMeter({ skin: SIMIAN_SPACE_SKIN }, width, {
        id: 'row',
        label,
        value: 3,
        max: 4,
        valueLabel,
      });
      expect(collectText(root)).toEqual([label, valueLabel]);
      const track = findNodes(root, (node) => lastCallArg(node, 'w') === TRACK_W);
      if (track.length > 0) beside.push(width);
    }
    const needed =
      label.length * LETTER_W +
      TRACK_W +
      Math.max(VALUE_MIN_W, valueLabel.length * LETTER_W) +
      GAPS_W;
    expect(Math.min(...beside)).toBeGreaterThanOrEqual(needed);
  });
});
