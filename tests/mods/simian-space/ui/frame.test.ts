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

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { frame } = await importMod<{
  frame: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/frame.ts');

function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('frame primitive', () => {
  test('arranges header, body, and footer zones with dividers and sizing', () => {
    const t = uiTokens();
    const node = frame(t, {
      id: 'inspector-frame',
      width: 372,
      fill: true,
      surface: 'dense',
      border: 'left',
      borderTone: 'hairline',
      headerZone: makeZone('hdr', 'Header'),
      bodyZone: makeZone('body', 'Body'),
      footerZone: makeZone('ftr', 'Footer'),
    });

    expect(node.kind).toBe('v_flex');
    expect(node.idName).toBe('inspector-frame');
    expect(lastCallArg(node, 'w')).toBe(372);
    expect(hasCall(node, 'flex_none')).toBe(true);
    expect(hasCall(node, 'h_full')).toBe(true);
    expect(lastCallArg(node, 'bg')).toBe(t.panelDenseBg);
    expect(lastCallArg(node, 'border_l')).toBe(1);
    expect(lastCallArg(node, 'border_color')).toBe(t.hairline);
    expect(node.childNodes.length).toBe(5);
    expect(lastCallArg(node.childNodes[1] as RecordedNode, 'bg')).toBe(t.hairline);
    expect(lastCallArg(node.childNodes[3] as RecordedNode, 'bg')).toBe(t.hairline);
    expect(collectText(node)).toEqual(['Header', 'Body', 'Footer']);
  });

  test('supports surface, border, explicit height, and dividers=false', () => {
    const t = uiTokens();
    const surfaceCases: [string, string | undefined][] = [
      ['none', undefined],
      ['canvas', t.canvasBg],
      ['panel', t.panelBg],
      ['dense', t.panelDenseBg],
      ['card', t.cardBg],
    ];
    for (const [surface, expectedBg] of surfaceCases) {
      const node = frame(t, {
        surface,
        bodyZone: makeZone('b', surface),
      });
      expect(lastCallArg(node, 'bg')).toBe(expectedBg);
    }

    const borderCases: [string, string | null][] = [
      ['none', null],
      ['all', 'border'],
      ['left', 'border_l'],
      ['right', 'border_r'],
      ['top', 'border_t'],
      ['bottom', 'border_b'],
    ];
    for (const [border, expectedMethod] of borderCases) {
      const node = frame(t, {
        border,
        borderTone: 'strong',
        bodyZone: makeZone('b', border),
      });
      if (expectedMethod === null) {
        expect(hasCall(node, 'border_color')).toBe(false);
      } else {
        expect(lastCallArg(node, expectedMethod)).toBe(1);
        expect(lastCallArg(node, 'border_color')).toBe(t.borderStrong);
      }
    }

    const compactFrame = frame(t, {
      height: 320,
      dividers: false,
      headerZone: makeZone('h', 'Top'),
      bodyZone: makeZone('b', 'Mid'),
      footerZone: makeZone('f', 'Bot'),
    });
    expect(lastCallArg(compactFrame, 'h')).toBe(320);
    expect(compactFrame.childNodes.length).toBe(3);
  });
});
