#!/usr/bin/env bun
/**
 * Copy this repository's pieces into a Herdr home, where Herdr loads them. A piece is a folder in
 * `mods/` or `layouts/`, itself laid out like the home: `mods/<name>/`, and for a layout
 * `layouts/<name>.json`, with `themes/` when it brings its own. Herdr reloads a mod when one of its
 * files changes, so a sync is how an edit here reaches the window; only files whose bytes differ
 * are written.
 *
 *   bun scripts/sync.ts               # every piece
 *   bun scripts/sync.ts <piece> ...   # only these: `mods/<name>`, `layouts/<name>`, or `<name>`
 *   bun scripts/sync.ts --dry-run     # say what would change; write nothing
 *   bun scripts/sync.ts --check       # then run `herdr-app check` on every mod written
 *
 * This syncs one home and depends on no other file, since `homes.ts` also runs it on other machines.
 * The home is `$HERDR_APP_HOME`, else `~/.config/herdr-app`; `$HERDR_APP` is the app that checks,
 * else `herdr-app`. Nothing is written over what is not this script's: a name Herdr ships (its `installed.json`) is refused, and so is any target that
 * already exists and is not in the ledger this script keeps in the home (`.simiancraft-herdr.json`).
 * Nothing in the home is deleted: a file the repository no longer has is reported as stale, for a
 * person to remove. A piece's `keys.json` is reported, never merged; merge it by hand.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';

/** The ledger of targets this script has written, kept in the home it writes to. */
export const LEDGER = '.simiancraft-herdr.json';

/** Files Herdr writes into a mod folder itself: never copied, never reported as stale. */
export const HERDR_WRITES = new Set(['jsconfig.json', 'herdr.d.ts', 'gpui-kit.d.ts']);

/** The folders of a piece that mirror the home, and what each holds. */
const KINDS = { mods: 'mod', layouts: 'layout', themes: 'theme' } as const;

/** Where this repository keeps its pieces. */
const SHELVES = ['mods', 'layouts'] as const;

export type Kind = (typeof KINDS)[keyof typeof KINDS];

export type Target = {
  /** The piece's folder in this repository: `mods/x`, `layouts/x`. */
  piece: string;
  kind: Kind;
  /** The path relative to the home, which is also the ledger's key: `mods/x`, `layouts/x.json`. */
  key: string;
  source: string;
  dest: string;
};

export type Outcome =
  | { target: Target; result: 'written' | 'would-write'; files: string[]; stale: string[] }
  | { target: Target; result: 'unchanged'; stale: string[] }
  | { target: Target; result: 'refused'; why: string };

export type Report = {
  outcomes: Outcome[];
  /** Pieces that carry a `keys.json`, which is merged by hand. */
  keys: string[];
  /** Piece names asked for that this repository does not have. */
  unknown: string[];
};

export function defaultHome(): string {
  return process.env.HERDR_APP_HOME ?? join(homedir(), '.config', 'herdr-app');
}

/** Every folder in `mods/` and `layouts/` that itself holds something for the home. */
export function findPieces(root: string): string[] {
  return SHELVES.filter((shelf) => existsSync(join(root, shelf)))
    .flatMap((shelf) => visible(join(root, shelf), 'dir').map((name) => `${shelf}/${name}`))
    .filter((piece) => Object.keys(KINDS).some((dir) => existsSync(join(root, piece, dir))));
}

function visible(dir: string, kind: 'file' | 'dir'): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .filter((entry) => (kind === 'dir' ? entry.isDirectory() : entry.isFile()))
    .map((entry) => entry.name)
    .sort();
}

/** What one piece puts into the home: each mod folder, each layout file, each theme file. */
export function targetsOf(root: string, piece: string, home: string): Target[] {
  const out: Target[] = [];
  for (const [dir, kind] of Object.entries(KINDS) as [keyof typeof KINDS, Kind][]) {
    const from = join(root, piece, dir);
    if (!existsSync(from)) continue;
    const names = kind === 'mod' ? visible(from, 'dir') : visible(from, 'file');
    for (const name of names) {
      const key = `${dir}/${name}`;
      out.push({ piece, kind, key, source: join(from, name), dest: join(home, key) });
    }
  }
  return out;
}

/** Mod names and layout names Herdr ships, from the home's `installed.json`. */
export function shippedNames(home: string): { mods: Set<string>; layouts: Set<string> } {
  const file = join(home, 'installed.json');
  const keys = existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8'))) : [];
  const layouts = keys.filter((k) => k.startsWith('layout:')).map((k) => k.slice('layout:'.length));
  return {
    mods: new Set(keys.filter((k) => !k.startsWith('layout:'))),
    layouts: new Set(layouts),
  };
}

function readLedger(home: string): Set<string> {
  const file = join(home, LEDGER);
  if (!existsSync(file)) return new Set();
  return new Set(JSON.parse(readFileSync(file, 'utf8')) as string[]);
}

/** Every visible file under a folder, as paths relative to it, Herdr's own files left out. */
function filesUnder(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...filesUnder(join(dir, entry.name), rel));
    else if (entry.isFile() && !(prefix === '' && HERDR_WRITES.has(entry.name))) out.push(rel);
  }
  return out.sort();
}

function differs(source: string, dest: string): boolean {
  if (!existsSync(dest)) return true;
  return !readFileSync(source).equals(readFileSync(dest));
}

function refusal(target: Target, shipped: ReturnType<typeof shippedNames>): string | undefined {
  if (target.kind === 'mod' && shipped.mods.has(parse(target.key).base)) {
    return `Herdr ships a mod named '${parse(target.key).base}'; give this one another name`;
  }
  if (target.kind === 'layout' && shipped.layouts.has(parse(target.key).name)) {
    return `Herdr ships a layout named '${parse(target.key).name}'; give this one another name`;
  }
  return undefined;
}

export function sync(options: {
  root: string;
  home: string;
  pieces?: string[];
  dryRun?: boolean;
}): Report {
  const { root, home, dryRun = false } = options;
  const all = findPieces(root);
  const asked = options.pieces?.length ? options.pieces : all;
  const isAsked = (name: string, piece: string) => name === piece || name === basename(piece);
  const unknown = asked.filter((name) => !all.some((piece) => isAsked(name, piece)));
  const pieces = all.filter((piece) => asked.some((name) => isAsked(name, piece)));
  const shipped = shippedNames(home);
  const ledger = readLedger(home);
  const before = ledger.size;
  const claimed = new Map<string, string>();
  const outcomes: Outcome[] = [];

  for (const piece of pieces) {
    for (const target of targetsOf(root, piece, home)) {
      const owner = claimed.get(target.key);
      const why =
        refusal(target, shipped) ??
        (owner ? `the piece '${owner}' already provides ${target.key}` : undefined) ??
        (existsSync(target.dest) && !ledger.has(target.key)
          ? `${target.key} is already in the home and this script did not write it`
          : undefined);
      if (why) {
        outcomes.push({ target, result: 'refused', why });
        continue;
      }
      claimed.set(target.key, piece);

      const isFolder = statSync(target.source).isDirectory();
      const files = isFolder ? filesUnder(target.source) : [''];
      const pathOf = (base: string, rel: string) => (rel ? join(base, rel) : base);
      const changed = files.filter((rel) =>
        differs(pathOf(target.source, rel), pathOf(target.dest, rel)),
      );
      const stale =
        isFolder && existsSync(target.dest)
          ? filesUnder(target.dest).filter((rel) => !files.includes(rel))
          : [];

      if (changed.length === 0) {
        outcomes.push({ target, result: 'unchanged', stale });
        continue;
      }
      if (!dryRun) {
        for (const rel of changed) {
          const dest = pathOf(target.dest, rel);
          mkdirSync(dirname(dest), { recursive: true });
          writeFileSync(dest, readFileSync(pathOf(target.source, rel)));
        }
        ledger.add(target.key);
      }
      outcomes.push({
        target,
        result: dryRun ? 'would-write' : 'written',
        files: changed.map((rel) => rel || parse(target.key).base),
        stale,
      });
    }
  }

  if (!dryRun && ledger.size !== before) {
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, LEDGER), `${JSON.stringify([...ledger].sort(), null, 2)}\n`);
  }
  const keys = pieces.filter((piece) => existsSync(join(root, piece, 'keys.json')));
  return { outcomes, keys, unknown };
}

function describe(outcome: Outcome): string[] {
  const head = `${outcome.target.piece}: ${outcome.target.key}`;
  if (outcome.result === 'refused') return [`refused  ${head}: ${outcome.why}`];
  const lines =
    outcome.result === 'unchanged'
      ? [`same     ${head}`]
      : [
          `${outcome.result === 'written' ? 'wrote' : 'would'}    ${head} (${outcome.files.join(', ')})`,
        ];
  for (const rel of outcome.stale)
    lines.push(`  stale: ${outcome.target.key}/${rel} is not in the repo`);
  return lines;
}

/** A path as `herdr-app` reads it: from WSL, a Windows one needs a Windows path. */
function pathFor(app: string, path: string): string {
  if (process.platform !== 'linux' || !app.endsWith('.exe')) return path;
  return Bun.spawnSync(['wslpath', '-w', path]).stdout.toString().trim();
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const check = args.includes('--check');
  const pieces = args.filter((arg) => !arg.startsWith('--'));
  const home = defaultHome();
  const root = resolve(import.meta.dir, '..');
  const report = sync({ root, home, pieces, dryRun });

  console.log(`home: ${home}${dryRun ? '  (dry run)' : ''}`);
  for (const outcome of report.outcomes) for (const line of describe(outcome)) console.log(line);
  for (const piece of report.unknown) console.log(`unknown  ${piece}: no such piece`);
  for (const piece of report.keys)
    console.log(`keys     ${piece}: has a keys.json; merge it by hand`);
  if (report.outcomes.length === 0 && report.unknown.length === 0) console.log('no pieces yet');

  let failed = report.unknown.length > 0 || report.outcomes.some((o) => o.result === 'refused');
  if (check && !dryRun) {
    const app = process.env.HERDR_APP ?? 'herdr-app';
    for (const outcome of report.outcomes) {
      if (outcome.target.kind !== 'mod' || outcome.result === 'refused') continue;
      try {
        const run = Bun.spawnSync([app, 'check', pathFor(app, outcome.target.dest)], {
          stdout: 'inherit',
          stderr: 'inherit',
        });
        if (run.exitCode !== 0) failed = true;
      } catch (error) {
        console.log(`check    herdr-app could not run: ${(error as Error).message}`);
        failed = true;
      }
    }
  }
  process.exit(failed ? 1 : 0);
}
