import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Glob } from 'bun';

const MOD = join(import.meta.dir, '../../../src/mods/simian-space');

/** Symbols that may stay: each is data or the sign of a drawn chart mark, never an icon. */
const ALLOWED = new Set([
  'model/blueprint.data.ts', // names of the options on a board
  'model/factory/looks.ts', // the mark of a factory's chart line
  'views/flow/charts.ts', // the key to a mark that the same chart draws
]);

/** Files that still draw a symbol where an icon belongs. This list only gets shorter. */
const TO_DO: readonly string[] = [
  'bodies/moon.ts',
  'bodies/planet.ts',
  'marks/issue-chip.ts',
  'model/factory/activity.ts',
  'model/family.ts',
  'model/format/agent.ts',
  'model/format/fleet.ts',
  'model/format/station.ts',
  'model/presentation.ts',
  'runtime/factory-looks-view.ts',
  'runtime/registered-factory-card.ts',
  'runtime/registration-view.ts',
  'ui/accordion.ts',
  'ui/disclosure.ts',
  'views/agents/index.ts',
  'views/agents/parts/ended-place.ts',
  'views/agents/parts/roster-controls.ts',
  'views/atlas/index.ts',
  'views/atlas/traffic.ts',
  'views/factory/parts/legend.ts',
  'views/factory/parts/overview.ts',
  'views/factory/stations/phase-block.ts',
  'views/factory/stations/station-card.ts',
  'views/inspector/parts/station-lane-row.ts',
  'views/inspector/subjects/card.ts',
  'views/inspector/subjects/issue-reading.ts',
  'views/inspector/subjects/issue-text.ts',
  'views/settings/sections/about.ts',
  'views/settings/sections/data.ts',
  'views/settings/sections/guide.ts',
  'views/shell/parts/factory-rail-card.ts',
  'views/shell/parts/universe-rail-cards.ts',
  'views/shell/rail.ts',
  'views/shell/top-bar.ts',
  'views/tree/index.ts',
  'views/tree/tile.ts',
  'views/universe/band/system-band.ts',
  'views/universe/dock/shuttle.ts',
  'views/universe/parts/peer-card.ts',
  'views/universe/parts/system-card.ts',
  'views/universe/parts/system-cue.ts',
  'views/universe/spatial-stage.ts',
];

// Arrows, technical signs, shapes, and dingbats; then signs that stand alone or open a text.
const SYMBOL =
  /[\u2190-\u21ff\u2300-\u23ff\u2442\u24d8\u25a0-\u27bf\u2b00-\u2bff]|(?<=['"`])[!×?] |(['"`])[×‹›−]\1|`×\$| ›`/;

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

test('a symbol in a text is found, and a comment or a plain text is not', () => {
  for (const source of [
    "'☾ Relay'",
    "'▾'",
    "'! 2'",
    "'? Unknown'",
    '`× $name failed`',
    "'‹'",
    '`×$n`',
  ])
    expect(SYMBOL.test(source)).toBe(true);
  for (const source of ["'Settings › Data'", "'≥ 2 h'", "'a · b'", "'!'.length", "'–'"])
    expect(SYMBOL.test(source)).toBe(false);
  expect(withoutComments("/** `☾ ` */\nconst a = 1; // ◆\n'https://x'")).not.toMatch(SYMBOL);
});

test('no text symbol stands in for an icon, except in the files still to be done', () => {
  const found = [...new Glob('**/*.ts').scanSync(MOD)]
    .filter((file) => !ALLOWED.has(file))
    .filter((file) => SYMBOL.test(withoutComments(readFileSync(join(MOD, file), 'utf8'))))
    .sort();
  expect(found).toEqual([...TO_DO]);
});
