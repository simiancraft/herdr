import { describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { split } = await importMod<{
  split: (options: Record<string, unknown>) => RecordedNode;
}>('ui/split.ts');

function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('split primitive', () => {
  test('arranges leading, flexible main, and trailing zones horizontally', () => {
    const node = split({
      id: 'workspace-row',
      leadingZone: makeZone('rail', 'Rail'),
      mainZone: makeZone('canvas', 'Canvas'),
      trailingZone: makeZone('inspector', 'Inspector'),
      gap: 'sm',
      align: 'stretch',
      fill: true,
    });
    expect(node.kind).toBe('h_flex');
    expect(node.idName).toBe('workspace-row');
    expect(lastCallArg(node, 'gap')).toBe(8);
    expect(hasCall(node, 'items_stretch')).toBe(true);
    expect(hasCall(node, 'flex_1')).toBe(true);
    expect(node.childNodes.length).toBe(3);

    const mainWrapper = node.childNodes[1];
    expect(mainWrapper?.kind).toBe('v_flex');
    expect(mainWrapper && hasCall(mainWrapper, 'flex_1')).toBe(true);
    expect(mainWrapper && lastCallArg(mainWrapper, 'min_w')).toBe(0);
    expect(mainWrapper && hasCall(mainWrapper, 'h_full')).toBe(true);
    expect(collectText(node)).toEqual(['Rail', 'Canvas', 'Inspector']);
  });

  test('omits absent leading and trailing zones and resolves alignment options', () => {
    const node = split({
      mainZone: makeZone('canvas', 'Canvas only'),
      leadingZone: null,
      trailingZone: undefined,
      align: 'start',
    });
    expect(hasCall(node, 'items_start')).toBe(true);
    expect(hasCall(node, 'gap')).toBe(false);
    expect(node.childNodes.length).toBe(1);
    expect(collectText(node)).toEqual(['Canvas only']);
  });
});
