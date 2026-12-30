import { describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { sectionEyebrow } = await importMod<{
  sectionEyebrow: (
    t: Record<string, string>,
    title: string,
    trailingZone?: string | RecordedNode,
  ) => RecordedNode;
}>('ui/section.ts');

describe('ui/section primitive', () => {
  test('renders uppercase title with optional string or element trailing zone', () => {
    const t = uiTokens();

    const plain = sectionEyebrow(t, 'Legend');
    expect(plain.kind).toBe('h_flex');
    expect(plain.childNodes.length).toBe(1);
    expect(collectText(plain)).toEqual(['LEGEND']);

    const emptyTrailing = sectionEyebrow(t, 'Legend', '');
    expect(emptyTrailing.childNodes.length).toBe(1);

    const withString = sectionEyebrow(t, 'Systems', '3');
    expect(withString.childNodes.length).toBe(2);
    expect(collectText(withString)).toEqual(['SYSTEMS', '3']);
    expect(lastCallArg(withString.childNodes[1] as RecordedNode, 'text_color')).toBe(t.textDim);

    const el = createNode('div');
    (el as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('right-slot')
      .child('Action');
    const withElement = sectionEyebrow(t, 'Boards', el);
    expect(withElement.childNodes.length).toBe(2);
    expect(findById(withElement, 'right-slot')).not.toBeNull();
  });
});
