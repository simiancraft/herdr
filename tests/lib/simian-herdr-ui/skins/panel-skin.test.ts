import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { HEADING_FONT, simianSpaceTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const t = simianSpaceTokens();
const style = (q: SkinStyleQuery) => resolvePartStyle(SIMIAN_SPACE_SKIN, t, q);

test('panel titles and notice text use the heading font while values inherit the readout font', () => {
  for (const [component, part] of [
    ['panel', 'heading'],
    ['alert', 'heading'],
    ['alert', 'message'],
    ['empty-state', 'heading'],
    ['empty-state', 'reason'],
  ] as const) {
    expect(style({ component, part }).fontFamily).toBe(HEADING_FONT);
  }
  expect(style({ component: 'panel', part: 'body' }).fontFamily).toBeUndefined();
});

test('panel overlay shields the content from a bright background', () => {
  const q = { component: 'panel', part: 'root' };
  expect(style({ ...q, variant: 'docked' }).bg).toBe(t.colors.glass);
  const overlay = style({ ...q, variant: 'overlay', states: ['selected', 'focused'] });
  expect(overlay.bg).toBe(t.colors.surface);
  expect(overlay.borderColor).toBe(t.colors.edge);
  expect(overlay.edgeRules?.left?.color).toBe(t.colors.accent);
  expect(overlay.focusRing).toBeUndefined();
});

for (const density of ['compact', 'regular'] as const) {
  test(`${density} panel aligns the three sections and reserves the utility controls`, () => {
    const q = { component: 'panel', density };
    const inset = t.density[density].rowInsetX;
    const header = style({ ...q, part: 'header' });
    const footer = style({ ...q, part: 'footer' });
    const body = style({ ...q, part: 'body' });
    expect(header.padding).toMatchObject({ x: inset });
    expect(footer.padding).toEqual(header.padding);
    expect(body.padding).toBe(inset);
    expect(body.gap).toBe(t.space.s16);
    expect(body.borderWidth).toBeUndefined();
    expect(header.borderWidth).toEqual({ bottom: t.stroke.hairline });
    expect(footer.borderWidth).toEqual({ top: t.stroke.hairline });
    expect(style({ ...q, part: 'heading' }).truncate).toBe('end');
    expect(style({ ...q, part: 'utilities' }).flexShrink).toBe(0);
    expect(style({ ...q, part: 'utilities', states: ['focused'] }).focusRing).toBeUndefined();
  });
}
