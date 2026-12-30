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

const { stack } = await importMod<{
  stack: (options: Record<string, unknown>) => RecordedNode;
}>('ui/stack.ts');

function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('stack primitive', () => {
  test('arranges zones vertically and filters null and undefined entries', () => {
    const node = stack({
      id: 'main-stack',
      zones: [makeZone('z1', 'First'), null, undefined, makeZone('z2', 'Second')],
      gap: 'md',
      padding: 'lg',
      align: 'center',
      fill: true,
    });
    expect(node.kind).toBe('v_flex');
    expect(node.idName).toBe('main-stack');
    expect(lastCallArg(node, 'gap')).toBe(12);
    expect(lastCallArg(node, 'p')).toBe(16);
    expect(hasCall(node, 'items_center')).toBe(true);
    expect(hasCall(node, 'flex_1')).toBe(true);
    expect(lastCallArg(node, 'min_h')).toBe(0);
    expect(node.childNodes.length).toBe(2);
    expect(collectText(node)).toEqual(['First', 'Second']);
  });

  test('resolves all spacing and alignment axes and omits zero gap or padding', () => {
    const none = stack({
      zones: [makeZone('z1', 'Only')],
      gap: 'none',
      padding: 'none',
    });
    expect(hasCall(none, 'gap')).toBe(false);
    expect(hasCall(none, 'p')).toBe(false);
    expect(hasCall(none, 'flex_1')).toBe(false);

    const spaceCases: [string, number][] = [
      ['xs', 4],
      ['sm', 8],
      ['md', 12],
      ['lg', 16],
    ];
    for (const [space, px] of spaceCases) {
      const node = stack({ zones: [makeZone('z', space)], gap: space, padding: space });
      expect(lastCallArg(node, 'gap')).toBe(px);
      expect(lastCallArg(node, 'p')).toBe(px);
    }

    const alignCases: [string, string][] = [
      ['start', 'items_start'],
      ['center', 'items_center'],
      ['end', 'items_end'],
      ['stretch', 'items_stretch'],
    ];
    for (const [align, method] of alignCases) {
      const node = stack({ zones: [makeZone('z', align)], align });
      expect(hasCall(node, method)).toBe(true);
    }
  });
});
