#!/usr/bin/env bun
/**
 * Sync into every Herdr window this computer publishes to, here or on other machines.
 *
 *   bun run sync [<piece> ...] [--check] [--dry-run] [--prune]    # every home
 *   bun run sync <piece> --to laptop [--prune]                    # only that one; can be repeated
 *
 * By default nothing is deleted in any home; `--prune` removes stale files inside each piece's
 * own mod folder (`mods/<piece>`) that the built piece no longer has, and `--prune --dry-run`
 * lists what would be removed without touching the home.
 *
 * A window loads mods from the home on the machine it runs on, whatever terminals it shows. The
 * homes are listed in `homes.local.json`, which git ignores; without it there is one, this
 * computer's. Each entry is a name and where that home is:
 *
 *   {
 *     "here": {},
 *     "laptop": { "on": "laptop" },
 *     "desk": { "on": "desk-wsl", "home": "/mnt/c/Users/me/.config/herdr-app", "app": "/mnt/c/.../herdr-app.exe" }
 *   }
 *
 *   on     the machine, as `hc machine ls` names it; it needs `bun` and `tar`
 *   home   the Herdr home there, when it is not `~/.config/herdr-app`
 *   app    the `herdr-app` to run checks with, when it is not on the PATH
 *
 * For another machine, the built pieces and `sync.ts` go into a temporary folder there and
 * `sync.ts` runs there, so the same refusals and the same ledger hold everywhere.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Home = { name: string; on?: string; home?: string; app?: string };

const FIELDS = ['on', 'home', 'app'] as const;

/** Read the list of homes, refusing anything misspelled: a typo here would sync the wrong place. */
export function parseHomes(text: string): Home[] {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('homes.local.json: expected an object of homes by name');
  }
  return Object.entries(parsed).map(([name, entry]: [string, unknown]) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`homes.local.json: '${name}' must be an object`);
    }
    const home: Home = { name };
    for (const [key, value] of Object.entries(entry)) {
      const field = FIELDS.find((known) => known === key);
      if (!field) throw new Error(`homes.local.json: '${name}' has an unknown field '${key}'`);
      if (typeof value !== 'string' || value === '') {
        throw new Error(`homes.local.json: '${name}.${key}' must be a non-empty string`);
      }
      home[field] = value;
    }
    return home;
  });
}

/** Split off `--to <name>`; everything else is for `sync.ts`. */
export function parseArgs(args: string[]): { to: string[]; rest: string[] } {
  const to: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg !== '--to') {
      rest.push(arg);
      continue;
    }
    const name = args[++i];
    if (!name || name.startsWith('--')) throw new Error('--to needs the name of a home');
    to.push(name);
  }
  return { to, rest };
}

export function chooseHomes(homes: Home[], to: string[]): Home[] {
  const unknown = to.filter((name) => !homes.some((home) => home.name === name));
  if (unknown.length > 0) {
    const known = homes.map((home) => home.name).join(', ');
    throw new Error(`no home named ${unknown.join(', ')}; homes.local.json has: ${known}`);
  }
  return to.length > 0 ? homes.filter((home) => to.includes(home.name)) : homes;
}

/** Runs there with the archive on stdin. Its values come as arguments, so none is read as shell. */
const REMOTE = `set -e
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
tar -xzf - -C "$dir"
[ -z "$1" ] || export HERDR_APP_HOME="$1"
[ -z "$2" ] || export HERDR_APP="$2"
shift 2
bun "$dir/scripts/sync.ts" "$@"`;

/** The command that syncs one home, run from the repository's root. */
export function commandFor(home: Home, rest: string[]): string[] {
  if (!home.on) return [process.execPath, 'scripts/sync.ts', ...rest];
  const script = ['sh', '-c', REMOTE, 'sync', home.home ?? '', home.app ?? '', ...rest];
  return ['hc', 'exec', '--stdin', '--timeout', '120', '--on', home.on, '--', ...script];
}

function archive(root: string): Uint8Array {
  const paths = ['mods', 'layouts', 'scripts/sync.ts'].filter((path) =>
    existsSync(join(root, path)),
  );
  const skip = ['jsconfig.json', '*.d.ts', 'preview.png'].map((name) => `--exclude=${name}`);
  const tar = Bun.spawnSync(['tar', '-czf', '-', ...skip, ...paths], { cwd: root });
  if (tar.exitCode !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`);
  return tar.stdout;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '..');
  const { to, rest } = parseArgs(process.argv.slice(2));
  const file = join(root, 'homes.local.json');
  const all = existsSync(file) ? parseHomes(readFileSync(file, 'utf8')) : [{ name: 'here' }];

  let failed = false;
  for (const home of chooseHomes(all, to)) {
    console.log(`== ${home.name}`);
    const run = Bun.spawnSync(commandFor(home, rest), {
      cwd: root,
      stdin: home.on ? archive(root) : 'ignore',
      stdout: 'inherit',
      stderr: 'inherit',
      env: {
        ...process.env,
        ...(!home.on && home.home ? { HERDR_APP_HOME: home.home } : {}),
        ...(!home.on && home.app ? { HERDR_APP: home.app } : {}),
      },
    });
    if (run.exitCode !== 0) {
      console.log(`failed   ${home.name}`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}
