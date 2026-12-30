import { describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { section } = await importMod<{
  section: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/section.ts');

describe('ui/section primitive', () => {
  test('renders section with uppercase eyebrow, trailingZone, contentZone, and closed gap scale', () => {
    const t = uiTokens();
    const trailing = createNode('div');
    (trailing as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('sec-count')
      .child('4 items');
    const content = createNode('div');
    (content as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('sec-body')
      .child('Body row');

    const node = section(t, {
      id: 'agents-section',
      title: 'Active work',
      trailingZone: trailing,
      contentZone: content,
      gap: 'lg',
    });

    expect(node.idName).toBe('agents-section');
    expect(lastCallArg(node, 'gap')).toBe(12);
    expect(collectText(node)).toEqual(['ACTIVE WORK', '4 items', 'Body row']);
    expect(findById(node, 'sec-count')).not.toBeNull();
    expect(findById(node, 'sec-body')).not.toBeNull();
  });

  test('accepts an array of elements in contentZone and resolves every gap token', () => {
    const t = uiTokens();
    const gaps = { none: 0, xs: 4, sm: 6, md: 8, lg: 12 } as const;

    for (const [gapKey, px] of Object.entries(gaps)) {
      const rowA = createNode('div');
      (rowA as unknown as { child: (c: string) => void }).child('Row A');
      const rowB = createNode('div');
      (rowB as unknown as { child: (c: string) => void }).child('Row B');
      const node = section(t, {
        title: 'Group',
        contentZone: [rowA, rowB],
        gap: gapKey,
      });
      expect(lastCallArg(node, 'gap')).toBe(px);
      expect(collectText(node)).toEqual(['GROUP', 'Row A', 'Row B']);
    }
  });
});
