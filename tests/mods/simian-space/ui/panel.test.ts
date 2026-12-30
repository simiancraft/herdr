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
const { panel } = await importMod<{
  panel: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/panel.ts');

function makeZone(id: string, label: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(label);
  return node;
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('panel primitive', () => {
  test('resolves every surface background token', () => {
    const t = uiTokens();
    const cases: [string, string | undefined][] = [
      ['panel', t.panelBg],
      ['dense', t.panelDenseBg],
      ['card', t.cardBg],
      ['scrim', t.scrimCard],
      ['plate', t.scrimPlate],
    ];
    for (const [surface, expectedBg] of cases) {
      const node = panel(t, { surface, contentZone: makeZone('c', surface) });
      expect(lastCallArg(node, 'bg')).toBe(expectedBg);
    }
  });

  test('resolves every structural border tone token', () => {
    const t = uiTokens();
    const cases: [string, string | undefined][] = [
      ['neutral', t.hairline],
      ['strong', t.borderStrong],
      ['accent', t.cyan],
    ];
    for (const [tone, expectedBorder] of cases) {
      const node = panel(t, { tone, contentZone: makeZone('c', tone) });
      expect(lastCallArg(node, 'border')).toBe(1);
      expect(lastCallArg(node, 'border_color')).toBe(expectedBorder);
    }
  });

  test('resolves padding, gap, dimensions, and tooltip without interactive handlers', () => {
    const t = uiTokens();
    const padCases: [string, number | undefined][] = [
      ['none', undefined],
      ['xs', 6],
      ['sm', 8],
      ['md', 12],
      ['lg', 16],
      ['xl', 20],
    ];
    for (const [padding, expectedPx] of padCases) {
      const node = panel(t, { padding, gap: 'none' });
      expect(lastCallArg(node, 'p')).toBe(expectedPx);
    }

    const gapCases: [string, number | undefined][] = [
      ['none', undefined],
      ['xs', 4],
      ['sm', 6],
      ['compact', 8],
      ['md', 10],
      ['lg', 14],
    ];
    for (const [gap, expectedPx] of gapCases) {
      const node = panel(t, { padding: 'none', gap });
      expect(lastCallArg(node, 'gap')).toBe(expectedPx);
    }

    const frame = panel(t, {
      id: 'static-panel',
      direction: 'row',
      maxWidth: 640,
      height: 220,
      paddingRight: 24,
      flexNone: true,
      tooltip: 'Static panel hint',
      contentZone: makeZone('c', 'Content'),
    });
    expect(frame.idName).toBe('static-panel');
    expect(frame.kind).toBe('h_flex');
    expect(lastCallArg(frame, 'max_w')).toBe(640);
    expect(lastCallArg(frame, 'h')).toBe(220);
    expect(lastCallArg(frame, 'pr')).toBe(24);
    expect(hasCall(frame, 'flex_none')).toBe(true);
    expect(frame.tooltipText).toBe('Static panel hint');
    expect(hasCall(frame, 'cursor_pointer')).toBe(false);
    expect(frame.onClick).toBeNull();
  });

  test('arranges named header, content, item, and footer zones in order', () => {
    const t = uiTokens();
    const node = panel(t, {
      headerZone: makeZone('h', 'Header'),
      contentZone: makeZone('b', 'Body'),
      itemZones: [makeZone('i1', 'Item 1'), makeZone('i2', 'Item 2')],
      footerZone: makeZone('f', 'Footer'),
    });
    expect(collectText(node)).toEqual(['Header', 'Body', 'Item 1', 'Item 2', 'Footer']);
  });
});
