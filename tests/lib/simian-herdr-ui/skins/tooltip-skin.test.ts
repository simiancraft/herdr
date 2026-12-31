import { expect, test } from 'bun:test';
import { tooltip } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/tooltip.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { renderTooltip } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tooltip/tooltip.ts'
);
const { findNodeById, readLastCallArg, collectNodeText } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);
const tokens = simianSpaceTokens();
const skin = defineSkin({ name: 'tips', components: { tooltip } });

for (const density of ['compact', 'regular'] as const) {
  test(`${density} tooltip preserves line breaks and leaves a six pixel gap on each side`, () => {
    for (const [placement, edge, margin] of [
      ['top', 'bottom', 'mb'],
      ['bottom', 'top', 'mt'],
      ['left', 'right', 'mr'],
      ['right', 'left', 'ml'],
    ] as const) {
      const view = mountKit(
        (ctx) =>
          renderTooltip(ctx, {
            id: 'hint',
            defaultOpen: true,
            placement,
            anchorLabel: 'Help',
            text: 'Inspect the build.\nPress Escape to close.',
          }),
        { tokens, skin, density },
      );
      try {
        const surface = findNodeById(view.root(), 'hint-surface');
        if (!surface) throw new Error('Missing tooltip surface');
        expect(readLastCallArg(surface, edge)).toBe('100%');
        expect(readLastCallArg(surface, margin)).toBe(tokens.space.s6);
        expect(readLastCallArg(surface, 'max_w')).toBe(density === 'compact' ? 280 : 320);
        expect(readLastCallArg(surface, 'p')).toBe(density === 'compact' ? 6 : 8);
        expect(readLastCallArg(surface, 'bg')).toBe(tokens.colors.plate);
        expect(collectNodeText(surface)).toEqual(['Inspect the build.', 'Press Escape to close.']);
      } finally {
        view.dispose();
      }
    }
  });
}
test('focus frames the anchor without changing its size', () => {
  const q = { component: 'tooltip', part: 'anchor' };
  const rest = resolvePartStyle(skin, tokens, q);
  const focused = resolvePartStyle(skin, tokens, { ...q, states: ['focused', 'open'] });
  expect(focused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
  expect(focused.padding).toEqual(rest.padding);
  expect(focused.borderWidth).toEqual(rest.borderWidth);
  expect(resolvePartStyle(skin, tokens, { ...q, part: 'surface' }).position).toBe('absolute');
});
