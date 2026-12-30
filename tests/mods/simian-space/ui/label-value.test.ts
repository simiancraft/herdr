import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { labelValue } = await importMod<{
  labelValue: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/label-value.ts');

describe('ui/label-value primitive', () => {
  test('supports end truncation, start (tail) truncation, tones, muted, and custom valueZone', () => {
    const t = uiTokens();

    const endRow = labelValue(t, {
      id: 'lv-end',
      label: 'Model',
      value: 'Example-1',
      tone: 'cyan',
      tooltip: 'Model name',
    });
    expect(endRow.idName).toBe('lv-end');
    expect(collectTooltips(endRow)).toEqual(['Model name']);
    expect(collectText(endRow)).toEqual(['Model', 'Example-1']);
    expect(lastCallArg(endRow.childNodes[1] as RecordedNode, 'text_color')).toBe(t.cyan);
    expect(endRow.childNodes[1]?.calls.some((c) => c.method === 'truncate')).toBe(true);

    const startRow = labelValue(t, {
      label: 'Path',
      value: '/work/org/project/packages/core',
      truncate: 'start',
    });
    expect(startRow.childNodes[1]?.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(
      true,
    );

    const mutedRow = labelValue(t, { label: 'Host', value: 'Unknown', muted: true });
    expect(lastCallArg(mutedRow.childNodes[1] as RecordedNode, 'text_color')).toBe(t.textDim);

    const customValue = createNode('div');
    (customValue as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('custom-val')
      .child('Badge');
    const zonedRow = labelValue(t, { label: 'State', valueZone: customValue });
    expect(findById(zonedRow, 'custom-val')).not.toBeNull();
  });
});
