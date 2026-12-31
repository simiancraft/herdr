import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { tag } = await import('../../../../src/lib/simian-herdr-ui/skins/simian-space/tag.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const skin = defineSkin({ name: 'tags', components: { tag } });
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, q);

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  const q = { component: 'tag', density };
  test(`${density} passive tags preserve space for the remove button`, () => {
    const root = style({ ...q, part: 'root', variant: `passive-removable-${density}` });
    expect(root.padding).toEqual({
      left: density === 'compact' ? t.space.s6 : t.space.s8,
      right: 0,
    });
    expect(root.hover).toBeUndefined();
    expect(root.active).toBeUndefined();
    expect(style({ ...q, part: 'glyph' }).width).toBe(m.glyph);
    const label = style({ ...q, part: 'label' });
    expect(label.truncate).toBe(true);
    expect(label.minWidth).toBe(0);
    const remove = style({ ...q, part: 'remove', states: ['focused'] });
    expect([remove.width, remove.height]).toEqual([m.hitH, m.hitH]);
    expect(remove.flexShrink).toBe(0);
    expect(remove.focusRing?.frameColor).toBe(t.colors.focusRing);
  });
  test(`${density} selection stays on the tag action through focus and pending states`, () => {
    const action = { ...q, part: 'action' };
    const selected = style({ ...action, states: ['focused', 'selected'] });
    expect(selected.focusRing?.inset).toBe(t.stroke.strong);
    expect(selected.edgeRules?.bottom?.color).toBe(t.colors.accent);
    expect(selected.hover?.bg).toBe(t.colors.selectedHover);
    expect(selected.active?.bg).toBe(t.colors.press);
    expect(style({ ...q, part: 'remove', states: ['selected'] }).edgeRules).toBeUndefined();
    for (const state of ['busy', 'disabled'] as const) {
      const locked = style({ ...action, states: ['selected', state] });
      expect(locked.height).toBe(m.hitH);
      expect(locked.edgeRules).toEqual(selected.edgeRules);
      expect(locked.active).toBeUndefined();
      expect(locked.hover).toBeUndefined();
    }
  });
}
