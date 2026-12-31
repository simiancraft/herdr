/**
 * Pure repository provisioning state model, `board.ts` output parser, checkout
 * selection, lock expiry, and stop-state wording for Settings -> Factories.
 * Imports ONLY from `model/` (zero `io/`, `herdr`, or `gpui-kit` dependencies).
 */

import { parseBoardUrl } from './board-url.ts';

export type RepositoryPhase = 'added' | 'creating' | 'lanes-missing';

export interface RepositoryEntry {
  readonly id: string;
  /** Canonical `owner/repo` slug. */
  readonly repository: string;
  readonly machine: string | null;
  readonly folder: string | null;
  readonly phase: RepositoryPhase;
  /** Epoch ms when provisioning began (CAS lock across tabs/windows), or null when idle. */
  readonly lockedAtMs: number | null;
  /** Board URL recorded after `board.ts` succeeded and before `lanes.ts` ran, if any. */
  readonly boardUrl?: string | null | undefined;
  readonly boardTitle?: string | null | undefined;
  /** Exact board title and owner from `--dry-run`, stored before running `board.ts` to prevent guessing. */
  readonly expectedBoardTitle?: string | null | undefined;
  readonly expectedBoardOwner?: string | null | undefined;
  readonly linkWarning?: string | null | undefined;
  /** True when discovery observed `burn-down-github-issues.config.ts` on the default branch. */
  readonly hasConfigOnDefaultBranch?: boolean | undefined;
}

export interface CheckoutCandidate {
  readonly folder: string;
  readonly isMainWorktree: boolean;
}

export interface ParsedBoardScriptOutput {
  readonly title: string;
  readonly owner: string;
  readonly repo: string;
  readonly scopes: readonly string[];
  readonly canWriteProject: boolean;
  readonly operator: string;
  readonly exists: { readonly number: number; readonly url: string } | null;
  readonly created: { readonly number: number; readonly url: string } | null;
  readonly notLinkedReason: string | null;
}

export type ParseBoardScriptResult =
  | { readonly ok: true; readonly data: ParsedBoardScriptOutput }
  | { readonly ok: false; readonly reason: string };

export type ProvisionStopKind =
  | 'no-config'
  | 'checkout-behind'
  | 'missing-scope'
  | 'gh-signed-out'
  | 'no-bun'
  | 'no-unix-shell'
  | 'no-skill'
  | 'multiple-skills'
  | 'no-checkout'
  | 'checkout-search-timeout'
  | 'multiple-checkouts'
  | 'invalid-remote-path'
  | 'machine-unavailable'
  | 'skill-format-mismatch'
  | 'lanes-missing'
  | 'board-has-cards'
  | 'board-not-listed-yet'
  | 'pointer-mismatch'
  | 'create-uncertain'
  | 'lock-active'
  | 'timeout'
  | 'unlinked-warning'
  | 'unknown';

export interface ProvisionStopNotice {
  readonly kind: ProvisionStopKind;
  readonly sentence: string;
  readonly nextStep: string;
  readonly command?: string | undefined;
}

export const PROVISION_BOARD_TIMEOUT_MS = 45_000;
export const PROVISION_LANES_TIMEOUT_MS = 45_000;
/** Scripts' time limits plus one minute; older locks count as broken. */
export const PROVISION_LOCK_TTL_MS =
  PROVISION_BOARD_TIMEOUT_MS + PROVISION_LANES_TIMEOUT_MS + 60_000;
export const GH_PROJECT_SCOPE_COMMAND = 'gh auth refresh -h github.com -s project';

const HEADER_LINE = /^board (\S+) {2}owner (\S+) {2}repo (\S+) {2}scopes (.+)$/m;
const EXISTS_LINE = /^\s*exists:\s+#(\d+)\s+(\S+)\s*$/m;
const CREATED_LINE = /^\s*created:\s+#(\d+)\s+(\S+)\s*$/m;
const NOT_LINKED_LINE = /^\s*not linked to \S+:\s*(.+?)\s*$/m;
const BURNDOWN_OPERATOR = /_burndown_([a-z0-9-]+)$/i;

/** True while an entry's CAS lock is still within the scripts' time limit plus one minute. */
export function isProvisionLockActive(
  entry: Pick<RepositoryEntry, 'lockedAtMs'>,
  nowMs: number,
): boolean {
  return entry.lockedAtMs !== null && nowMs - entry.lockedAtMs < PROVISION_LOCK_TTL_MS;
}

/** True when an entry's CAS lock is older than `PROVISION_LOCK_TTL_MS` and counts as broken. */
export function isProvisionLockBroken(
  entry: Pick<RepositoryEntry, 'lockedAtMs'>,
  nowMs: number,
): boolean {
  return entry.lockedAtMs !== null && nowMs - entry.lockedAtMs >= PROVISION_LOCK_TTL_MS;
}

/** Formats remaining lock wait duration cleanly (e.g. `2m 10s`, `45s`). */
export function formatLockWait(remainingMs: number): string {
  const secs = Math.max(1, Math.ceil(remainingMs / 1_000));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins === 0) return `${secs}s`;
  if (rem === 0) return `${mins}m`;
  return `${mins}m ${rem}s`;
}

/**
 * Strictly parses `board.ts` stdout, requiring the exact header line
 * `board <title>  owner <owner>  repo <repo>  scopes <...>` and verifying
 * that `repo` matches `expectedRepository` (case-insensitive).
 */
export function parseBoardScriptOutput(
  stdout: string,
  expectedRepository: string,
): ParseBoardScriptResult {
  const header = HEADER_LINE.exec(stdout);
  if (header === null) {
    return {
      ok: false,
      reason: 'This version of the skill answers differently (missing board summary line).',
    };
  }
  const title = header[1] ?? '';
  const owner = header[2] ?? '';
  const repo = header[3] ?? '';
  const rawScopes = (header[4] ?? '').trim();

  if (repo.toLowerCase() !== expectedRepository.trim().toLowerCase()) {
    return {
      ok: false,
      reason: `This version of the skill answered for ${repo} instead of ${expectedRepository}.`,
    };
  }

  const scopes =
    rawScopes === '(none reported)' || rawScopes.length === 0
      ? []
      : rawScopes
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
  const canWriteProject = scopes.includes('project');
  const operatorMatch = BURNDOWN_OPERATOR.exec(title);
  const operator = operatorMatch?.[1] ?? '';

  const existsMatch = EXISTS_LINE.exec(stdout);
  const existsUrl = existsMatch?.[2] ? (parseBoardUrl(existsMatch[2])?.url ?? null) : null;
  const exists =
    existsMatch !== null && existsUrl !== null
      ? { number: Number.parseInt(existsMatch[1] ?? '0', 10), url: existsUrl }
      : null;

  const createdMatch = CREATED_LINE.exec(stdout);
  const createdUrl = createdMatch?.[2] ? (parseBoardUrl(createdMatch[2])?.url ?? null) : null;
  const created =
    createdMatch !== null && createdUrl !== null
      ? { number: Number.parseInt(createdMatch[1] ?? '0', 10), url: createdUrl }
      : null;

  const notLinkedMatch = NOT_LINKED_LINE.exec(stdout);
  const notLinkedReason = notLinkedMatch?.[1]?.trim() || null;

  return {
    ok: true,
    data: {
      title,
      owner,
      repo,
      scopes,
      canWriteProject,
      operator,
      exists,
      created,
      notLinkedReason,
    },
  };
}

/**
 * Chooses the display name for a newly registered factory: the repository's short name
 * (for example `star-harbor` from `acme/star-harbor`), adding the operator
 * when another registered factory already uses that name (case-insensitive).
 */
export function chooseProvisionedFactoryName(params: {
  readonly repository: string;
  readonly boardTitle: string;
  readonly operator?: string | null | undefined;
  readonly existingNames: readonly string[];
}): string {
  const taken = new Set(params.existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const repoShort = params.repository.split('/').pop()?.trim() || params.boardTitle.trim();
  if (!taken.has(repoShort.toLowerCase())) {
    return repoShort;
  }
  const op =
    params.operator?.trim() || BURNDOWN_OPERATOR.exec(params.boardTitle.trim())?.[1]?.trim() || '';
  if (op) {
    const withOperator = `${repoShort} (${op})`;
    if (!taken.has(withOperator.toLowerCase())) {
      return withOperator;
    }
  }
  return params.boardTitle.trim() || repoShort;
}

/**
 * Prefers main working trees over linked worktrees when matching checkouts of the same
 * repository. Returns `chosen` when one candidate wins unambiguously, else `choices`.
 */
export function selectPreferredCheckout(candidates: readonly CheckoutCandidate[]): {
  readonly chosen: string | null;
  readonly choices: readonly CheckoutCandidate[];
} {
  if (candidates.length === 0) {
    return { chosen: null, choices: [] };
  }
  const mainTrees = candidates.filter((c) => c.isMainWorktree);
  const preferred = mainTrees.length > 0 ? mainTrees : candidates;
  if (preferred.length === 1) {
    return { chosen: preferred[0]?.folder ?? null, choices: preferred };
  }
  return { chosen: null, choices: preferred };
}

/**
 * Picks the human-readable failure line from script output, skipping a leading
 * echoed command (such as `gh project create ...`) when another line follows it.
 */
export function extractFailureDetail(stderr: string, stdout: string): string | undefined {
  const ECHOED_COMMAND = /^(?:[$+>]\s*)?(?:gh|git|bun)\s+\S+/;
  let fallback: string | undefined;
  for (const text of [stderr, stdout]) {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      if (fallback === undefined) fallback = trimmed.slice(0, 220);
      if (ECHOED_COMMAND.test(trimmed)) continue;
      return trimmed.slice(0, 220);
    }
  }
  return fallback;
}

/** Classifies a failed `board.ts` or `lanes.ts` execution into a specific stop kind. */
export function classifyProvisionFailure(params: {
  readonly stderr: string;
  readonly stdout: string;
  readonly errorMessage: string;
  readonly timedOut: boolean;
  readonly hasConfigOnDefaultBranch: boolean;
}): ProvisionStopKind {
  if (params.timedOut) return 'timeout';
  const combined = `${params.errorMessage}\n${params.stderr}\n${params.stdout}`.toLowerCase();

  if (
    combined.includes('timed out') ||
    combined.includes('timeout') ||
    combined.includes('etimedout')
  ) {
    return 'timeout';
  }
  if (
    combined.includes('unreachable') ||
    combined.includes('unavailable') ||
    combined.includes('machine not connected') ||
    combined.includes('connection refused') ||
    combined.includes('not connected')
  ) {
    return 'machine-unavailable';
  }
  if (
    combined.includes('burn-down-github-issues.config.ts') &&
    (combined.includes('not found') ||
      combined.includes('no such file') ||
      combined.includes('missing') ||
      combined.includes('enoent') ||
      combined.includes('cannot find'))
  ) {
    return params.hasConfigOnDefaultBranch ? 'checkout-behind' : 'no-config';
  }
  if (
    combined.includes("lacks the 'project' scope") ||
    combined.includes("needs 'project'") ||
    combined.includes('gh auth refresh -h github.com -s project')
  ) {
    return 'missing-scope';
  }
  if (
    combined.includes('not logged into any github') ||
    combined.includes('gh auth login') ||
    combined.includes('authentication required') ||
    combined.includes('bad credentials') ||
    combined.includes('http 401')
  ) {
    return 'gh-signed-out';
  }
  if (
    combined.includes('cannot start sh') ||
    combined.includes('sh: program not found') ||
    combined.includes('spawn sh enoent') ||
    (/\bsh\b/.test(combined) &&
      (combined.includes('program not found') ||
        combined.includes('cannot find the file specified')))
  ) {
    return 'no-unix-shell';
  }
  if (
    (combined.includes('bun') &&
      (combined.includes('not found') ||
        combined.includes('enoent') ||
        combined.includes('no such file'))) ||
    combined.includes('command not found: bun')
  ) {
    return 'no-bun';
  }
  return 'unknown';
}

/** Returns the user-facing sentence, next step, and optional command for a provisioning stop. */
export function describeProvisionStop(
  kind: ProvisionStopKind,
  details?: {
    readonly repository?: string | undefined;
    readonly machineLabel?: string | undefined;
    readonly cardCount?: number | undefined;
    readonly waitText?: string | undefined;
    readonly detail?: string | undefined;
  },
): ProvisionStopNotice {
  const repo = details?.repository ?? 'this repository';
  const machine = details?.machineLabel ?? 'this machine';
  switch (kind) {
    case 'no-config':
      return {
        kind,
        sentence: 'This repository does not have burn-down-github-issues.config.ts yet.',
        nextStep:
          'Run the burn-down skill adoption in this repository first so it writes the config file.',
      };
    case 'checkout-behind':
      return {
        kind,
        sentence: 'This checkout does not have the file yet, update it.',
        nextStep:
          'Update this checkout so burn-down-github-issues.config.ts from the default branch is present locally, then try again.',
      };
    case 'missing-scope':
      return {
        kind,
        sentence: `The GitHub token on ${machine} does not have the project scope needed to create a board.`,
        nextStep: `Run this command on ${machine}, then press Set up board again.`,
        command: GH_PROJECT_SCOPE_COMMAND,
      };
    case 'gh-signed-out':
      return {
        kind,
        sentence: `GitHub CLI (gh) is signed out on ${machine}.`,
        nextStep: `Run gh auth login on ${machine}, then try again.`,
      };
    case 'no-bun':
      return {
        kind,
        sentence: `Bun is not installed or not on PATH on ${machine}.`,
        nextStep: `Install Bun on ${machine} so the skill scripts can run, then try again.`,
      };
    case 'no-unix-shell':
      return {
        kind,
        sentence: 'Board setup needs a machine with a Unix shell.',
        nextStep: 'Choose another machine under Read on.',
      };
    case 'no-skill':
      return {
        kind,
        sentence: `Could not find the burn-down-github-issues skill folder on ${machine}.`,
        nextStep:
          'Choose or enter the skill folder containing board.ts and lanes.ts; it will be remembered for this machine.',
      };
    case 'multiple-skills':
      return {
        kind,
        sentence: `More than one burn-down-github-issues skill folder was found on ${machine}.`,
        nextStep: 'Choose which skill folder to use; it will be remembered for this machine.',
      };
    case 'no-checkout':
      return {
        kind,
        sentence: `No local checkout of ${repo} was found in Herdr spaces on ${machine}.`,
        nextStep: 'Choose or enter the checkout folder to run the skill scripts in.',
      };
    case 'checkout-search-timeout':
      return {
        kind,
        sentence: 'The search took too long.',
        nextStep: 'Choose the folder.',
      };
    case 'multiple-checkouts':
      return {
        kind,
        sentence: `More than one checkout of ${repo} was found on ${machine}.`,
        nextStep: 'Choose which checkout folder to use.',
      };
    case 'invalid-remote-path':
      return {
        kind,
        sentence: details?.detail ?? `Could not verify that folder on ${machine}.`,
        nextStep: `Check the path on ${machine} and try again.`,
      };
    case 'machine-unavailable':
      return {
        kind,
        sentence: `${machine} is unavailable or unreachable.`,
        nextStep: 'Reconnect the machine or switch Read on to a connected machine.',
      };
    case 'skill-format-mismatch':
      return {
        kind,
        sentence: details?.detail ?? 'This version of the skill answers differently than expected.',
        nextStep: 'Update the burn-down-github-issues skill or check its board.ts output.',
      };
    case 'lanes-missing':
      return {
        kind,
        sentence: 'The board was created, but writing its lanes did not finish.',
        nextStep:
          'Press Finish setup to write the lanes safely (only while the board has no cards).',
      };
    case 'board-has-cards': {
      const n = details?.cardCount ?? 1;
      const countText = n === 1 ? '1 card' : `${n} cards`;
      return {
        kind,
        sentence: `This board already has ${countText}, so lanes cannot be rewritten safely.`,
        nextStep: 'Press Add board to register it without changing its lanes.',
      };
    }
    case 'board-not-listed-yet':
      return {
        kind,
        sentence: 'GitHub does not list the new board yet.',
        nextStep: 'Press Finish setup in a minute.',
      };
    case 'pointer-mismatch':
      return {
        kind,
        sentence:
          details?.detail ??
          'The board address written by board.ts does not match the empty board that was checked, so lanes were not rewritten.',
        nextStep:
          'Verify runs/board.json and your config in this checkout, then press Finish setup again.',
      };
    case 'create-uncertain':
      return {
        kind,
        sentence: details?.detail
          ? `Board creation stopped (${details.detail}), so it is unknown whether the board was created.`
          : 'Board creation stopped before finishing, so it is unknown whether the board was created.',
        nextStep: 'Press Check boards to read GitHub before trying again.',
      };
    case 'lock-active':
      return {
        kind,
        sentence: 'No matching board was found yet, and the earlier setup lock is still active.',
        nextStep: `Wait ${details?.waitText ?? 'until the lock expires'} before checking again so a running script cannot be started twice.`,
      };
    case 'timeout':
      return {
        kind,
        sentence: 'It is unknown whether the board was created because the script timed out.',
        nextStep: 'Press Check boards to read GitHub before trying again.',
      };
    case 'unlinked-warning':
      return {
        kind,
        sentence: `Board created and registered as a factory, but GitHub could not link it to ${repo}.`,
        nextStep:
          details?.detail ??
          'You can link the board to the repository later from GitHub Projects settings.',
      };
    case 'unknown':
      return {
        kind,
        sentence: details?.detail || 'Board setup stopped before finishing.',
        nextStep: 'Check the output on the chosen machine and try again.',
      };
  }
}
