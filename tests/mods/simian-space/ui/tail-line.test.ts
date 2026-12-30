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
const { tailLine } = await importMod<{
  tailLine: (
    t: Record<string, string>,
    text: string,
    options?: Record<string, unknown>,
  ) => RecordedNode;
}>('ui/tail-line.ts');

describe('ui/tail-line primitive', () => {
  test('renders start-ellipsized single line with id, tooltip, size, and color', () => {
    const t = uiTokens();
    const node = tailLine(t, '/very/long/path/to/repo', {
      id: 'tail-1',
      tooltip: '/very/long/path/to/repo',
      size: 11.5,
      color: t.textDim,
    });

    expect(node.idName).toBe('tail-1');
    expect(node.tooltipText).toBe('/very/long/path/to/repo');
    expect(node.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(true);
    expect(node.calls.some((c) => c.method === 'whitespace_nowrap')).toBe(true);
    expect(node.calls.some((c) => c.method === 'overflow_hidden')).toBe(true);
    expect(lastCallArg(node, 'min_w')).toBe(0);
    expect(lastCallArg(node, 'text_size')).toBe(11.5);
    expect(lastCallArg(node, 'text_color')).toBe(t.textDim);
    expect(collectText(node)).toEqual(['/very/long/path/to/repo']);

    const defaultNode = tailLine(t, 'example-org/example-repo');
    expect(defaultNode.idName).toBeNull();
    expect(defaultNode.tooltipText).toBeNull();
    expect(lastCallArg(defaultNode, 'text_color')).toBe(t.textMuted);
    expect(lastCallArg(defaultNode, 'text_size')).toBeUndefined();
  });
});
