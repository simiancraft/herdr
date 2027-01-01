import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { auditKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const style = (q: SkinStyleQuery) => resolvePartStyle(SIMIAN_SPACE_SKIN, t, q);
test('night palette passes the kit audit', () => expect(auditKitTokens(t).ok).toBe(true));
for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} button keeps selection outside the focus frame`, () => {
    const q = { component: 'button', part: 'root', density };
    const s = style({ ...q, states: ['selected', 'focused', 'disabled'] });
    expect(s.height).toBe(m.hitH);
    expect(s.focusRing?.inset).toBe(s.edgeRules?.left?.width);
    expect(s.hover).toBeUndefined();
    expect(s.active).toBeUndefined();
    expect(s.textColor).toBe(t.colors.disabled);
    expect(style({ ...q, states: ['icon-only'] }).width).toBe(m.hitH);
    expect(style({ ...q, states: ['busy'] }).height).toBe(s.height);
  });
  test(`${density} quiet commands keep a circular glyph and a square focus target`, () => {
    const q = { component: 'button', variant: 'ghost', density };
    const leading = style({ ...q, part: 'leading' });
    expect(leading.minWidth).toBe(m.discSize);
    expect(leading.height).toBe(m.discSize);
    expect(leading.radius).toBe(t.radius.pill);
    expect(style({ ...q, part: 'root', states: ['focused'] }).focusRing?.radius).toBe(
      t.radius.none,
    );
    expect(style({ ...q, part: 'leading', states: ['busy'] }).height).toBe(leading.height);
    expect(style({ ...q, part: 'leading', states: ['disabled'] }).hover).toBeUndefined();
  });
  test(`${density} switch is centered over the rail and stays inside both ends`, () => {
    const q = { component: 'switch', part: 'thumb', density };
    const off = style(q);
    const on = style({ ...q, states: ['checked'] });
    const track = style({ ...q, part: 'track' });
    const top = (m.switchThumb - m.switchTrackH) / 2;
    expect(track.height).toBe(m.switchThumb);
    expect(track.width).toBe(m.switchTrackW);
    expect(off.width).toBe(m.switchTrackH);
    expect(off.height).toBe(m.switchTrackH);
    expect(off.inset).toEqual({ left: 0, top });
    expect(on.inset).toEqual({ left: m.switchTrackW - m.switchTrackH, top });
    expect(on.bg).toBe(t.colors.accent);
    expect(style({ ...q, tone: 'danger', states: ['checked'] }).bg).toBe(t.colors.danger);
    const disabled = style({ ...q, tone: 'danger', states: ['checked', 'disabled'] });
    expect(disabled.bg).toBe(t.colors.disabled);
    expect(disabled.inset).toEqual(on.inset);
  });
  test(`${density} disclosure direction, selection and focus are independent`, () => {
    const q = { component: 'accordion', part: 'trigger', density };
    const s = style({ ...q, states: ['selected', 'open', 'focused'] });
    expect(s.minHeight).toBe(m.rowH);
    expect(s.focusRing?.frameColor).toBe(t.colors.focusRing);
    expect(s.edgeRules?.left?.color).toBe(t.colors.accent);
    expect(style({ ...q, states: ['open'] }).edgeRules).toBeUndefined();
    const glyph = (open: boolean) =>
      style({ ...q, part: 'indicator', states: [open ? 'open' : 'closed'] }).glyph?.orientation;
    expect([glyph(true), glyph(false)]).toEqual(['down', 'right']);
  });
}
