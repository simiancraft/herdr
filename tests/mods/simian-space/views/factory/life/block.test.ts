/** The block above the stations keeps every word and every bar inside the width it is given. */

import { describe, expect, test } from 'bun:test';
import {
  createLifeScoreReader,
  keptOf,
} from '../../../../../../src/mods/simian-space/model/factory/life.ts';
import { createLifeWeekReader } from '../../../../../../src/mods/simian-space/model/factory/life-week.ts';
import type {
  LifeBlockProps,
  LifeTab,
} from '../../../../../../src/mods/simian-space/views/factory/life/types.ts';
import { findNodes, hasCall } from '../../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';
import { DAY, NOW, subject } from '../../../model/factory/life-fixtures.ts';

await installKitStandin();

const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { uiTokens } = await importMod<{ uiTokens: () => LifeBlockProps['t'] }>('ui/tokens.ts');
const { renderLifeBlock } = await importMod<{
  renderLifeBlock: (props: LifeBlockProps) => RecordedNode;
}>('views/factory/life/block.ts');

/** Padding and rule of a plate on both sides. */
const PLATE_W = 26;
/** The block in a window of 360, 552, 700, 1260, and 1440 pixels. */
const WIDTHS = [246, 282, 420, 910, 1080];
const OPENED = subject('aurora', 120, 3);

function block(width: number, tab: LifeTab, nowMs = NOW): RecordedNode {
  const kept = keptOf(OPENED.state);
  if (kept === null) throw new Error('The fixture has a record.');
  const reader = createLifeWeekReader();
  return renderLifeBlock({
    t: uiTokens(),
    kit: { skin: SIMIAN_SPACE_SKIN },
    width,
    subjects: [OPENED],
    openedId: OPENED.id,
    looks: new Map(),
    tab,
    axis: 'age',
    folded: false,
    nowMs,
    handlers: {
      onTab: () => {},
      onAxis: () => {},
      onFold: () => {},
      onRetry: () => {},
      openFactory: () => {},
      openPull: () => {},
    },
    score: createLifeScoreReader()([OPENED], OPENED.id, 'merged', 'age'),
    week: reader.week(kept, nowMs) ?? null,
    flow: reader.flow(kept, nowMs) ?? null,
  });
}

function find(root: RecordedNode, id: string): RecordedNode {
  const node = findById(root, id);
  if (node === null) throw new Error(`No node ${id}.`);
  return node;
}

describe('views/factory/life/block: nothing leaves its width', () => {
  test.each(WIDTHS)('at %i px the bars of Flow end inside their frame', (width) => {
    const root = block(width, 'flow');
    const column = lastCallArg(
      findNodes(root, (node) => node.childNodes.some((c) => c.idName === 'factory-life-flow'))[0] ??
        root,
      'w',
    );
    const drawn = lastCallArg(find(root, 'factory-life-flow-surface'), 'w');
    expect(drawn).toBe(Number(column) - PLATE_W);
  });

  test('the heading of an older week and its day take two lines where one is too short', () => {
    const root = block(246, 'flow', NOW + 14 * DAY);
    const week = find(root, 'factory-life-week');
    expect(collectText(week).slice(0, 2)).toEqual(['Week of May 18', 'Through Wednesday']);
    expect(hasCall(week.childNodes[0] as RecordedNode, 'flex_wrap')).toBe(true);
  });
});
