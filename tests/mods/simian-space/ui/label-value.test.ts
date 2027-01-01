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
  test('row variant supports end truncation, start (tail) truncation, tones, muted, and custom valueZone', () => {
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

  test('metric variant resolves closed tones, accent override, and optional secondary line', () => {
    const t = uiTokens();

    const blocked = labelValue(t, {
      variant: 'metric',
      id: 'm-blocked',
      glyph: '!',
      value: '2',
      label: 'waiting',
      tone: 'warning',
      secondary: 'last known',
      tooltip: 'Two requests waiting',
    });
    expect(blocked.kind).toBe('v_flex');
    expect(blocked.idName).toBe('m-blocked');
    expect(collectTooltips(blocked)).toEqual(['Two requests waiting']);
    expect(collectText(blocked)).toEqual(['!', '2', 'waiting', 'last known']);

    const topRow = blocked.childNodes[0];
    expect(lastCallArg(topRow?.childNodes[0] as RecordedNode, 'text_color')).toBe(t.blocked);
    expect(lastCallArg(topRow?.childNodes[1] as RecordedNode, 'text_color')).toBe(t.blocked);

    const neutral = labelValue(t, {
      variant: 'metric',
      glyph: '◈',
      value: '5',
      label: 'working',
    });
    expect(neutral.kind).toBe('h_flex');
    expect(lastCallArg(neutral.childNodes[0] as RecordedNode, 'text_color')).toBe(t.textDim);
    expect(lastCallArg(neutral.childNodes[1] as RecordedNode, 'text_color')).toBe(t.text);

    const flat = labelValue(t, {
      variant: 'metric',
      glyph: '◈',
      value: '4',
      label: 'working',
      accent: t.working,
      id: 'mp-1',
      tooltip: 'Working agents',
    });
    expect(flat.kind).toBe('h_flex');
    expect(flat.idName).toBe('mp-1');
    expect(flat.tooltipText).toBe('Working agents');
    expect(lastCallArg(flat, 'gap')).toBe(4);
    expect(lastCallArg(flat, 'text_size')).toBe(12);
    expect(lastCallArg(flat.childNodes[0] as RecordedNode, 'text_color')).toBe(t.working);
    expect(lastCallArg(flat.childNodes[1] as RecordedNode, 'text_color')).toBe(t.working);
    expect(lastCallArg(flat.childNodes[2] as RecordedNode, 'text_size')).toBe(11);

    const withIcon = labelValue(t, {
      variant: 'metric',
      icon: 'working.svg',
      value: '4',
      label: 'working',
      accent: t.working,
    });
    expect(withIcon.childNodes[0]?.kind).toBe('svg');
    expect(lastCallArg(withIcon.childNodes[0] as RecordedNode, 'size')).toBe(14);
    expect(lastCallArg(withIcon.childNodes[0] as RecordedNode, 'text_color')).toBe(t.working);
    expect(collectText(withIcon)).toEqual(['4', 'working']);
  });
});
