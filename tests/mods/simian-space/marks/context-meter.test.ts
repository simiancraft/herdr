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
const { contextMeter } = await importMod<{
  contextMeter: (
    t: Record<string, string>,
    used: number | null,
    capacity: number | null,
    compact?: boolean,
    usage?: 'off' | 'on',
  ) => RecordedNode;
}>('marks/context-meter.ts');

function segmentNodes(meter: RecordedNode): RecordedNode[] {
  const barRow = meter.childNodes[1];
  return barRow ? barRow.childNodes : [];
}

describe('marks/context-meter', () => {
  test('renders Unknown when usage is missing or capacity is non-positive, and shows absolute tokens without a bar when capacity is unreported', () => {
    const t = uiTokens();
    for (const [used, cap] of [
      [null, null],
      [null, 200_000],
      [12_000, 0],
    ] as const) {
      const node = contextMeter(t, used, cap);
      expect(collectText(node)).toEqual(['CTX', 'Unknown']);
      const segments = segmentNodes(node);
      expect(segments).toHaveLength(10);
      expect(segments.every((seg) => lastCallArg(seg, 'bg') === undefined)).toBe(true);
      expect(segments.every((seg) => lastCallArg(seg, 'border_color') === t.hairline)).toBe(true);
    }

    const absoluteOnly = contextMeter(t, 12_000, null);
    expect(collectText(absoluteOnly)).toEqual(['CTX', '12k · size not known']);
    expect(collectText(contextMeter(t, 12_000, null, true))).toEqual(['CTX', '12k']);
    // An empty bar would read as zero; its place is kept, so that no card changes its height.
    expect(segmentNodes(absoluteOnly)).toEqual([]);
    const placeOf = (node: RecordedNode): unknown =>
      lastCallArg(node.childNodes[1] as RecordedNode, 'h');
    expect(placeOf(absoluteOnly)).toBe(
      lastCallArg(segmentNodes(contextMeter(t, 12_000, 200_000))[0] as RecordedNode, 'h'),
    );

    const switchedOff = contextMeter(t, null, null, false, 'off');
    expect(collectText(switchedOff)).toEqual(['CTX', 'Off']);
    expect(segmentNodes(switchedOff).every((seg) => lastCallArg(seg, 'bg') === undefined)).toBe(
      true,
    );
  });

  test('selects normal, warm, and full band colors and fills segments proportionally', () => {
    const t = uiTokens();

    const normal = contextMeter(t, 40_000, 200_000);
    expect(collectText(normal)).toEqual(['CTX', '40k / 200k']);
    const normalFilled = segmentNodes(normal).filter((seg) => lastCallArg(seg, 'bg') !== undefined);
    expect(normalFilled).toHaveLength(2);
    expect(lastCallArg(normalFilled[0] as RecordedNode, 'bg')).toBe(t.working);

    const warm = contextMeter(t, 140_000, 200_000);
    const warmFilled = segmentNodes(warm).filter((seg) => lastCallArg(seg, 'bg') !== undefined);
    expect(warmFilled).toHaveLength(7);
    expect(lastCallArg(warmFilled[0] as RecordedNode, 'bg')).toBe(t.cyan);

    const full = contextMeter(t, 180_000, 200_000);
    const fullFilled = segmentNodes(full).filter((seg) => lastCallArg(seg, 'bg') !== undefined);
    expect(fullFilled).toHaveLength(9);
    expect(lastCallArg(fullFilled[0] as RecordedNode, 'bg')).toBe(t.contextFull);
  });

  test('uses 6 compact segments of height 4 when compact is true and 10 segments of height 5 otherwise', () => {
    const t = uiTokens();
    const compact = contextMeter(t, 100_000, 200_000, true);
    const compactSegs = segmentNodes(compact);
    expect(compactSegs).toHaveLength(6);
    expect(lastCallArg(compactSegs[0] as RecordedNode, 'h')).toBe(4);
    expect(compactSegs.filter((seg) => lastCallArg(seg, 'bg') !== undefined)).toHaveLength(3);

    const wide = contextMeter(t, 100_000, 200_000, false);
    const wideSegs = segmentNodes(wide);
    expect(wideSegs).toHaveLength(10);
    expect(lastCallArg(wideSegs[0] as RecordedNode, 'h')).toBe(5);
  });
});
