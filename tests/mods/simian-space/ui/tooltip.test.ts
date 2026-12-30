/**
 * Unit tests for `ui/tooltip.ts` (`withTooltip`).
 */

import { describe, expect, test } from 'bun:test';
import { importMod, installKitStandin, measureRender, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { withTooltip } = await importMod<{
  withTooltip: <E>(el: E, text: string | null | undefined) => E;
}>('ui/tooltip.ts');

describe('ui/tooltip helper', () => {
  test('attaches tooltip text when non-empty', () => {
    const { result } = measureRender(() =>
      withTooltip(div().id('tip-target') as unknown as RecordedNode, 'Helpful explanation'),
    );
    expect(result.tooltipText).toBe('Helpful explanation');
  });

  test('returns element untouched with zero extra host calls for absent, null, or blank text', () => {
    for (const emptyText of [undefined, null, '', '   ']) {
      const bare = measureRender(() => div().id('plain') as unknown as RecordedNode);
      const wrapped = measureRender(() =>
        withTooltip(div().id('plain') as unknown as RecordedNode, emptyText),
      );
      expect(wrapped.result.tooltipText).toBeNull();
      expect(wrapped.elements).toBe(bare.elements);
      expect(wrapped.hostCalls).toBe(bare.hostCalls);
    }
  });
});
