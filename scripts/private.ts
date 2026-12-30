#!/usr/bin/env bun
/**
 * Refuse to commit anything about the setup of whoever is committing. The repository is public.
 *
 *   bun scripts/private.ts               # everything tracked, staged, or untracked and not gitignored
 *   bun scripts/private.ts --file <path> # a text outside git: a commit message, a pull request
 *
 * Two kinds of thing are looked for, in any letter case:
 *
 * - What gives a setup away anywhere: a person's home folder, a private network address. CI looks
 *   for these too.
 * - What only this computer knows: its name and home folder, the machines `hc` reaches, the
 *   machines and paths in `homes.local.json`, and each line of `private.local.txt` (clients,
 *   projects, anything else). CI cannot know these, and a list of them in the repository would be
 *   the leak, so the git hooks look for them.
 *
 * It reads text only. Look at a screenshot before committing it.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { parseHomes } from './homes.ts';

/** Names the examples here use, so they say nothing about anyone. */
const EXAMPLES = new Set([
  'here',
  'laptop',
  'desk',
  'desk-wsl',
  'vps',
  'studio-desktop',
  'localhost',
]);

const PATTERNS: { what: string; pattern: RegExp }[] = [
  {
    what: "a person's home folder",
    pattern: /(?:\/home\/|\/Users\/|\\Users\\+)(?!(?:me|you|user|demo)\b)[a-z0-9][\w.-]*/gi,
  },
  {
    what: 'a private network address',
    pattern: /\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g,
  },
];

export type Finding = { line: number; what: string; text: string };

export interface ScanTarget {
  path: string;
  text: string;
  /** True for repository paths that will be committed; false for external `--file` paths like `MERGE_MSG`. */
  scanPath: boolean;
}

/** Drop what is too short or too common to search for, and what the examples use. */
export function cleanTerms(terms: (string | null | undefined)[]): string[] {
  const kept = terms
    .map((term) => (term ?? '').trim().toLowerCase())
    .filter((term) => term.length >= 4 && !term.startsWith('#') && !EXAMPLES.has(term));
  return [...new Set(kept)].sort();
}

export function scan(text: string, terms: string[]): Finding[] {
  return text.split('\n').flatMap((content, index) => {
    const line = index + 1;
    const lower = content.toLowerCase();
    return [
      ...PATTERNS.flatMap(({ what, pattern }) =>
        [...content.matchAll(pattern)].map((match) => ({ line, what, text: match[0] })),
      ),
      ...terms
        .filter((term) => lower.includes(term))
        .map((term) => ({ line, what: 'a name from this setup', text: term })),
    ];
  });
}

export function scanTarget(target: ScanTarget, terms: string[]): Finding[] {
  return [...(target.scanPath ? scan(target.path, terms) : []), ...scan(target.text, terms)];
}

function run(command: string[], cwd?: string): string | null {
  try {
    const result = Bun.spawnSync(command, { ...(cwd ? { cwd } : {}), stderr: 'ignore' });
    return result.exitCode === 0 ? result.stdout.toString() : null;
  } catch {
    return null; // Not installed.
  }
}

/** The names `hc` gives this computer and the machines it reaches; none where there is no `hc`. */
function machineNames(): string[] {
  const status = run(['hc', 'server', 'status']);
  const list = run(['hc', 'machine', 'ls']);
  const names: unknown[] = [];
  if (status) names.push(JSON.parse(status).core?.name);
  if (list) for (const m of JSON.parse(list).machines ?? []) names.push(m.name, m.host);
  return names.filter((name) => typeof name === 'string');
}

function localTerms(root: string): string[] {
  const homes = join(root, 'homes.local.json');
  const list = join(root, 'private.local.txt');
  return cleanTerms([
    hostname(),
    homedir(),
    ...machineNames(),
    ...(existsSync(homes)
      ? parseHomes(readFileSync(homes, 'utf8')).flatMap((h) => [h.name, h.on, h.home, h.app])
      : []),
    ...(existsSync(list) ? readFileSync(list, 'utf8').split('\n') : []),
  ]);
}

/** Every text file as the next commit would hold it, which can differ from the one on disk. */
function indexed(root: string): { path: string; text: string }[] {
  const names = run(['git', 'ls-files', '-z'], root);
  if (names === null) throw new Error('git ls-files failed');
  return [...new Set(names.split('\0').filter(Boolean))].flatMap((path) => {
    const text = run(['git', 'show', `:${path}`], root);
    if (text === null) throw new Error(`git show :${path} failed`);
    return text.includes('\0') ? [{ path, text: '' }] : [{ path, text }];
  });
}

/** Untracked, non-ignored files on disk so private info is caught even before `git add`. */
function untracked(root: string): { path: string; text: string }[] {
  const names = run(['git', 'ls-files', '-z', '--others', '--exclude-standard'], root);
  if (names === null) throw new Error('git ls-files --others failed');
  return [...new Set(names.split('\0').filter(Boolean))].flatMap((path) => {
    try {
      const full = join(root, path);
      if (!statSync(full).isFile()) return [];
      const buf = readFileSync(full);
      return buf.includes(0) ? [{ path, text: '' }] : [{ path, text: buf.toString('utf8') }];
    } catch {
      return [];
    }
  });
}

/** Every tracked/staged file (from git index) plus untracked, non-ignored files (from disk). */
export function collectFiles(root: string): { path: string; text: string }[] {
  const tracked = indexed(root);
  const seen = new Set(tracked.map((file) => file.path));
  return [...tracked, ...untracked(root).filter((file) => !seen.has(file.path))];
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '..');
  const at = process.argv.indexOf('--file');
  const file = at === -1 ? null : process.argv[at + 1];
  if (at !== -1 && !file) throw new Error('--file needs a path');
  const terms = process.env.CI ? [] : localTerms(root);
  const targets: ScanTarget[] = file
    ? [{ path: file, text: readFileSync(file, 'utf8'), scanPath: false }]
    : collectFiles(root).map((entry) => ({ ...entry, scanPath: true }));

  let count = 0;
  for (const target of targets) {
    for (const finding of scanTarget(target, terms)) {
      console.error(`${target.path}:${finding.line}  ${finding.what}: ${finding.text}`);
      count++;
    }
  }
  if (count > 0) {
    console.error(
      'This repository is public. Use a neutral example instead (laptop, desk, /home/me).',
    );
    process.exit(1);
  }
  console.log(`nothing private (${targets.length} texts, ${terms.length} local names)`);
}
