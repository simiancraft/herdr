/**
 * Finding the `burn-down-github-issues` skill folder on a machine: a read-only search of the
 * usual places, and the check of a skill path the owner entered. Never installs the skill.
 */

import { checking, exec } from 'herdr';
import { classifyProvisionFailure, type ProvisionStopKind } from '../../model/provisioning.ts';
import type { ExecFn } from '../github.ts';

const STANDARD_SKILL_RELATIVE_PATHS: readonly string[] = [
  '.claude/skills/burn-down-github-issues',
  '.agents/skills/burn-down-github-issues',
  '.codex/skills/burn-down-github-issues',
  '.gemini/skills/burn-down-github-issues',
];

const LOCAL_SKILL_SUFFIXES: readonly string[] = [
  'skills/burn-down-github-issues',
  'simiancraft-skills/skills/burn-down-github-issues',
];

const SKILL_ANCESTOR_LEVELS = 3;

/**
 * Resolves the `burn-down-github-issues` skill folder on `machine`: checks the remembered
 * path first, then standard home skill folders plus `skills/burn-down-github-issues` and
 * `simiancraft-skills/skills/burn-down-github-issues` in the checkout/space folders and up
 * to three levels above them. When more than one unique hit exists, returns `path: null`
 * with `choices` so the user can pick.
 */
export async function findSkillDir(
  machine: string | null,
  rememberedPath: string | null,
  run: ExecFn = exec,
  options?: {
    readonly spaceFolders?: readonly string[] | undefined;
    readonly checkoutFolder?: string | null | undefined;
  },
): Promise<{
  readonly path: string | null;
  readonly choices: readonly string[];
  readonly machineUnavailable: boolean;
  readonly noUnixShell: boolean;
}> {
  if (checking()) return { path: null, choices: [], machineUnavailable: false, noUnixShell: false };

  const probeAllScript = [
    'for d in "$@"; do',
    '  case "$d" in',
    '    /*) ;;',
    '    *) d="$HOME/$d" ;;',
    '  esac',
    '  if [ -f "$d/board.ts" ] && [ -f "$d/lanes.ts" ]; then',
    '    real=$(cd "$d" 2>/dev/null && pwd -P) || real="$d"',
    '    printf "%s\\n" "$real"',
    '  fi',
    'done',
  ].join('\n');

  if (rememberedPath && rememberedPath.trim().length > 0) {
    try {
      const rememberedRes = await run(
        'sh',
        ['-c', probeAllScript, 'probe', rememberedPath.trim()],
        {
          on: machine,
          timeout: 8_000,
        },
      );
      if (rememberedRes.code === 0) {
        const hit = uniqueNonEmptyLines(rememberedRes.stdout)[0] ?? null;
        if (hit !== null) {
          return { path: hit, choices: [hit], machineUnavailable: false, noUnixShell: false };
        }
      } else {
        const stopKind = classifyProvisionFailure({
          stderr: rememberedRes.stderr,
          stdout: rememberedRes.stdout,
          errorMessage: '',
          timedOut: false,
          hasConfigOnDefaultBranch: false,
        });
        if (stopKind === 'no-unix-shell') {
          return { path: null, choices: [], machineUnavailable: false, noUnixShell: true };
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const stopKind = classifyProvisionFailure({
        stderr: '',
        stdout: '',
        errorMessage: msg,
        timedOut: false,
        hasConfigOnDefaultBranch: false,
      });
      if (stopKind === 'no-unix-shell') {
        return { path: null, choices: [], machineUnavailable: false, noUnixShell: true };
      }
      if (stopKind === 'machine-unavailable') {
        return { path: null, choices: [], machineUnavailable: true, noUnixShell: false };
      }
    }
  }

  const candidateSet = new Set<string>(STANDARD_SKILL_RELATIVE_PATHS);
  const seeds: string[] = [];
  if (options?.checkoutFolder) seeds.push(options.checkoutFolder);
  for (const folder of options?.spaceFolders ?? []) seeds.push(folder);
  for (const seed of seeds) {
    for (const ancestor of ancestorFolders(seed, SKILL_ANCESTOR_LEVELS)) {
      for (const suffix of LOCAL_SKILL_SUFFIXES) {
        candidateSet.add(`${ancestor === '/' ? '' : ancestor}/${suffix}`);
      }
    }
  }

  try {
    const res = await run('sh', ['-c', probeAllScript, 'probe', ...candidateSet], {
      on: machine,
      timeout: 8_000,
    });
    if (res.code === 0) {
      const hits = uniqueNonEmptyLines(res.stdout);
      if (hits.length === 1) {
        return {
          path: hits[0] ?? null,
          choices: hits,
          machineUnavailable: false,
          noUnixShell: false,
        };
      }
      return { path: null, choices: hits, machineUnavailable: false, noUnixShell: false };
    }
    const stopKind = classifyProvisionFailure({
      stderr: res.stderr,
      stdout: res.stdout,
      errorMessage: '',
      timedOut: false,
      hasConfigOnDefaultBranch: false,
    });
    return {
      path: null,
      choices: [],
      machineUnavailable: false,
      noUnixShell: stopKind === 'no-unix-shell',
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: false,
    });
    return {
      path: null,
      choices: [],
      machineUnavailable: stopKind === 'machine-unavailable',
      noUnixShell: stopKind === 'no-unix-shell',
    };
  }
}

/** Verifies a user-entered skill directory on `machine` contains `board.ts` and `lanes.ts`. */
export async function verifySkillDirPath(
  folder: string,
  machine: string | null,
  run: ExecFn = exec,
): Promise<
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly stopKind: ProvisionStopKind; readonly detail: string }
> {
  const clean = folder.trim().replace(/\/+$/, '') || folder.trim();
  if (!clean) {
    return { ok: false, stopKind: 'invalid-remote-path', detail: 'Enter a skill folder path.' };
  }
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }
  try {
    const res = await run(
      'sh',
      ['-c', 'test -f "$1/board.ts" && test -f "$1/lanes.ts"', 'check-skill', clean],
      { on: machine, timeout: 8_000 },
    );
    if (res.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: res.stderr,
        stdout: res.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: false,
      });
      if (stopKind === 'no-unix-shell') {
        return { ok: false, stopKind: 'no-unix-shell', detail: res.stderr };
      }
      return {
        ok: false,
        stopKind: 'invalid-remote-path',
        detail: `${clean} does not contain board.ts and lanes.ts.`,
      };
    }
    return { ok: true, path: clean };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: false,
    });
    return {
      ok: false,
      stopKind:
        stopKind === 'no-unix-shell' || stopKind === 'machine-unavailable'
          ? stopKind
          : 'invalid-remote-path',
      detail: msg,
    };
  }
}

function uniqueNonEmptyLines(stdout: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const trimmed = raw.trim().replace(/\/+$/, '') || raw.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function ancestorFolders(rawPath: string, maxLevelsUp: number): string[] {
  const trimmed = rawPath.trim().replace(/\/+$/, '');
  if (!trimmed) return [];
  const out: string[] = [trimmed];
  let current = trimmed;
  for (let i = 0; i < maxLevelsUp; i += 1) {
    const idx = current.lastIndexOf('/');
    if (idx < 0) break;
    const parent = idx === 0 ? '/' : current.slice(0, idx);
    if (parent === current) break;
    out.push(parent);
    current = parent;
    if (current === '/') break;
  }
  return out;
}
