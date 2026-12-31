import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { SIMIAN_SPACE_SKIN: skin } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const c = t.colors;
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, q);

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} checkbox keeps the tick and dash legible when focused or disabled`, () => {
    const q = { component: 'checkbox', density };
    for (const value of ['unchecked', 'indeterminate', 'checked'] as const) {
      for (const disabled of [false, true]) {
        const states = disabled
          ? ([value, 'disabled', 'focused'] as const)
          : ([value, 'focused'] as const);
        const root = style({ ...q, part: 'root', states });
        const box = style({ ...q, part: 'box', states });
        expect(root.minHeight).toBe(m.hitH);
        expect(root.gap).toBe(t.space.s6);
        expect(root.focusRing?.frameColor).toBe(c.focusRing);
        expect([box.width, box.height]).toEqual([m.glyph, m.glyph]);
        const ink = disabled ? c.disabled : c.accent;
        expect(box.bg).toBe(value === 'checked' ? ink : c.well);
        if (value !== 'unchecked') {
          expect(style({ ...q, part: 'indicator', states }).textColor).toBe(
            value === 'checked' ? c.well : ink,
          );
        }
      }
    }
    expect(style({ ...q, part: 'box', tone: 'success', states: ['checked', 'invalid'] }).bg).toBe(
      c.danger,
    );
    expect(style({ ...q, part: 'root', states: ['readonly'] }).active).toBeUndefined();
  });

  test(`${density} toggle separates the latch from a momentary press`, () => {
    const q = { component: 'toggle', density, part: 'root' };
    const held = style({ ...q, states: ['active'] });
    const on = style({ ...q, states: ['icon-only', 'pressed', 'active', 'focused'] });
    expect([on.width, on.height]).toEqual([m.hitH, m.hitH]);
    expect(held.bg).toBe(c.press);
    expect(on.bg).toBe(held.bg);
    expect(held.edgeRules?.bottom).toBeUndefined();
    expect(on.edgeRules?.bottom).toEqual({ width: t.stroke.strong, color: c.accent });
    expect(on.focusRing?.inset).toBe(t.stroke.strong);
    expect(style({ ...q, part: 'glyph', states: ['pressed'] }).glyph?.size).toBe(m.glyph);
    for (const state of ['disabled', 'busy'] as const) {
      const off = style({ ...q, states: ['pressed', state] });
      expect(off.edgeRules?.bottom).toEqual(on.edgeRules?.bottom);
      expect(off.hover).toBeUndefined();
      expect(off.active).toBeUndefined();
    }
    expect(style({ ...q, part: 'spinner', states: ['icon-only', 'busy'] }).position).toBe(
      'absolute',
    );
  });
}
