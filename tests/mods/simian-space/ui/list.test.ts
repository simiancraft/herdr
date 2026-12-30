import { afterEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

interface TestElement extends RecordedNode {
  id: (name: string) => TestElement;
  child: (value: unknown) => TestElement;
}

function makeDiv(): TestElement {
  return createNode('div') as unknown as TestElement;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { staticList } = await importMod<{
  staticList: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/list.ts');

describe('staticList primitive', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('stacks itemZones with optional id, gap, padding, and accessibility role', () => {
    const t = uiTokens();

    const plain = staticList(t, {
      id: 'plain-stack',
      gap: 6,
      padding: { x: 10, y: 8 },
      ariaRole: 'list',
      itemZones: [makeDiv().child('One'), makeDiv().child('Two'), makeDiv().child('Three')],
    });

    expect(plain.kind).toBe('v_flex');
    expect(plain.idName).toBe('plain-stack');
    expect(lastCallArg(plain, 'gap')).toBe(6);
    expect(lastCallArg(plain, 'px')).toBe(10);
    expect(lastCallArg(plain, 'py')).toBe(8);
    expect(lastCallArg(plain, 'role')).toBe('list');
    expect(plain.childNodes.length).toBe(3);
    expect(collectText(plain)).toEqual(['One', 'Two', 'Three']);
  });

  test('inserts hairline dividers between adjacent items only when divider is true', () => {
    const t = uiTokens();

    const divided = staticList(t, {
      divider: true,
      padding: 8,
      itemZones: [makeDiv().child('A'), makeDiv().child('B'), makeDiv().child('C')],
    });
    expect(lastCallArg(divided, 'p')).toBe(8);
    // 3 items + 2 hairline dividers between adjacent rows
    expect(divided.childNodes.length).toBe(5);
    expect(lastCallArg(divided.childNodes[1] as RecordedNode, 'h')).toBe(1);
    expect(lastCallArg(divided.childNodes[1] as RecordedNode, 'bg')).toBe(t.hairline);
    expect(lastCallArg(divided.childNodes[3] as RecordedNode, 'bg')).toBe(t.hairline);

    const singleDivided = staticList(t, {
      divider: true,
      itemZones: [makeDiv().child('Solo')],
    });
    expect(singleDivided.childNodes.length).toBe(1);
  });

  test('renders emptyZone when itemZones is empty', () => {
    const t = uiTokens();

    const empty = staticList(t, {
      itemZones: [],
      emptyZone: makeDiv().id('static-empty').child('Empty stack'),
    });
    expect(empty.idName).toBe('static-empty');
    expect(collectText(empty)).toEqual(['Empty stack']);
  });
});
