import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { FACTORY_KIND_ORDER } from '../../../../src/mods/simian-space/model/presentation.ts';
import type { IssueKind } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin, lastCallArg, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();

const { kindMark } = await importMod<{
  kindMark: (kind: IssueKind, color: string, size?: number) => RecordedNode;
}>('marks/kind-mark.ts');
const ICON_FOLDER = join(import.meta.dir, '../../../../src/mods/simian-space/assets/icons');

test('each known kind has a drawing of its own, and an unknown one an empty ring of that size', () => {
  const drawings = new Set<string>();
  for (const kind of FACTORY_KIND_ORDER) {
    const mark = kindMark(kind, '#abcdef', 13);
    expect(lastCallArg(mark, 'size')).toBe(13);
    if (kind === 'unknown') {
      const ring = mark.childNodes[0] as RecordedNode;
      expect(mark.kind).not.toBe('svg');
      expect(lastCallArg(ring, 'border_color')).toBe('#abcdef');
      expect(lastCallArg(ring, 'bg')).toBeUndefined();
      continue;
    }
    const file = `${mark.srcPath}`.replace('mods/simian-space/', '');
    expect(existsSync(join(ICON_FOLDER, file)), file).toBe(true);
    expect(lastCallArg(mark, 'text_color')).toBe('#abcdef');
    drawings.add(file);
  }
  expect(drawings.size).toBe(FACTORY_KIND_ORDER.length - 1);
});
