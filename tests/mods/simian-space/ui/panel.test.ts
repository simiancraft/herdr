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

  test('resolves every tone border token and supports left accent bar mode', () => {
    const t = uiTokens();
    const cases: [string, string | undefined][] = [
      ['neutral', t.hairline],
      ['strong', t.borderStrong],
      ['cyan', t.cyan],
      ['working', t.working],
      ['blocked', t.blocked],
      ['done', t.done],
      ['error', t.error],
      ['decision', t.decision],
      ['family', t.familyHighlight],
      ['discrepancy', t.discrepancy],
      ['flag', t.cardFlag],
      ['paused', t.paused],
    ];
    for (const [tone, expectedBorder] of cases) {
      const node = panel(t, { tone, contentZone: makeZone('c', tone) });
      expect(lastCallArg(node, 'border')).toBe(1);
      expect(lastCallArg(node, 'border_color')).toBe(expectedBorder);
    }

    const accentPanel = panel(t, {
      surface: 'card',
      tone: 'blocked',
      accentBar: true,
      contentZone: makeZone('c', 'Notice'),
    });
    expect(lastCallArg(accentPanel, 'border_l')).toBe(2);
    expect(hasCall(accentPanel, 'border')).toBe(false);
    expect(lastCallArg(accentPanel, 'border_color')).toBe(t.blocked);
  });

  test('resolves padding, gap, dimmed opacity, and tooltip without click handlers', () => {
    const t = uiTokens();
    const padCases: [string, number | undefined][] = [
      ['none', undefined],
      ['xs', 6],
      ['sm', 8],
      ['md', 12],
      ['lg', 16],
    ];
    for (const [padding, expectedPx] of padCases) {
      const node = panel(t, { padding, gap: 'none' });
      expect(lastCallArg(node, 'p')).toBe(expectedPx);
    }

    const gapCases: [string, number | undefined][] = [
      ['none', undefined],
      ['xs', 4],
      ['sm', 6],
      ['md', 10],
      ['lg', 14],
    ];
    for (const [gap, expectedPx] of gapCases) {
      const node = panel(t, { padding: 'none', gap });
      expect(lastCallArg(node, 'gap')).toBe(expectedPx);
    }

    const dimmed = panel(t, {
      id: 'static-panel',
      dimmed: true,
      tooltip: 'Static panel hint',
      contentZone: makeZone('c', 'Content'),
    });
    expect(dimmed.idName).toBe('static-panel');
    expect(dimmed.tooltipText).toBe('Static panel hint');
    expect(lastCallArg(dimmed, 'opacity')).toBe(0.5);
    expect(hasCall(dimmed, 'cursor_pointer')).toBe(false);
    expect(dimmed.onClick).toBeNull();
  });

  test('arranges named header, content, footer, and action zones in order', () => {
    const t = uiTokens();
    const node = panel(t, {
      headerZone: makeZone('h', 'Header'),
      actionZone: makeZone('a', 'Action'),
      contentZone: makeZone('b', 'Body'),
      footerZone: makeZone('f', 'Footer'),
    });
    expect(collectText(node)).toEqual(['Header', 'Action', 'Body', 'Footer']);

    const footerAction = panel(t, {
      contentZone: makeZone('b', 'Body'),
      footerZone: makeZone('f', 'Meta'),
      actionZone: makeZone('a', 'Open'),
    });
    expect(collectText(footerAction)).toEqual(['Body', 'Meta', 'Open']);
  });
});
