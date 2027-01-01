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
    expect(lastCallArg(node, 'text_color')).toBe(t.cyan);
    expect(lastCallArg(node, 'min_w')).toBe(0);
    expect(icon?.kind).toBe('svg');
    expect(lastCallArg(icon as RecordedNode, 'size')).toBe(14);
    expect(lastCallArg(icon as RecordedNode, 'text_color')).toBe(t.cyan);
    expect(icon?.calls.some((c) => c.method === 'flex_none')).toBe(true);
    expect(word?.calls.some((c) => c.method === 'truncate')).toBe(true);
    expect(word?.calls.some((c) => c.method === 'flex_none')).toBe(false);
  });
});
