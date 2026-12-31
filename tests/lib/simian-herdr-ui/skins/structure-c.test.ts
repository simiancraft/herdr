import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { SIMIAN_SPACE_SKIN: skin } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const t = simianSpaceTokens();

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, { ...q, density });
  test(`${density} breadcrumb shortens links before the current location`, () => {
    const q = { component: 'breadcrumb' };
    expect(style({ ...q, part: 'item' }).flexShrink).toBe(1);
    expect(style({ ...q, part: 'item', variant: 'current' }).flexShrink).toBe(0);
    const link = style({ ...q, part: 'link', states: ['focused'] });
    expect(link.truncate).toBe('end');
    expect(link.minHeight).toBe(m.hitH);
    expect(link.focusRing?.frameColor).toBe(t.colors.focusRing);
    expect(style({ ...q, part: 'link', states: ['disabled'] }).hover).toBeUndefined();
    const current = style({ ...q, part: 'current' });
    expect(current.textColor).toBe(t.colors.foreground);
    expect(current.hover).toBeUndefined();
    expect(current.minHeight).toBe(link.minHeight);
  });
  test(`${density} alert matches the edge, symbol, and spinner across tones`, () => {
    const glyphs = new Set<string>();
    for (const tone of ['neutral', 'info', 'accent', 'success', 'warning', 'danger'] as const) {
      const q = { component: 'alert', tone };
      const root = style({ ...q, part: 'root' });
      const mark = style({ ...q, part: 'toneMark' });
      const color = tone === 'neutral' ? t.colors.soft : t.colors[tone];
      expect(root.edgeRules?.left).toEqual({ width: t.stroke.strong, color });
      expect(root.padding).toBe(m.rowInsetX);
      expect(mark.width).toBe(t.control.iconMd);
      expect(mark.textColor).toBe(color);
      if (mark.glyph?.text) glyphs.add(mark.glyph.text);
      expect(style({ ...q, part: 'spinner' }).pendingIndicator?.color).toBe(color);
    }
    expect(glyphs.size).toBe(6);
    expect(style({ component: 'alert', part: 'content' }).minWidth).toBe(0);
    expect(style({ component: 'alert', part: 'actions' }).flexShrink).toBe(0);
  });
  test(`${density} empty views center the reason and separate the action`, () => {
    for (const variant of ['empty', 'filtered', 'unavailable']) {
      const q = { component: 'empty-state', variant };
      const root = style({ ...q, part: 'root' });
      expect(root.bg).toBe(t.colors.transparent);
      expect(root.alignItems).toBe('center');
      expect(root.gap).toBe(t.space.s6);
      expect(style({ ...q, part: 'reason' }).textColor).toBe(t.colors.soft);
      expect(style({ ...q, part: 'action' }).margin).toEqual({ top: t.space.s6 });
    }
  });
}
