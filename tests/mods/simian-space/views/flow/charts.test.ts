import { describe, expect, test } from 'bun:test';
import {
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from '../../../../../src/mods/simian-space/model/flow/summary.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();
function findNodes(n: RecordedNode, matches: (node: RecordedNode) => boolean): RecordedNode[] {
  return [...(matches(n) ? [n] : []), ...n.childNodes.flatMap((c) => findNodes(c, matches))];
}
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
type Chart = (t: unknown, data: FlowSummary, id: string, width: number) => RecordedNode;
const { flowTrend, flowChart } = await importMod<{ flowTrend: Chart; flowChart: Chart }>(
  'views/flow/charts.ts',
);
const end = 1_800_000_000_000;
const sample = flowSummary(
  '30m',
  end,
  [0, 2, null, 1, 1, 2].flatMap((n, i) =>
    n === null
      ? []
      : [
          {
            startMs: end - (6 - i) * STEP_MS,
            finishedTurns: n,
            waitingSeconds: i === 4 ? 120 : 0,
            coveredSeconds: i === 4 ? 180 : 300,
          },
        ],
  ),
);

describe('Turn history charts', () => {
  test('empty windows never draw a zero', () => {
    for (const chart of [flowTrend, flowChart]) {
      const out = chart(uiTokens(), flowSummary('24h', end, []), 'empty', 160);
      expect(collectText(out)).toContain('History unavailable');
      expect(findNodes(out, (n) => n.kind === 'paint_path')).toHaveLength(0);
    }
  });
  test('compact line splits at missing and partial steps', () => {
    const trend = flowTrend(uiTokens(), sample, 'turns', 90);
    expect(lastCallArg(trend, 'h')).toBe(28);
    expect(findNodes(trend, (n) => /^turns-run-\d+$/.test(n.idName ?? ''))).toHaveLength(3);
    expect(findById(trend, 'turns-partial-4')).not.toBeNull();
    expect(trend.tooltipText).toContain('Partial history');
  });
  test('detail has whole ticks and matching time labels for gaps, zeros, and limited observations', () => {
    const detail = flowChart(uiTokens(), sample, 'detail', 262);
    expect(collectText(detail).filter((v) => /^\d/.test(v) && !v.includes(' '))).toEqual([
      '0',
      '1',
      '2',
    ]);
    expect(findById(detail, 'detail-bin-0')?.tooltipText).toContain('0 turns');
    expect(findById(detail, 'detail-bin-2')?.tooltipText).toContain('Not recorded');
    const partial = findById(detail, 'detail-bin-4');
    expect(partial?.tooltipText).toContain('2 min waiting');
    expect(partial?.tooltipText).toContain('Partial');
    const wait = partial?.childNodes.at(-1);
    const bar = partial?.childNodes[0];
    if (!(wait && bar && wait.childNodes[0])) throw new Error('Missing time or turn bar');
    expect(lastCallArg(wait, 'left')).toBe(lastCallArg(bar, 'left'));
    expect(lastCallArg(wait, 'w')).toBe(lastCallArg(bar, 'w'));
    expect(
      Number(lastCallArg(wait.childNodes[0], 'w')) / Number(lastCallArg(wait, 'w')),
    ).toBeCloseTo(0.4);
  });
});

test('read warnings keep observed turns, explain the mark, and distinguish no data', async () => {
  const { readout } = await importMod<{
    readout: (
      t: unknown,
      data: FlowSummary,
      id: string,
      style: string,
      change: () => void,
    ) => RecordedNode;
  }>('views/flow/readouts.ts');
  const readFailure = 'The record for Dec 14 cannot be read.';
  for (const style of ['cell', 'card', 'detail']) {
    const draw = (data: FlowSummary) => readout(uiTokens(), data, 'warn', style, () => {});
    const shown = draw({ ...sample, readFailure });
    expect(collectText(shown).join(' ')).toContain('6 ');
    expect(findNodes(shown, (n) => n.texts.includes('*'))[0]?.tooltipText).toContain('Dec 14');
    expect(collectText(draw({ ...sample, complete: true }))).not.toContain('*');
    expect(collectText(draw({ ...flowSummary('30m', end, []), readFailure }))).toContain(
      'History unavailable',
    );
  }
});
