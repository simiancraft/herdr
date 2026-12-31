/** The dry run of the skill's `board.ts`: says what a setup would do and writes nothing. */

import { checking, exec } from 'herdr';
import {
  classifyProvisionFailure,
  extractFailureDetail,
  type ParsedBoardScriptOutput,
  PROVISION_BOARD_TIMEOUT_MS,
  type ProvisionStopKind,
  parseBoardScriptOutput,
} from '../../model/provisioning.ts';
import { BURNDOWN_CONFIG_FILE } from '../discover-boards.ts';
import type { ExecFn } from '../github.ts';
import { runBun } from './run-skill-script.ts';

export type BoardDryRunResult =
  | { readonly ok: true; readonly dryRun: ParsedBoardScriptOutput }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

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
