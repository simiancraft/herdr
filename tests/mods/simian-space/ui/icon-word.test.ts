import { describe, expect, test } from 'bun:test';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { iconWord } = await importMod<{
  iconWord: (options: Record<string, unknown>) => RecordedNode;
}>('ui/icon-word.ts');

describe('ui/icon-word primitive', () => {
  test('draws an icon before its word in one color, and only the word gives way', () => {
    const t = uiTokens();
    const node = iconWord({ icon: 'mods/simian-space/moon.svg', word: 'Helper', color: t.cyan });
    const [icon, word] = node.childNodes;

    expect(collectText(node)).toEqual(['Helper']);
    expect(lastCallArg(word as RecordedNode, 'text_color')).toBe(t.cyan);
    expect(lastCallArg(node, 'min_w')).toBe(0);
    expect(icon?.kind).toBe('svg');
    expect(lastCallArg(icon as RecordedNode, 'size')).toBe(14);
    expect(lastCallArg(icon as RecordedNode, 'text_color')).toBe(t.cyan);
    expect(icon?.calls.some((c) => c.method === 'flex_none')).toBe(true);
    expect(word?.calls.some((c) => c.method === 'truncate')).toBe(true);
    expect(word?.calls.some((c) => c.method === 'flex_none')).toBe(false);
    expect(lastCallArg(icon as RecordedNode, 'accessibility_label')).toBeUndefined();
  });

  test('draws the word alone without an icon, and says what an icon means when asked', () => {
    const t = uiTokens();
    const alone = iconWord({ icon: null, word: 'Unknown', color: t.textDim });
    expect(collectText(alone)).toEqual(['Unknown']);
    expect(alone.childNodes).toHaveLength(0);
    expect(lastCallArg(alone, 'text_color')).toBe(t.textDim);

    const moon = iconWord({ icon: 'moon.svg', spoken: 'Moon', word: 'Helper', color: t.text });
    expect(lastCallArg(moon.childNodes[0] as RecordedNode, 'accessibility_label')).toBe('Moon');
  });
});
