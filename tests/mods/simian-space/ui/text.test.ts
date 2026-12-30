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
const { textLine } = await importMod<{
  textLine: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/text.ts');

const ALL_TONES = [
  'primary',
  'muted',
  'dim',
  'cyan',
  'link',
  'working',
  'blocked',
  'done',
  'error',
  'decision',
] as const;

describe('ui/text primitive', () => {
  test('renders every tone, size, weight, and wrap mode via closed lookup tables', () => {
    const t = uiTokens();
    for (const tone of ALL_TONES) {
      const node = textLine(t, { text: tone, tone });
      expect(typeof lastCallArg(node, 'text_color')).toBe('string');
      expect(collectText(node)).toEqual([tone]);
    }

    const boldWrap = textLine(t, {
      id: 'desc-line',
      text: 'Wrapping headline',
      tone: 'primary',
      size: 'xl',
      weight: 'bold',
      wrap: 'wrap',
      tooltip: 'Full headline',
    });
    expect(boldWrap.idName).toBe('desc-line');
    expect(collectTooltips(boldWrap)).toEqual(['Full headline']);
    expect(lastCallArg(boldWrap, 'text_size')).toBe(17);
    expect(boldWrap.calls.some((c) => c.method === 'font_bold')).toBe(true);
    expect(boldWrap.calls.some((c) => c.method === 'whitespace_normal')).toBe(true);

    const mediumTail = textLine(t, {
      text: '/work/org/repo',
      size: 'sm',
      weight: 'medium',
      wrap: 'tail',
    });
    expect(lastCallArg(mediumTail, 'text_size')).toBe(11.5);
    expect(mediumTail.calls.some((c) => c.method === 'font_medium')).toBe(true);
    expect(mediumTail.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(true);

    const semiboldNowrap = textLine(t, {
      text: 'STATUS',
      size: 'xs',
      weight: 'semibold',
      wrap: 'nowrap',
    });
    expect(lastCallArg(semiboldNowrap, 'text_size')).toBe(11);
    expect(semiboldNowrap.calls.some((c) => c.method === 'font_semibold')).toBe(true);
    expect(semiboldNowrap.calls.some((c) => c.method === 'whitespace_nowrap')).toBe(true);

    const defaultLine = textLine(t, { text: 'Default truncated' });
    expect(lastCallArg(defaultLine, 'text_size')).toBe(12);
    expect(lastCallArg(defaultLine, 'text_color')).toBe(t.text);
    expect(defaultLine.calls.some((c) => c.method === 'truncate')).toBe(true);
    expect(defaultLine.calls.some((c) => c.method.startsWith('font_'))).toBe(false);
  });
});
