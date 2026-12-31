import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { HEADING_FONT, READOUT_FONT, simianSpaceTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const t = simianSpaceTokens();

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  const style = (q: SkinStyleQuery) => resolvePartStyle(SIMIAN_SPACE_SKIN, t, { ...q, density });
  test(`${density} card aligns static and selectable headings with values and actions`, () => {
    const q = { component: 'card' };
    expect(style({ ...q, part: 'art' }).padding).toBe(0);
    expect(style({ ...q, part: 'identity', variant: 'interactive' }).padding).toBe(0);
    for (const part of ['identity', 'selectTrigger', 'footer']) {
      expect(style({ ...q, part }).padding).toMatchObject({ x: m.rowInsetX });
    }
    expect(style({ ...q, part: 'title' }).fontFamily).toBe(HEADING_FONT);
    const rows = style({ ...q, part: 'rows' });
    expect(rows.padding).toBe(m.rowInsetX);
    expect(rows.gap).toBe(t.space.s8);
    expect(rows.fontFamily).toBeUndefined();
    expect(style({ ...q, part: 'footer' }).borderWidth).toEqual({ top: t.stroke.hairline });
  });
  test(`${density} card frames the header independently of footer controls`, () => {
    const q = { component: 'card', states: ['selected', 'focused'] } as const;
    const header = style({ ...q, part: 'selectTrigger' });
    expect(header.edgeRules?.left?.color).toBe(t.colors.accent);
    expect(header.focusRing?.inset).toBe(t.stroke.strong);
    expect(header.hover?.bg).toBe(t.colors.selectedHover);
    for (const part of ['root', 'identity', 'footer']) {
      const s = style({ ...q, part });
      expect(s.focusRing).toBeUndefined();
      expect(s.hover).toBeUndefined();
      expect(s.edgeRules).toBeUndefined();
    }
  });
  test(`${density} list rows keep fixed slots while text shortens at opposite ends`, () => {
    const q = { component: 'list-item' };
    for (const part of ['root', 'main']) {
      expect(style({ ...q, part, variant: 'single' }).minHeight).toBe(m.rowH);
      expect(style({ ...q, part, variant: `two-line-${density}` }).minHeight).toBe(
        m.rowH + t.lineHeight.sm,
      );
    }
    expect(style({ ...q, part: 'glyph' }).width).toBe(m.glyph);
    expect(style({ ...q, part: 'title' }).fontFamily).toBe(HEADING_FONT);
    expect(style({ ...q, part: 'title' }).truncate).toBe('end');
    expect(style({ ...q, part: 'subtitle', variant: 'start' }).truncate).toBe('start');
    expect(style({ ...q, part: 'subtitle' }).fontFamily).toBe(HEADING_FONT);
    expect(style({ ...q, part: 'subtitle', variant: 'start' }).fontFamily).toBe(READOUT_FONT);
    expect(style({ ...q, part: 'metadata' }).fontFamily).toBeUndefined();
    expect(style({ ...q, part: 'metadata' }).flexShrink).toBe(0);
    expect(style({ ...q, part: 'trailingAction' }).padding).toEqual({ right: m.rowInsetX });
  });
  test(`${density} list selection preserves warnings and passive rows ignore hover`, () => {
    const q = { component: 'list-item', states: ['selected', 'focused'], tone: 'warning' } as const;
    const main = style({ ...q, part: 'main', variant: 'single' });
    expect(main.focusRing?.inset).toBe(t.stroke.strong);
    expect(main.edgeRules?.left?.color).toBe(t.colors.accent);
    expect(main.hover?.bg).toBe(t.colors.selectedHover);
    expect(style({ ...q, part: 'metadata' }).textColor).toBe(t.colors.warning);
    const passive = style({ ...q, part: 'main', variant: `passive-two-line-${density}` });
    expect(passive.minHeight).toBe(m.rowH + t.lineHeight.sm);
    expect(passive.hover).toBeUndefined();
    expect(passive.active).toBeUndefined();
  });
}
