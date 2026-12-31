/** Creating the board: the real run of the skill's `board.ts`, which writes to GitHub. */

import { checking, exec } from 'herdr';
import {
  classifyProvisionFailure,
  extractFailureDetail,
  type ParsedBoardScriptOutput,
  PROVISION_BOARD_TIMEOUT_MS,
  type ProvisionStopKind,
  parseBoardScriptOutput,
} from '../../model/provisioning.ts';
import type { ExecFn } from '../github.ts';
import { runBun } from './run-skill-script.ts';

export type BoardCreateResult =
  | { readonly ok: true; readonly output: ParsedBoardScriptOutput }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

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
