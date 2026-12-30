import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findPieces, LEDGER, sync } from './sync.ts';

let root: string;
let home: string;
let scratch: string;

function put(base: string, rel: string, text: string): void {
  const path = join(base, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

const read = (base: string, rel: string) => readFileSync(join(base, rel), 'utf8');
const ledger = () => JSON.parse(read(home, LEDGER)) as string[];

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'herdr-sync-'));
  root = join(scratch, 'repo');
  home = join(scratch, 'home');
  mkdirSync(root);
  put(home, 'installed.json', JSON.stringify({ 'sheet-pane': {}, 'layout:main': {} }));
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe('findPieces', () => {
  test('a piece is a folder in mods or layouts that holds something for the home', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', '');
    put(root, 'layouts/beta/layouts/beta.json', '{}');
    put(root, 'mods/notes/README.md', '');
    put(root, 'mods/.hidden/mods/x/main.js', '');
    put(root, 'src/mods/alpha/main.ts', '');
    expect(findPieces(root)).toEqual(['mods/alpha', 'layouts/beta']);
  });

  test('a repository without pieces has none', () => {
    expect(findPieces(root)).toEqual([]);
  });
});

describe('sync', () => {
  test('copies a mod and a layout into an empty home and records them', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'export default 1;');
    put(root, 'mods/alpha/mods/alpha/mod.json', '{}');
    put(root, 'mods/alpha/layouts/alpha.json', '{"a":1}');
    const report = sync({ root, home });
    expect(report.outcomes.map((o) => [o.target.key, o.result])).toEqual([
      ['mods/alpha', 'written'],
      ['layouts/alpha.json', 'written'],
    ]);
    expect(read(home, 'mods/alpha/main.js')).toBe('export default 1;');
    expect(read(home, 'layouts/alpha.json')).toBe('{"a":1}');
    expect(ledger()).toEqual(['layouts/alpha.json', 'mods/alpha']);
  });

  test('a second run with no edits writes nothing', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    sync({ root, home });
    const again = sync({ root, home });
    expect(again.outcomes.map((o) => o.result)).toEqual(['unchanged']);
  });

  test('writes only the files that changed', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'one');
    put(root, 'mods/alpha/mods/alpha/mod.json', '{}');
    sync({ root, home });
    put(root, 'mods/alpha/mods/alpha/main.js', 'two');
    const [outcome] = sync({ root, home }).outcomes;
    expect(outcome?.result === 'written' && outcome.files).toEqual(['main.js']);
    expect(read(home, 'mods/alpha/main.js')).toBe('two');
  });

  test('refuses a name Herdr ships', () => {
    put(root, 'mods/alpha/mods/sheet-pane/main.js', 'mine');
    put(root, 'mods/alpha/layouts/main.json', '{}');
    const report = sync({ root, home });
    expect(report.outcomes.map((o) => o.result)).toEqual(['refused', 'refused']);
    expect(existsSync(join(home, 'mods/sheet-pane'))).toBe(false);
  });

  test('refuses a target already in the home that it did not write, and leaves it alone', () => {
    put(home, 'mods/alpha/main.js', 'someone else');
    put(root, 'mods/alpha/mods/alpha/main.js', 'mine');
    const [outcome] = sync({ root, home }).outcomes;
    expect(outcome?.result).toBe('refused');
    expect(read(home, 'mods/alpha/main.js')).toBe('someone else');
  });

  test('refuses a second piece that provides the same target', () => {
    put(root, 'mods/alpha/mods/shared/main.js', 'a');
    put(root, 'mods/beta/mods/shared/main.js', 'b');
    const report = sync({ root, home });
    expect(report.outcomes.map((o) => [o.target.piece, o.result])).toEqual([
      ['mods/alpha', 'written'],
      ['mods/beta', 'refused'],
    ]);
    expect(read(home, 'mods/shared/main.js')).toBe('a');
  });

  test('reports a file the repository no longer has, deletes nothing, and ignores what Herdr writes', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/alpha/mods/alpha/old.js', 'y');
    sync({ root, home });
    rmSync(join(root, 'mods/alpha/mods/alpha/old.js'));
    put(home, 'mods/alpha/jsconfig.json', '{}');
    put(home, 'mods/alpha/herdr.d.ts', '');
    const [outcome] = sync({ root, home }).outcomes;
    expect(outcome?.result === 'unchanged' && outcome.stale).toEqual(['old.js']);
    expect(existsSync(join(home, 'mods/alpha/old.js'))).toBe(true);
  });

  test('never copies the files Herdr writes into a mod folder', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/alpha/mods/alpha/jsconfig.json', '{}');
    sync({ root, home });
    expect(existsSync(join(home, 'mods/alpha/jsconfig.json'))).toBe(false);
  });

  test('a dry run writes nothing, not even the ledger', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    const [outcome] = sync({ root, home, dryRun: true }).outcomes;
    expect(outcome?.result).toBe('would-write');
    expect(existsSync(join(home, 'mods/alpha'))).toBe(false);
    expect(existsSync(join(home, LEDGER))).toBe(false);
  });

  test('syncs only the pieces asked for, and names the ones it does not have', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/beta/mods/beta/main.js', 'y');
    const report = sync({ root, home, pieces: ['beta', 'gamma'] });
    expect(report.outcomes.map((o) => o.target.key)).toEqual(['mods/beta']);
    expect(report.unknown).toEqual(['gamma']);
  });

  test('a piece can be asked for by its folder, which tells a mod from a layout of the same name', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'layouts/alpha/layouts/alpha.json', '{}');
    const keys = (pieces: string[]) =>
      sync({ root, home, pieces, dryRun: true }).outcomes.map((o) => o.target.key);
    expect(keys(['layouts/alpha'])).toEqual(['layouts/alpha.json']);
    expect(keys(['alpha'])).toEqual(['mods/alpha', 'layouts/alpha.json']);
  });

  test('reports a keys.json to merge by hand and never copies it', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/alpha/keys.json', '{}');
    const report = sync({ root, home });
    expect(report.keys).toEqual(['mods/alpha']);
    expect(existsSync(join(home, 'keys.json'))).toBe(false);
  });
});
