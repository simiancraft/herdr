/**
 * Host I/O for repository board provisioning: checkout discovery from Herdr space
 * folders, skill directory detection, `board.ts --dry-run`, independent board card-count
 * check before `lanes.ts`, and confirmed execution of the skill's own `board.ts` and
 * `lanes.ts` scripts. Never clones, installs, pulls, or mutates checkout files.
 */

import { checking, exec, pickFolder } from 'herdr';
import { parseBoardUrl, parseRepositoryAddress } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import {
  type CheckoutCandidate,
  classifyProvisionFailure,
  extractFailureDetail,
  type ParsedBoardScriptOutput,
  PROVISION_BOARD_TIMEOUT_MS,
  PROVISION_LANES_TIMEOUT_MS,
  type ProvisionStopKind,
  parseBoardScriptOutput,
  selectPreferredCheckout,
} from '../model/provisioning.ts';
import { BURNDOWN_CONFIG_FILE } from './discover-boards.ts';
import type { ExecFn } from './github.ts';

export type BoardDryRunResult =
  | { readonly ok: true; readonly dryRun: ParsedBoardScriptOutput }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

export type BoardCreateResult =
  | { readonly ok: true; readonly output: ParsedBoardScriptOutput }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

export type LanesRunResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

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

const CHECKOUT_SEARCH_TIMEOUT_MS = 8_000;
const SKILL_ANCESTOR_LEVELS = 3;
const CLEAN_GIT_SH =
  'unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR; exec git "$@"';
const CLEAN_BUN_SH =
  'PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; export PATH; unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR; command -v bun >/dev/null 2>&1 || { echo "command not found: bun" >&2; exit 127; }; exec bun "$@"';
const SCAN_MAIN_CHECKOUTS_SH = [
  'unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR',
  'for raw in "$@"; do',
  `  root=\${raw%/}`,
  '  [ -n "$root" ] || root=/',
  '  [ -d "$root" ] || continue',
  '  if [ ! -e "$root/.git" ]; then',
  '    top=$(git -C "$root" rev-parse --show-toplevel 2>/dev/null) || top=""',
  '    if [ -n "$top" ] && [ -d "$top/.git" ]; then',
  '      u=$(git -C "$top" remote get-url origin 2>/dev/null) || u=""',
  '      [ -n "$u" ] && printf "%s\\t%s\\n" "$top" "$u"',
  '    fi',
  '  fi',
  '  find "$root" -maxdepth 4 \\( -name node_modules -prune \\) -o \\( -type d -name .git -print -prune \\) 2>/dev/null | while IFS= read -r g; do',
  `    d=\${g%/.git}`,
  '    [ -n "$d" ] || d=/',
  '    u=$(git -C "$d" remote get-url origin 2>/dev/null) || continue',
  '    [ -n "$u" ] && printf "%s\\t%s\\n" "$d" "$u"',
  '  done',
  'done',
].join('\n');
const SCAN_WORKTREE_CHECKOUTS_SH = [
  'unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR',
  'for raw in "$@"; do',
  `  root=\${raw%/}`,
  '  [ -n "$root" ] || root=/',
  '  [ -d "$root" ] || continue',
  '  if [ ! -e "$root/.git" ]; then',
  '    top=$(git -C "$root" rev-parse --show-toplevel 2>/dev/null) || top=""',
  '    if [ -n "$top" ] && [ -f "$top/.git" ]; then',
  '      u=$(git -C "$top" remote get-url origin 2>/dev/null) || u=""',
  '      [ -n "$u" ] && printf "%s\\t%s\\n" "$top" "$u"',
  '    fi',
  '  fi',
  '  find "$root" -maxdepth 4 \\( -name node_modules -prune -o -type d -name .git -prune \\) -o \\( -type f -name .git -print \\) 2>/dev/null | while IFS= read -r g; do',
  `    d=\${g%/.git}`,
  '    [ -n "$d" ] || d=/',
  '    u=$(git -C "$d" remote get-url origin 2>/dev/null) || continue',
  '    [ -n "$u" ] && printf "%s\\t%s\\n" "$d" "$u"',
  '  done',
  'done',
].join('\n');

/**
 * Matches Herdr space folders (and checkouts up to three levels below them, within
 * an 8 s total budget) on `machine` against `repository` in at most two shell calls:
 * first main working trees (`-type d -name .git`), then linked worktrees (`-type f -name .git`)
 * only when no main checkout matched.
 */
export async function findMatchingCheckouts(
  repository: string,
  machine: string | null,
  spaceFolders: readonly string[],
  run: ExecFn = exec,
): Promise<{
  readonly chosen: string | null;
  readonly choices: readonly CheckoutCandidate[];
  readonly machineUnavailable: boolean;
  readonly noUnixShell: boolean;
  readonly timedOut: boolean;
}> {
  const empty = {
    chosen: null,
    choices: [] as readonly CheckoutCandidate[],
    machineUnavailable: false,
    noUnixShell: false,
    timedOut: false,
  };
  if (checking()) return empty;
  const target = parseRepositoryAddress(repository);
  if (!target) return empty;

  const uniqueRoots = [...new Set(spaceFolders.map((f) => f.trim()).filter(Boolean))];
  if (uniqueRoots.length === 0) return empty;

  const deadlineMs = Date.now() + CHECKOUT_SEARCH_TIMEOUT_MS;
  const targetLower = target.repository.toLowerCase();

  const mainScan = await runCheckoutScanScript({
    script: SCAN_MAIN_CHECKOUTS_SH,
    tag: 'scan-main',
    roots: uniqueRoots,
    machine,
    timeoutMs: deadlineMs - Date.now(),
    targetLower,
    isMainWorktree: true,
    run,
  });
  if (mainScan.noUnixShell) return { ...empty, noUnixShell: true };
  if (mainScan.machineUnavailable) return { ...empty, machineUnavailable: true };
  if (mainScan.timedOut) return { ...empty, timedOut: true };
  if (mainScan.matches.length > 0) {
    return {
      ...selectPreferredCheckout(mainScan.matches),
      machineUnavailable: false,
      noUnixShell: false,
      timedOut: false,
    };
  }

  const remaining = deadlineMs - Date.now();
  if (remaining <= 0) return { ...empty, timedOut: true };

  const worktreeScan = await runCheckoutScanScript({
    script: SCAN_WORKTREE_CHECKOUTS_SH,
    tag: 'scan-worktree',
    roots: uniqueRoots,
    machine,
    timeoutMs: remaining,
    targetLower,
    isMainWorktree: false,
    run,
  });
  if (worktreeScan.noUnixShell) return { ...empty, noUnixShell: true };
  if (worktreeScan.machineUnavailable) return { ...empty, machineUnavailable: true };
  if (worktreeScan.timedOut) return { ...empty, timedOut: true };

  return {
    ...selectPreferredCheckout(worktreeScan.matches),
    machineUnavailable: false,
    noUnixShell: false,
    timedOut: false,
  };
}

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

/** Verifies a user-entered checkout path on `machine` (read-only) matches `repository`. */
export async function verifyRemoteCheckoutPath(
  folder: string,
  repository: string,
  machine: string | null,
  run: ExecFn = exec,
): Promise<
  | { readonly ok: true; readonly folder: string }
  | { readonly ok: false; readonly stopKind: ProvisionStopKind; readonly detail: string }
> {
  const clean = folder.trim().replace(/\/+$/, '') || folder.trim();
  if (!clean) {
    return { ok: false, stopKind: 'invalid-remote-path', detail: 'Enter a checkout folder path.' };
  }
  const target = parseRepositoryAddress(repository);
  if (!target) {
    return { ok: false, stopKind: 'invalid-remote-path', detail: 'Invalid repository address.' };
  }
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }
  try {
    const dirCheck = await run('sh', ['-c', 'test -d "$1"', 'check-dir', clean], {
      on: machine,
      timeout: 8_000,
    });
    if (dirCheck.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: dirCheck.stderr,
        stdout: dirCheck.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: false,
      });
      if (stopKind === 'no-unix-shell') {
        return { ok: false, stopKind: 'no-unix-shell', detail: dirCheck.stderr };
      }
      return {
        ok: false,
        stopKind: 'invalid-remote-path',
        detail: `Folder ${clean} was not found on that machine.`,
      };
    }
    const originRes = await runCleanGit(
      ['-C', clean, 'remote', 'get-url', 'origin'],
      {
        on: machine,
        timeout: 8_000,
      },
      run,
    );
    if (originRes.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: originRes.stderr,
        stdout: originRes.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: false,
      });
      if (stopKind === 'no-unix-shell') {
        return { ok: false, stopKind: 'no-unix-shell', detail: originRes.stderr };
      }
      return {
        ok: false,
        stopKind: 'invalid-remote-path',
        detail: `${clean} is not a Git checkout with an origin remote.`,
      };
    }
    const remote = parseRepositoryAddress(originRes.stdout.trim());
    if (!remote || remote.repository.toLowerCase() !== target.repository.toLowerCase()) {
      return {
        ok: false,
        stopKind: 'invalid-remote-path',
        detail: `${clean} points to ${remote?.repository ?? 'another remote'}, not ${target.repository}.`,
      };
    }
    return { ok: true, folder: clean };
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

/**
 * Runs `bun run <skillDir>/board.ts --dry-run` in `folder` on `machine` (read-only),
 * strictly parses the summary line, and validates token scopes and repository match.
 */
export async function runBoardDryRun(params: {
  readonly machine: string | null;
  readonly folder: string;
  readonly skillDir: string;
  readonly repository: string;
  readonly hasConfigOnDefaultBranch: boolean;
  readonly run?: ExecFn | undefined;
}): Promise<BoardDryRunResult> {
  const run = params.run ?? exec;
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }

  const configState = await checkoutHasConfigFile(params.folder, params.machine, run);
  if (configState === 'no-unix-shell') {
    return { ok: false, stopKind: 'no-unix-shell' };
  }
  if (configState === 'unavailable') {
    return { ok: false, stopKind: 'machine-unavailable' };
  }
  if (configState === 'missing') {
    return {
      ok: false,
      stopKind: params.hasConfigOnDefaultBranch ? 'checkout-behind' : 'no-config',
    };
  }

  const scriptPath = `${params.skillDir.replace(/\/+$/, '')}/board.ts`;
  try {
    const res = await runBun(
      ['run', scriptPath, '--dry-run'],
      {
        cwd: params.folder,
        on: params.machine,
        timeout: PROVISION_BOARD_TIMEOUT_MS,
      },
      run,
    );
    if (res.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: res.stderr,
        stdout: res.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
      });
      return { ok: false, stopKind, detail: extractFailureDetail(res.stderr, res.stdout) };
    }
    const parsed = parseBoardScriptOutput(res.stdout, params.repository);
    if (!parsed.ok) {
      return { ok: false, stopKind: 'skill-format-mismatch', detail: parsed.reason };
    }
    if (!(parsed.data.exists || parsed.data.canWriteProject)) {
      return { ok: false, stopKind: 'missing-scope' };
    }
    return { ok: true, dryRun: parsed.data };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
    });
    return { ok: false, stopKind, detail: msg };
  }
}

/** One board as GitHub returned it, read by owner and number. */
export interface BoardReadBack {
  /** The board's address as GitHub returned it. */
  readonly url: string;
  readonly owner: string;
  /** The board's title, cleaned of control characters. */
  readonly name: string;
  readonly closed: boolean;
  /** `items.totalCount`: `lanes.ts` is only allowed when this is strictly `0`. */
  readonly itemCount: number;
  /** Linked repositories as `owner/name`, lowercased. */
  readonly linkedRepositories: readonly string[];
}

/** One open board whose title equals the searched title. */
export interface OwnerBoardMatch {
  readonly name: string;
  readonly url: string;
  readonly owner: string;
}

const BOARD_READ_TIMEOUT_MS = 20_000;
/** At 50 boards a page, more than 1000 boards with a similar title counts as incomplete. */
const BOARD_SEARCH_MAX_PAGES = 20;

/**
 * Reads one GitHub Projects v2 board on `machine` in ONE GraphQL query by owner and number:
 * title, address, closed state, `items.totalCount`, and linked repositories. Whether the owner
 * is an organization or a user comes from the address (`/orgs/` or `/users/`). Throws when
 * GitHub could not be read completely or `current()` turned false while waiting.
 */
export async function readBoard(
  boardUrl: string,
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
): Promise<BoardReadBack> {
  if (checking()) throw new Error('Unavailable during check mode.');
  const target = parseBoardUrl(boardUrl);
  if (!target) throw new Error('Invalid board address.');
  const ownerField = target.ownerType === 'org' ? 'organization' : 'user';
  const query = `query($owner:String!,$number:Int!){${ownerField}(login:$owner){projectV2(number:$number){title url closed items{totalCount} repositories(first:50){nodes{nameWithOwner}}}}}`;
  const res = await run(
    'gh',
    [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${target.owner}`,
      '-F',
      `number=${target.number}`,
    ],
    { on: machine, timeout: BOARD_READ_TIMEOUT_MS },
  );
  if (!current()) throw new Error('Could not read the board from GitHub.');
  if (res.code !== 0) {
    throw new Error(
      extractFailureDetail(res.stderr, res.stdout) || 'Could not read board card count.',
    );
  }
  const raw = parseJson(res.stdout);
  const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
  const ownerNode = data?.[ownerField];
  const project = isRecord(ownerNode) ? ownerNode.projectV2 : null;
  const items = isRecord(project) ? project.items : null;
  const totalCount = isRecord(items) ? items.totalCount : null;
  if (typeof totalCount !== 'number' || !Number.isInteger(totalCount) || totalCount < 0) {
    throw new Error('Could not read board card count.');
  }
  if (
    !isRecord(project) ||
    typeof project.title !== 'string' ||
    typeof project.closed !== 'boolean'
  )
    throw new Error('Could not read the board from GitHub.');
  const returned = typeof project.url === 'string' ? parseBoardUrl(project.url) : null;
  if (!returned || returned.number !== target.number)
    throw new Error('Could not read the board from GitHub.');
  const linked: string[] = [];
  const repos = project.repositories;
  if (isRecord(repos) && Array.isArray(repos.nodes)) {
    for (const repo of repos.nodes) {
      if (!isRecord(repo) || typeof repo.nameWithOwner !== 'string') continue;
      const slug = repo.nameWithOwner.trim().toLowerCase();
      if (slug) linked.push(slug);
    }
  }
  return {
    url: returned.url,
    owner: returned.owner,
    name: cleanBoardTitle(project.title, returned.number),
    closed: project.closed,
    itemCount: totalCount,
    linkedRepositories: linked,
  };
}

/**
 * Looks for open boards titled exactly `title` (case-insensitive) at `owner` with
 * `projectsV2(first:50, query:<title>)`, following every page. `repositoryOwner` covers an
 * organization and a user in the same query, so a user owner needs no second search.
 * Returns an empty list only after GitHub answered every page; a failed, malformed, or
 * incomplete read, or `current()` turning false, throws instead.
 */
export async function findOwnerBoardsByTitle(
  owner: string,
  title: string,
  machine: string | null,
  current: () => boolean,
  run: ExecFn = exec,
): Promise<readonly OwnerBoardMatch[]> {
  if (checking()) throw new Error('Unavailable during check mode.');
  const wanted = title.trim();
  const ownerLower = owner.trim().toLowerCase();
  if (!(wanted && ownerLower)) throw new Error('Cannot read the board list.');
  const wantedLower = wanted.toLowerCase();
  const query =
    'query($owner:String!,$title:String!,$cursor:String){repositoryOwner(login:$owner){login ... on ProjectV2Owner{projectsV2(first:50,after:$cursor,query:$title){pageInfo{hasNextPage endCursor} nodes{title url closed}}}}}';
  const matches: OwnerBoardMatch[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < BOARD_SEARCH_MAX_PAGES; page += 1) {
    const args = [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${owner.trim()}`,
      '-f',
      `title=${wanted}`,
    ];
    if (cursor) args.push('-f', `cursor=${cursor}`);
    const res = await run('gh', args, { on: machine, timeout: BOARD_READ_TIMEOUT_MS });
    if (!current()) throw new Error('Incomplete board list.');
    if (res.code !== 0)
      throw new Error('Check the GitHub login and project permissions on this machine.');
    const raw = parseJson(res.stdout);
    const data = isRecord(raw) && !raw.errors && isRecord(raw.data) ? raw.data : null;
    const ownerNode = data?.repositoryOwner;
    const projects = isRecord(ownerNode) ? ownerNode.projectsV2 : null;
    if (!(isRecord(projects) && Array.isArray(projects.nodes) && isRecord(projects.pageInfo)))
      throw new Error('Cannot read the board list.');
    for (const item of projects.nodes) {
      if (!isRecord(item) || item.closed !== false) continue;
      if (typeof item.title !== 'string' || typeof item.url !== 'string') continue;
      const target = parseBoardUrl(item.url);
      if (!target || target.owner.toLowerCase() !== ownerLower) continue;
      const name = cleanBoardTitle(item.title, target.number);
      if (name.toLowerCase() !== wantedLower) continue;
      matches.push({ name, url: target.url, owner: target.owner });
    }
    if (projects.pageInfo.hasNextPage !== true) return matches;
    const next = projects.pageInfo.endCursor;
    if (typeof next !== 'string' || !next || seen.has(next))
      throw new Error('Incomplete board list.');
    seen.add(next);
    cursor = next;
  }
  throw new Error('Incomplete board list.');
}

/** Runs `bun run <skillDir>/board.ts` (confirmed write) in `folder` on `machine`. */
export async function runBoardCreate(params: {
  readonly machine: string | null;
  readonly folder: string;
  readonly skillDir: string;
  readonly repository: string;
  readonly hasConfigOnDefaultBranch: boolean;
  readonly run?: ExecFn | undefined;
}): Promise<BoardCreateResult> {
  const run = params.run ?? exec;
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }
  const scriptPath = `${params.skillDir.replace(/\/+$/, '')}/board.ts`;
  try {
    const res = await runBun(
      ['run', scriptPath],
      {
        cwd: params.folder,
        on: params.machine,
        timeout: PROVISION_BOARD_TIMEOUT_MS,
      },
      run,
    );
    if (res.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: res.stderr,
        stdout: res.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
      });
      return { ok: false, stopKind, detail: extractFailureDetail(res.stderr, res.stdout) };
    }
    const parsed = parseBoardScriptOutput(res.stdout, params.repository);
    if (!parsed.ok) {
      return { ok: false, stopKind: 'skill-format-mismatch', detail: parsed.reason };
    }
    return { ok: true, output: parsed.data };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
    });
    return { ok: false, stopKind, detail: msg };
  }
}

/** Runs `bun run <skillDir>/lanes.ts` in `folder` on `machine` (only after `totalCount === 0`). */
export async function runLanesSetup(params: {
  readonly machine: string | null;
  readonly folder: string;
  readonly skillDir: string;
  readonly run?: ExecFn | undefined;
}): Promise<LanesRunResult> {
  const run = params.run ?? exec;
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }
  const scriptPath = `${params.skillDir.replace(/\/+$/, '')}/lanes.ts`;
  try {
    const res = await runBun(
      ['run', scriptPath],
      {
        cwd: params.folder,
        on: params.machine,
        timeout: PROVISION_LANES_TIMEOUT_MS,
      },
      run,
    );
    if (res.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: res.stderr,
        stdout: res.stdout,
        errorMessage: '',
        timedOut: false,
        hasConfigOnDefaultBranch: true,
      });
      return {
        ok: false,
        stopKind: stopKind === 'unknown' ? 'lanes-missing' : stopKind,
        detail: extractFailureDetail(res.stderr, res.stdout),
      };
    }
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: true,
    });
    return {
      ok: false,
      stopKind: stopKind === 'unknown' ? 'lanes-missing' : stopKind,
      detail: msg,
    };
  }
}

/** Opens the host system's folder picker on this machine. */
export function pickLocalFolder(prompt: string): Promise<string | null> {
  if (checking()) return Promise.resolve(null);
  return pickFolder({ prompt });
}

async function runCheckoutScanScript(params: {
  readonly script: string;
  readonly tag: 'scan-main' | 'scan-worktree';
  readonly roots: readonly string[];
  readonly machine: string | null;
  readonly timeoutMs: number;
  readonly targetLower: string;
  readonly isMainWorktree: boolean;
  readonly run: ExecFn;
}): Promise<{
  readonly matches: readonly CheckoutCandidate[];
  readonly machineUnavailable: boolean;
  readonly noUnixShell: boolean;
  readonly timedOut: boolean;
}> {
  if (params.timeoutMs <= 0) {
    return { matches: [], machineUnavailable: false, noUnixShell: false, timedOut: true };
  }
  try {
    const res = await params.run('sh', ['-c', params.script, params.tag, ...params.roots], {
      on: params.machine,
      timeout: params.timeoutMs,
    });
    if (res.code !== 0) {
      const stopKind = classifyProvisionFailure({
        stderr: res.stderr,
        stdout: res.stdout,
        errorMessage: '',
        timedOut: res.code === 124,
        hasConfigOnDefaultBranch: false,
      });
      return {
        matches: [],
        machineUnavailable: stopKind === 'machine-unavailable',
        noUnixShell: stopKind === 'no-unix-shell',
        timedOut: stopKind === 'timeout',
      };
    }
    const matches: CheckoutCandidate[] = [];
    const seenFolders = new Set<string>();
    for (const line of res.stdout.split(/\r?\n/)) {
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const rawFolder = line.slice(0, tab).trim();
      const rawOrigin = line.slice(tab + 1).trim();
      if (!(rawFolder && rawOrigin && /^(?:\/|[A-Za-z]:[\\/])/.test(rawFolder))) continue;
      const remote = parseRepositoryAddress(rawOrigin);
      if (!remote || remote.repository.toLowerCase() !== params.targetLower) continue;
      const normalized = rawFolder.replace(/\/+$/, '') || '/';
      if (seenFolders.has(normalized)) continue;
      seenFolders.add(normalized);
      matches.push({ folder: normalized, isMainWorktree: params.isMainWorktree });
    }
    return { matches, machineUnavailable: false, noUnixShell: false, timedOut: false };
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
      matches: [],
      machineUnavailable: stopKind === 'machine-unavailable',
      noUnixShell: stopKind === 'no-unix-shell',
      timedOut: stopKind === 'timeout',
    };
  }
}

function runCleanGit(gitArgs: readonly string[], options: Parameters<ExecFn>[2], run: ExecFn) {
  return run('sh', ['-c', CLEAN_GIT_SH, 'git', ...gitArgs], options);
}

function runBun(bunArgs: readonly string[], options: Parameters<ExecFn>[2], run: ExecFn) {
  return run('sh', ['-c', CLEAN_BUN_SH, 'bun', ...bunArgs], options);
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

async function checkoutHasConfigFile(
  folder: string,
  machine: string | null,
  run: ExecFn = exec,
): Promise<'present' | 'missing' | 'unavailable' | 'no-unix-shell'> {
  if (checking()) return 'missing';
  try {
    const res = await run(
      'sh',
      ['-c', 'test -f "$1"', 'check', `${folder}/${BURNDOWN_CONFIG_FILE}`],
      {
        on: machine,
        timeout: 8_000,
      },
    );
    if (res.code === 0) return 'present';
    const stopKind = classifyProvisionFailure({
      stderr: res.stderr,
      stdout: res.stdout,
      errorMessage: '',
      timedOut: false,
      hasConfigOnDefaultBranch: false,
    });
    return stopKind === 'no-unix-shell' ? 'no-unix-shell' : 'missing';
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const stopKind = classifyProvisionFailure({
      stderr: '',
      stdout: '',
      errorMessage: msg,
      timedOut: false,
      hasConfigOnDefaultBranch: false,
    });
    if (stopKind === 'no-unix-shell') return 'no-unix-shell';
    return stopKind === 'machine-unavailable' ? 'unavailable' : 'missing';
  }
}

function cleanBoardTitle(title: string, number: number): string {
  return (
    title
      .replace(/[\p{Cc}]/gu, ' ')
      .trim()
      .slice(0, 128) || `Project ${number}`
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
