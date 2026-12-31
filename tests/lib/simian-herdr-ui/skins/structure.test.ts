import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  const style = (q: SkinStyleQuery) => resolvePartStyle(SIMIAN_SPACE_SKIN, t, { ...q, density });
  for (const variant of ['horizontal', 'vertical'] as const) {
    const horizontal = variant === 'horizontal';
    const axis = horizontal ? 'height' : 'width';
    test(`${density} ${variant} tabs keep the selected marker through focus and disablement`, () => {
      const q = { component: 'tabs', variant, part: 'trigger' };
      const list = style({ ...q, part: 'list' });
      expect(list.edgeRules?.[horizontal ? 'bottom' : 'right']?.width).toBe(t.stroke.hairline);
      expect(style(q).minHeight).toBe(m.rowH);
      expect(style(q).decorations).toBeUndefined();
      const marker = style({ ...q, part: 'indicator' });
      expect(marker[axis]).toBe(t.space.s8);
      expect(marker.textColor).toBe(t.colors.accent);
      const selected = style({ ...q, states: ['selected', 'focused', 'disabled'] });
      expect(marker.glyph?.text).toBe(horizontal ? '▴' : '◂');
      expect(selected.focusRing?.inset).toBe(t.stroke.strong);
      expect(selected.hover).toBeUndefined();
      expect(selected.active).toBeUndefined();
    });
    test(`${density} ${variant} separators leave the caption clear`, () => {
      const q = { component: 'separator', variant, part: 'root' };
      expect(style(q).padding).toBeUndefined();
      const inset = style({ ...q, variant: `${variant}-inset-${density}` });
      expect(inset.padding).toEqual(horizontal ? { x: m.rowInsetX } : { y: m.rowInsetX });
      expect(inset.gap).toBe(t.space.s8);
      expect(style({ ...q, part: 'caption' }).flexShrink).toBe(0);
      for (const part of ['leadingRule', 'trailingRule']) {
        expect(style({ ...q, part })[axis]).toBe(t.stroke.hairline);
      }
    });
  }
  test(`${density} collapsible keeps its heading, count, and disclosure direction`, () => {
    const q = { component: 'collapsible', part: 'trigger' };
    expect(style(q).edgeRules).toBeUndefined();
    const open = style({ ...q, states: ['open', 'busy', 'focused'] });
    expect(open.minHeight).toBe(m.hitH);
    expect(open.edgeRules?.bottom?.width).toBe(t.stroke.hairline);
    expect(open.focusRing?.frameColor).toBe(t.colors.focusRing);
    expect(style({ ...q, part: 'title' }).truncate).toBe(true);
    expect(style({ ...q, part: 'count' }).flexShrink).toBe(0);
    const chevron = style({ ...q, part: 'chevron', states: ['disabled', 'open'] });
    expect(chevron.width).toBe(m.indicator);
    expect(chevron.glyph?.orientation).toBe('down');
    expect(chevron.textColor).toBe(t.colors.disabled);
    expect(style({ ...q, part: 'body', states: ['open'] }).padding).toBe(m.rowInsetX);
    const closed = style({ ...q, part: 'body', states: ['closed'] });
    expect(closed.height).toBe(0);
    expect(closed.padding).toBe(0);
    expect(closed.overflowHidden).toBe(true);
  });
}
