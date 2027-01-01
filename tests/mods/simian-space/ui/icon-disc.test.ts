import { expect, test } from 'bun:test';
import {
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { iconDisc } = await importMod<{
  iconDisc: (options: Record<string, unknown>) => RecordedNode;
}>('ui/icon-disc.ts');

test('draws an icon of at least 10 px in its own ink on a filled round disc', () => {
  const t = uiTokens();
  const icon = 'mods/simian-space/failed.svg';
  const disc = iconDisc({ icon, side: 14, fill: t.error, ink: t.canvasBg, spoken: 'Failed' });
  const sign = disc.childNodes[0] as RecordedNode;

  expect(signsOf(disc)).toBe('[failed]');
  expect(lastCallArg(disc, 'size')).toBe(14);
  expect(lastCallArg(disc, 'bg')).toBe(t.error);
  expect(disc.calls.some((c) => c.method === 'rounded_full')).toBe(true);
  expect(lastCallArg(disc, 'accessibility_label')).toBe('Failed');
  expect(lastCallArg(sign, 'size')).toBe(10);
  expect(lastCallArg(sign, 'text_color')).toBe(t.canvasBg);

  const beside = iconDisc({ icon, side: 22, fill: t.error, ink: t.canvasBg });
  expect(lastCallArg(beside, 'accessibility_label')).toBeUndefined();
});
