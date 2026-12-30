import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { segmentedProgress } = await importMod<{
  segmentedProgress: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/progress.ts');
const { contextMeter } = await importMod<{
  contextMeter: (
    t: Record<string, string>,
    used: number | null,
    capacity: number | null,
    compact?: boolean,
  ) => RecordedNode;
}>('marks/context-meter.ts');

const ALL_TONES = ['working', 'cyan', 'full', 'muted', 'done', 'blocked'] as const;

describe('ui/progress primitive', () => {
  test('renders exact segment count and filled segments across tones', () => {
    const t = uiTokens();
    const expectedToneColor: Record<(typeof ALL_TONES)[number], string | undefined> = {
      working: t.working,
      cyan: t.cyan,
      full: t.contextFull,
      muted: t.textDim,
      done: t.done,
      blocked: t.blocked,
    };

    for (const tone of ALL_TONES) {
      const node = segmentedProgress(t, {
        segments: 6,
        filled: 3,
        tone,
        size: 'sm',
        label: 'CTX',
        valueLabel: '50%',
      });
      const barRow = node.childNodes[1];
      expect(barRow?.childNodes.length).toBe(6);

      const filledSegments = barRow?.childNodes.filter(
        (seg) => lastCallArg(seg, 'bg') !== undefined,
      );
      expect(filledSegments?.length).toBe(3);
      expect(lastCallArg(filledSegments?.[0] as RecordedNode, 'bg')).toBe(expectedToneColor[tone]);
      expect(lastCallArg(barRow?.childNodes[0] as RecordedNode, 'h')).toBe(4);
      expect(lastCallArg(barRow?.childNodes[5] as RecordedNode, 'border_color')).toBe(t.hairline);
    }
  });

  test('renders unknown state with zero filled segments and dim value ink', () => {
    const t = uiTokens();
    const node = segmentedProgress(t, {
      id: 'ctx-unknown',
      segments: 10,
      filled: 8,
      tone: 'full',
      size: 'md',
      label: 'CTX',
      valueLabel: 'Unknown',
      known: false,
      tooltip: 'Capacity not reported',
    });

    expect(node.idName).toBe('ctx-unknown');
    expect(collectTooltips(node)).toEqual(['Capacity not reported']);
    expect(collectText(node)).toEqual(['CTX', 'Unknown']);

    const header = node.childNodes[0];
    expect(lastCallArg(header?.childNodes[1] as RecordedNode, 'text_color')).toBe(t.textDim);

    const barRow = node.childNodes[1];
    expect(barRow?.childNodes.length).toBe(10);
    for (const seg of barRow?.childNodes ?? []) {
      expect(lastCallArg(seg, 'h')).toBe(5);
      expect(lastCallArg(seg, 'bg')).toBeUndefined();
      expect(lastCallArg(seg, 'border_color')).toBe(t.hairline);
    }
  });

  test('omits header row when neither label nor valueLabel is given', () => {
    const t = uiTokens();
    const node = segmentedProgress(t, { segments: 4, filled: 2, tone: 'cyan' });
    expect(node.childNodes.length).toBe(1);
    expect(node.childNodes[0]?.childNodes.length).toBe(4);
  });

  test('clamps out-of-range filled and segments safely', () => {
    const t = uiTokens();
    const clamped = segmentedProgress(t, { segments: 0, filled: 99, tone: 'working' });
    expect(clamped.childNodes[0]?.childNodes.length).toBe(1);
    expect(lastCallArg(clamped.childNodes[0]?.childNodes[0] as RecordedNode, 'bg')).toBe(t.working);
  });

  test('matches contextMeter structure and calls when configured with equivalent inputs', () => {
    const t = uiTokens();
    const next = segmentedProgress(t, {
      segments: 10,
      filled: 5,
      tone: 'working',
      size: 'md',
      label: 'CTX',
      valueLabel: '100k / 200k',
      known: true,
    });
    const prev = contextMeter(t, 100_000, 200_000, false);

    expect(next.calls).toEqual(prev.calls);
    expect(collectText(next)).toEqual(collectText(prev));
    expect(next.childNodes[0]?.calls).toEqual(prev.childNodes[0]?.calls);
    expect(next.childNodes[1]?.calls).toEqual(prev.childNodes[1]?.calls);
    expect(next.childNodes[1]?.childNodes.length).toBe(prev.childNodes[1]?.childNodes.length);
    for (let i = 0; i < 10; i += 1) {
      expect(next.childNodes[1]?.childNodes[i]?.calls).toEqual(
        prev.childNodes[1]?.childNodes[i]?.calls,
      );
    }
  });
});
