import { describe, expect, test } from 'bun:test';
import {
  createNode,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const separatorMod = await importMod<{
  separator: (
    t: Record<string, string>,
    options?: { orientation?: 'horizontal' | 'vertical'; tone?: 'hairline' | 'strong' },
  ) => RecordedNode;
}>('ui/separator.ts');
const { separator } = separatorMod;

describe('separator primitive', () => {
  test('exports only separator as a runtime function', () => {
    expect(Object.keys(separatorMod)).toEqual(['separator']);
  });

  test('defaults to the exact 1 px horizontal hairline element tree', () => {
    const t = uiTokens();
    const expected = createNode('div');
    (
      expected as unknown as {
        w_full: () => {
          h: (n: number) => {
            flex_none: () => { bg: (c: string | undefined) => unknown };
          };
        };
      }
    )
      .w_full()
      .h(1)
      .flex_none()
      .bg(t.hairline);

    const actual = separator(t);
    expect(actual.kind).toBe(expected.kind);
    expect(actual.calls).toEqual(expected.calls);
    expect(actual.childNodes).toEqual([]);
  });

  test('supports vertical orientation', () => {
    const t = uiTokens();
    const node = separator(t, { orientation: 'vertical' });
    expect(node.calls).toEqual([
      { method: 'w', args: [1] },
      { method: 'h_full', args: [] },
      { method: 'flex_none', args: [] },
      { method: 'bg', args: [t.hairline] },
    ]);
  });

  test('supports hairline and strong tones on both axes', () => {
    const t = uiTokens();
    expect(lastCallArg(separator(t, { orientation: 'horizontal', tone: 'hairline' }), 'bg')).toBe(
      t.hairline,
    );
    expect(lastCallArg(separator(t, { orientation: 'horizontal', tone: 'strong' }), 'bg')).toBe(
      t.borderStrong,
    );
    expect(lastCallArg(separator(t, { orientation: 'vertical', tone: 'strong' }), 'bg')).toBe(
      t.borderStrong,
    );
  });
});
