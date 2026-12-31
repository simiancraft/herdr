/**
 * Finding the repository's checkout on a machine: a read-only search of the Herdr space
 * folders, and the check of a checkout path the owner entered. Never clones or pulls.
 */

import { checking, exec } from 'herdr';
import { parseRepositoryAddress } from '../../model/board-url.ts';
import {
  type CheckoutCandidate,
  classifyProvisionFailure,
  type ProvisionStopKind,
  selectPreferredCheckout,
} from '../../model/provisioning.ts';
import type { ExecFn } from '../github.ts';

const CHECKOUT_SEARCH_TIMEOUT_MS = 8_000;
const CLEAN_GIT_SH =
  'unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX GIT_COMMON_DIR; exec git "$@"';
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
