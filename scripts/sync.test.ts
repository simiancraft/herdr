import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { findPieces, LEDGER, pruneModFiles, pruneRefusal, sync } from './sync.ts';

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

  test('writes the code last, main.js after its parts, with nothing left to read in between', () => {
    const mod = 'mods/alpha/mods/alpha';
    const files = ['a-part.js', 'art/star.svg', 'main.js', 'mod.json', 'title.svg', 'z-part.js'];
    for (const rel of files) put(root, `${mod}/${rel}`, `new ${rel}`);
    const order: string[] = [];
    sync({
      root,
      home,
      write: (path, bytes) => {
        // Gone once the code is being written: whatever was not read before is missing.
        if (path.endsWith('.js')) rmSync(join(root, mod), { recursive: true, force: true });
        order.push(relative(join(home, 'mods/alpha'), path).replaceAll('\\', '/'));
        writeFileSync(path, bytes);
      },
    });
    expect(order).toEqual([
      'art/star.svg',
      'mod.json',
      'title.svg',
      'a-part.js',
      'z-part.js',
      'main.js',
    ]);
    for (const rel of files) expect(read(home, `mods/alpha/${rel}`)).toBe(`new ${rel}`);
  });

  test('a sync that stops before the code leaves the old code, and the next one finishes it', () => {
    const mod = 'mods/alpha/mods/alpha';
    put(root, `${mod}/main.js`, 'old');
    sync({ root, home });
    put(root, `${mod}/main.js`, 'new');
    put(root, `${mod}/title.svg`, 'new');
    const write = (path: string, bytes: Buffer) => {
      if (path.endsWith('.js')) throw new Error('stopped');
      writeFileSync(path, bytes);
    };
    expect(() => sync({ root, home, write })).toThrow('stopped');
    expect([read(home, 'mods/alpha/title.svg'), read(home, 'mods/alpha/main.js')]).toEqual([
      'new',
      'old',
    ]);
    const next = sync({ root, home }).outcomes[0];
    expect(next?.result === 'written' && next.files).toEqual(['main.js']);
    expect(read(home, 'mods/alpha/main.js')).toBe('new');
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

  test('prune removes stale files inside the piece mod folder only, leaving Herdr and external files untouched', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/alpha/mods/alpha/assets/sky.png', 'old-sky');
    put(root, 'mods/alpha/mods/alpha/assets/legacy/planet-0.png', 'old-planet');
    put(root, 'mods/alpha/layouts/alpha.json', '{}');
    sync({ root, home });

    // Replace old art with new art in the repo
    rmSync(join(root, 'mods/alpha/mods/alpha/assets/sky.png'));
    rmSync(join(root, 'mods/alpha/mods/alpha/assets/legacy/planet-0.png'));
    put(root, 'mods/alpha/mods/alpha/assets/sky.jpg', 'new-sky');

    // Files owned by Herdr or living outside mods/alpha must survive prune
    put(home, 'mods/alpha/jsconfig.json', '{}');
    put(home, 'mods/alpha/herdr.d.ts', '');
    put(home, 'mods/alpha/gpui-kit.d.ts', '');
    put(home, 'mods/other/keep.png', 'other-mod');
    put(home, 'data/alpha/cache.json', '{"ok":true}');

    const report = sync({ root, home, prune: true });
    const modOutcome = report.outcomes.find((o) => o.target.key === 'mods/alpha');
    expect(modOutcome?.result).toBe('written');
    if (modOutcome && modOutcome.result !== 'refused') {
      expect(modOutcome.pruned).toEqual(['assets/legacy/planet-0.png', 'assets/sky.png']);
      expect(modOutcome.wouldPrune).toEqual([]);
      expect(modOutcome.stale).toEqual([]);
    }

    expect(existsSync(join(home, 'mods/alpha/assets/sky.png'))).toBe(false);
    expect(existsSync(join(home, 'mods/alpha/assets/legacy/planet-0.png'))).toBe(false);
    expect(existsSync(join(home, 'mods/alpha/assets/legacy'))).toBe(false);
    expect(existsSync(join(home, 'mods/alpha/assets/sky.jpg'))).toBe(true);
    expect(existsSync(join(home, 'mods/alpha/jsconfig.json'))).toBe(true);
    expect(existsSync(join(home, 'mods/alpha/herdr.d.ts'))).toBe(true);
    expect(existsSync(join(home, 'mods/alpha/gpui-kit.d.ts'))).toBe(true);
    expect(existsSync(join(home, 'mods/other/keep.png'))).toBe(true);
    expect(existsSync(join(home, 'data/alpha/cache.json'))).toBe(true);
    expect(existsSync(join(home, 'layouts/alpha.json'))).toBe(true);
  });

  test('prune with dryRun lists what would be removed and deletes nothing', () => {
    put(root, 'mods/alpha/mods/alpha/main.js', 'x');
    put(root, 'mods/alpha/mods/alpha/assets/old.png', 'old');
    sync({ root, home });
    rmSync(join(root, 'mods/alpha/mods/alpha/assets/old.png'));

    const [outcome] = sync({ root, home, prune: true, dryRun: true }).outcomes;
    expect(outcome?.result).toBe('unchanged');
    if (outcome && outcome.result !== 'refused') {
      expect(outcome.wouldPrune).toEqual(['assets/old.png']);
      expect(outcome.pruned).toEqual([]);
      expect(outcome.stale).toEqual([]);
    }
    expect(existsSync(join(home, 'mods/alpha/assets/old.png'))).toBe(true);
  });

  test('prune refuses if the target path does not end in mods/<piece> or escapes the mod folder', () => {
    // Piece mods/alpha shipping a differently-named mod mods/other is refused on prune
    put(root, 'mods/alpha/mods/other/main.js', 'x');
    put(root, 'mods/alpha/mods/other/old.png', 'old');
    sync({ root, home });
    rmSync(join(root, 'mods/alpha/mods/other/old.png'));

    const [outcome] = sync({ root, home, prune: true }).outcomes;
    expect(outcome?.result).toBe('refused');
    if (outcome?.result === 'refused') {
      expect(outcome.why).toContain('mods/alpha');
    }
    expect(existsSync(join(home, 'mods/other/old.png'))).toBe(true);

    // Direct safety checks on malformed target paths and path-traversal stale entries
    const badTargets = [
      {
        piece: 'mods/alpha',
        kind: 'mod' as const,
        key: 'mods/alpha',
        source: join(root, 'mods/alpha/mods/alpha'),
        dest: home,
      },
      {
        piece: 'mods/alpha',
        kind: 'mod' as const,
        key: 'mods/alpha',
        source: join(root, 'mods/alpha/mods/alpha'),
        dest: join(home, 'mods'),
      },
      {
        piece: 'mods/alpha',
        kind: 'mod' as const,
        key: 'mods/other',
        source: join(root, 'mods/alpha/mods/other'),
        dest: join(home, 'mods/other'),
      },
      {
        piece: 'mods/alpha',
        kind: 'mod' as const,
        key: 'mods/alpha',
        source: join(root, 'mods/alpha/mods/alpha'),
        dest: join(home, 'other/alpha'),
      },
      {
        piece: 'mods/alpha',
        kind: 'layout' as const,
        key: 'layouts/alpha.json',
        source: join(root, 'mods/alpha/layouts/alpha.json'),
        dest: join(home, 'layouts/alpha.json'),
      },
    ];
    for (const target of badTargets) {
      expect(pruneRefusal(target, home)).toBeDefined();
      expect(() => pruneModFiles({ home, target, stale: ['old.png'] })).toThrow('refused to prune');
    }

    // Valid target still refuses a stale path attempting traversal outside mods/<piece>
    put(home, 'mods/escape.txt', 'keep');
    const validTarget = {
      piece: 'mods/alpha',
      kind: 'mod' as const,
      key: 'mods/alpha',
      source: join(root, 'mods/alpha/mods/alpha'),
      dest: join(home, 'mods/alpha'),
    };
    expect(pruneRefusal(validTarget, home)).toBeUndefined();
    expect(() => pruneModFiles({ home, target: validTarget, stale: ['../escape.txt'] })).toThrow(
      'escapes',
    );
    expect(existsSync(join(home, 'mods/escape.txt'))).toBe(true);
  });
});
