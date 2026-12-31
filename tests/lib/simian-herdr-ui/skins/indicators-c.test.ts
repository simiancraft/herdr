import { expect, test } from 'bun:test';
import { scrollArea } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/scroll-area.ts';
import { skeleton } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/skeleton.ts';
import { spinner } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/spinner.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { renderScrollArea } = await import(
  '../../../../src/lib/simian-herdr-ui/components/scroll-area/scroll-area.ts'
);
const { renderSpinner } = await import(
  '../../../../src/lib/simian-herdr-ui/components/spinner/spinner.ts'
);
const { findNodeById, readLastCallArg, collectNodeText, findAllNodes } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);
const tokens = simianSpaceTokens();
const skin = defineSkin({
  name: 'indicators',
  components: { skeleton, spinner, 'scroll-area': scrollArea },
});

for (const density of ['compact', 'regular'] as const) {
  const env = { density, skin, tokens };
  const m = tokens.density[density];
  test(`${density} skeleton reserves row and card heights with static bands`, () => {
    for (const variant of ['row', 'card']) {
      const q = { component: 'skeleton', density, variant, part: 'root' };
      const loaded = resolvePartStyle(skin, tokens, q);
      expect(loaded.height).toBeGreaterThanOrEqual(m.rowH);
      expect(resolvePartStyle(skin, tokens, { ...q, states: ['busy'] }).height).toBe(loaded.height);
      for (const part of ['image', 'title', 'value']) {
        const band = resolvePartStyle(skin, tokens, { ...q, part, states: ['busy'] });
        expect(band.bg).toBe(tokens.colors.rule);
        expect(band.loops).toBeUndefined();
        expect(resolvePartStyle(skin, tokens, { ...q, part }).bg).toBeUndefined();
      }
    }
  });
  test(`${density} spinner turns once per cycle and keeps the verb when still`, () => {
    const arc = resolvePartStyle(skin, tokens, { component: 'spinner', part: 'arc', density });
    expect(arc.width).toBe(m.glyph);
    expect(arc.height).toBe(m.glyph);
    const mark = arc.pendingIndicator;
    expect((mark?.frames?.length ?? 0) * (mark?.frameMs ?? 0)).toBe(tokens.motion.cycleMs);
    const view = mountKit(
      (ctx) => renderSpinner(ctx, { id: 'wait', label: 'Syncing', reducedMotion: true }),
      env,
    );
    try {
      expect(collectNodeText(view.root())).toEqual(['◠', 'Syncing']);
      expect(
        findAllNodes(view.root()).some((n) =>
          n.calls.some((c) => c.method === 'frames' || c.method === 'spin'),
        ),
      ).toBe(false);
    } finally {
      view.dispose();
    }
  });
  for (const orientation of ['vertical', 'horizontal'] as const) {
    test(`${density} ${orientation} rail reserves its edge and the grip stops flush at the end`, () => {
      const vertical = orientation === 'vertical';
      for (const hovered of [false, true]) {
        const view = mountKit(
          (ctx) =>
            renderScrollArea(ctx, {
              id: 'scroll',
              orientation,
              viewportSize: 100,
              contentSize: 2000,
              scrollOffset: 1900,
              hovered,
              children: [],
            }),
          env,
        );
        try {
          const attr = (part: string, method: string) => {
            const node = findNodeById(view.root(), `scroll-${part}`);
            if (!node) throw new Error(`Missing ${part}`);
            return readLastCallArg(node, method);
          };
          expect(attr('viewport', vertical ? 'pr' : 'pb')).toBe(m.rowInsetX);
          expect(attr('rail', vertical ? 'w' : 'h')).toBe(m.rowInsetX);
          expect(attr('thumb', vertical ? 'w' : 'h')).toBe(m.rowInsetX - 6);
          expect(attr('thumb', vertical ? 'h' : 'w')).toBe(m.discSize);
          expect(attr('thumb', vertical ? 'top' : 'left')).toBe(100 - m.discSize);
          expect(attr('thumb', 'bg')).toBe(hovered ? tokens.colors.foreground : tokens.colors.edge);
        } finally {
          view.dispose();
        }
      }
    });
  }
}
