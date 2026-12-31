import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { radio } = await import('../../../../src/lib/simian-herdr-ui/skins/simian-space/radio.ts');
const { segmentedControl } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/segmented-control.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const skin = defineSkin({
  name: 'choices',
  components: { radio, 'segmented-control': segmentedControl },
});
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, q);

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} radio keeps the dot separate from keyboard focus`, () => {
    const q = { component: 'radio', density };
    const focus = style({ ...q, part: 'item', states: ['focused', 'unchecked'] });
    expect(focus.minHeight).toBe(m.hitH);
    expect(focus.gap).toBe(t.space.s6);
    expect(focus.focusRing?.radius).toBe(t.radius.none);
    expect(style({ ...q, part: 'circle', states: ['focused'] }).focusRing).toBeUndefined();
    const selected = { ...q, states: ['checked', 'disabled'] as const };
    const circle = style({ ...selected, part: 'circle' });
    const dot = style({ ...selected, part: 'dot' });
    expect([circle.width, circle.height]).toEqual([m.glyph, m.glyph]);
    expect(circle.radius).toBe(t.radius.pill);
    expect(circle.borderColor).toBe(t.colors.disabled);
    expect(dot.bg).toBe(t.colors.accent);
    expect([dot.width, dot.height]).toEqual([m.glyph - 8, m.glyph - 8]);
    expect(style({ ...selected, part: 'item' }).hover).toBeUndefined();
    expect(style({ ...q, part: 'item', states: ['readonly'] }).active).toBeUndefined();
    expect(style({ ...q, part: 'label' }).fontFamily).toBeUndefined();
  });

  test(`${density} segments preserve insets, dividers, and the selected baseline`, () => {
    const q = { component: 'segmented-control', density, part: 'segment' };
    expect(style({ ...q, part: 'root' }).height).toBe(m.hitH);
    expect(style({ ...q, part: 'divider' }).width).toBe(t.stroke.hairline);
    const label = style({ ...q, part: 'label' });
    expect(label.truncate).toBe(true);
    expect(label.fontFamily).toBeUndefined();
    const focus = style({ ...q, states: ['focused'] });
    const selected = style({ ...q, states: ['selected', 'focused'] });
    expect(focus.edgeRules).toBeUndefined();
    expect(focus.padding).toEqual({ x: m.insetX });
    expect(selected.padding).toEqual(focus.padding);
    expect(selected.focusRing?.inset).toBe(t.stroke.strong);
    expect(selected.hover?.bg).toBe(t.colors.selectedHover);
    expect(selected.active?.bg).toBe(t.colors.press);
    const locked = style({ ...q, states: ['selected', 'disabled'] });
    expect(locked.edgeRules?.bottom).toEqual({ color: t.colors.accent, width: t.stroke.strong });
    expect(locked.textColor).toBe(t.colors.disabled);
    expect(locked.hover).toBeUndefined();
    expect(locked.active).toBeUndefined();
  });
}
