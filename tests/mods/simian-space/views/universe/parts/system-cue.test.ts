import { describe, expect, test } from 'bun:test';
import {
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();
const { div } = await import('gpui-kit');
const { uiTokens } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );
const { renderSystemButtons } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/universe/parts/system-cue.ts')
>('views/universe/parts/system-cue.ts');

describe('views/universe/parts/system-cue', () => {
  test('keeps one height with and without the small map and the marks of the row', () => {
    const places = { open: false, show: () => {} };
    for (const hasPlaces of [false, true]) {
      for (const hasMarks of [false, true]) {
        const line = renderSystemButtons({
          t: uiTokens(),
          padX: 20,
          places: hasPlaces ? places : undefined,
          marksZone: hasMarks ? div().id('marks') : null,
        }) as unknown as RecordedNode;
        // Marks that do not fit may take a further line, so the height is the least one.
        expect(lastCallArg(line, 'min_h')).toBe(32);
        expect(line.childNodes.map(({ idName }) => idName)).toEqual([
          ...(hasPlaces ? ['system-places'] : []),
          ...(hasMarks ? ['marks'] : []),
        ]);
        expect(findById(line, 'system-places') !== null).toBe(hasPlaces);
      }
    }
  });
});
