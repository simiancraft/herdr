import { expect, test } from 'bun:test';
import { importMod, installKitStandin, lastCallArg, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();

const { chevron } = await importMod<{
  chevron: (direction: 'up' | 'down' | 'right', color: string, size?: number) => RecordedNode;
}>('ui/chevron.ts');

test('a fold mark is a drawing of 14 px in the color of its label, and keeps its size', () => {
  for (const direction of ['up', 'down', 'right'] as const) {
    const mark = chevron(direction, '#abcdef');
    expect(mark.srcPath).toBe(`mods/simian-space/chevron-${direction}.svg`);
    expect(lastCallArg(mark, 'size')).toBe(14);
    expect(lastCallArg(mark, 'text_color')).toBe('#abcdef');
    expect(mark.calls.some((call) => call.method === 'flex_none')).toBe(true);
  }
  expect(lastCallArg(chevron('up', '#abcdef', 18), 'size')).toBe(18);
});
