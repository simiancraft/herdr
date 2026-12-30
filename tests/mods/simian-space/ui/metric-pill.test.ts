import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { metricPill } = await importMod<{
  metricPill: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/metric-pill.ts');

describe('ui/metric-pill primitive', () => {
  test('resolves closed tones, accent override, and optional secondary line', () => {
    const t = uiTokens();

    const blocked = metricPill(t, {
      id: 'm-blocked',
      glyph: '!',
      value: '2',
      label: 'waiting',
      tone: 'blocked',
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

    const neutral = metricPill(t, {
      glyph: '◈',
      value: '5',
      label: 'working',
    });
    expect(neutral.kind).toBe('h_flex');
    expect(lastCallArg(neutral.childNodes[0] as RecordedNode, 'text_color')).toBe(t.textDim);
    expect(lastCallArg(neutral.childNodes[1] as RecordedNode, 'text_color')).toBe(t.text);
  });

  test('renders flat and secondary-line variants with accent override and metadata', () => {
    const t = uiTokens();

    const flat = metricPill(t, {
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

    const withSecondary = metricPill(t, {
      glyph: '!',
      value: '1',
      label: 'waiting',
      accent: t.blocked,
      id: 'mp-2',
      secondary: 'last known',
    });
    expect(withSecondary.kind).toBe('v_flex');
    expect(withSecondary.idName).toBe('mp-2');
    expect(lastCallArg(withSecondary, 'gap')).toBe(1);
    expect(lastCallArg(withSecondary.childNodes[1] as RecordedNode, 'text_size')).toBe(10);
    expect(collectText(withSecondary)).toEqual(['!', '1', 'waiting', 'last known']);
  });
});
