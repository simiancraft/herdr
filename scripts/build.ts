#!/usr/bin/env bun
/**
 * Compile the mods in `src/mods/` into the folders people install.
 *
 *   src/mods/<name>/main.ts, link.ts   ->  mods/<name>/mods/<name>/main.js, link.js
 *   src/mods/<name>/<anything else>    ->  copied beside them (mod.json, icons, a license)
 *
 * Herdr loads only JavaScript, and a mod may not import from outside its own folder. So each entry
 * becomes one file, with the parts of `src/lib/` it uses compiled in, and every mod installs alone.
 * The output folder belongs to this script: a file in it that no source accounts for is removed.
 *
 *   bun run build             # type-check, then write what changed
 *   bun scripts/build.ts --check   # write nothing; fail if the committed output is not current
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { build as bundle } from 'esbuild';
import { HERDR_WRITES } from './sync.ts';

/** The files Herdr loads by name. Any other `.ts` file is a module one of these imports. */
const ENTRIES = ['main', 'link'];

/** What Herdr provides at run time, as `types/` declares it. Importing any other package is an error. */
const PROVIDED = [
  'herdr',
  ...['gpui-kit', 'gpui-base', 'gpui-fps'],
  ...['buffer', 'console', 'crypto', 'fs/promises', 'net', 'os', 'path', 'process', 'url'],
  ...['websocket', 'zlib'],
];

/** Output files by their path in the repository. */
export type Built = Map<string, Uint8Array>;

export type Drift = { missing: string[]; stale: string[]; leftover: string[] };

const outputOf = (name: string) => `mods/${name}/mods/${name}`;
const FLATTENED_ASSET_PREFIXES = ['assets/icons/', 'assets/art/'] as const;

function outputAssetRelativePath(file: string): string {
  for (const prefix of FLATTENED_ASSET_PREFIXES) {
    if (file.startsWith(prefix)) {
      return file.slice(prefix.length);
    }
  }
  return file;
}

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .map((path) => path.replaceAll('\\', '/'))
    .sort();
}

export function findSources(root: string): string[] {
  const dir = join(root, 'src/mods');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

async function compile(root: string, name: string, entry: string): Promise<Uint8Array> {
  const source = `src/mods/${name}/${entry}.ts`;
  const result = await bundle({
    absWorkingDir: root,
    entryPoints: [source],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    charset: 'utf8',
    external: PROVIDED,
    // Keeps `/*! ... */` where it stands: the notices a modified file must carry.
    legalComments: 'inline',
    banner: {
      js: `// Built from TypeScript: edit ${source}, not this file.\n// https://github.com/simiancraft/herdr`,
    },
    logLevel: 'silent',
  });
  const [file] = result.outputFiles;
  if (!file) throw new Error(`${source}: the build produced nothing`);
  return file.contents;
}

export async function build(root: string): Promise<Built> {
  const built: Built = new Map();
  for (const name of findSources(root)) {
    const dir = join(root, 'src/mods', name);
    const files = filesUnder(dir);
    const entries = ENTRIES.filter((entry) => files.includes(`${entry}.ts`));
    if (entries.length === 0) throw new Error(`src/mods/${name}: needs a main.ts or a link.ts`);
    if (!files.includes('mod.json')) throw new Error(`src/mods/${name}: needs a mod.json`);
    const seenOutputs = new Map<string, string>();
    for (const entry of entries) {
      const target = `${outputOf(name)}/${entry}.js`;
      seenOutputs.set(target, `${entry}.ts`);
      built.set(target, await compile(root, name, entry));
    }
    for (const file of files) {
      if (file.endsWith('.ts')) continue;
      // It would be copied without ever being type-checked.
      if (/\.[cm]?jsx?$/.test(file))
        throw new Error(`src/mods/${name}/${file}: write it in TypeScript`);
      const target = `${outputOf(name)}/${outputAssetRelativePath(file)}`;
      const existing = seenOutputs.get(target);
      if (existing !== undefined) {
        throw new Error(
          `src/mods/${name}/${file}: collides with src/mods/${name}/${existing} at ${target}`,
        );
      }
      seenOutputs.set(target, file);
      built.set(target, readFileSync(join(dir, file)));
    }
  }
  return built;
}

/** How the output in the repository differs from a fresh build. */
export function compare(root: string, built: Built): Drift {
  const drift: Drift = { missing: [], stale: [], leftover: [] };
  for (const [path, bytes] of built) {
    const file = join(root, path);
    if (!existsSync(file)) drift.missing.push(path);
    else if (!readFileSync(file).equals(bytes)) drift.stale.push(path);
  }
  for (const name of findSources(root)) {
    for (const file of filesUnder(join(root, outputOf(name)))) {
      const path = `${outputOf(name)}/${file}`;
      if (!(built.has(path) || HERDR_WRITES.has(file))) drift.leftover.push(path);
    }
  }
  return drift;
}

/** Bring the output in the repository up to date, touching only what differs. */
export function apply(root: string, built: Built, drift: Drift): void {
  for (const path of [...drift.missing, ...drift.stale]) {
    const bytes = built.get(path);
    if (!bytes) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), bytes);
  }
  for (const path of drift.leftover) rmSync(join(root, path));
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '..');
  const check = process.argv.includes('--check');
  const built = await build(root);
  const drift = compare(root, built);
  if (!check) apply(root, built, drift);
  for (const [what, paths] of Object.entries(drift)) {
    for (const path of paths)
      console.log(`${check ? what : what === 'leftover' ? 'removed' : 'wrote'}  ${path}`);
  }
  const count = drift.missing.length + drift.stale.length + drift.leftover.length;
  if (count === 0) console.log(`builds are current (${findSources(root).length} mods)`);
  else if (check) {
    console.error(
      'The committed builds do not match src/. Run `bun run build` and commit the result.',
    );
    process.exit(1);
  }
}
