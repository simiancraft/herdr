/** One run of the skill's `board.ts`, and what its output or its failure means. */

import { exec } from 'herdr';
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

export interface BoardScriptParams {
  readonly machine: string | null;
  readonly folder: string;
  readonly skillDir: string;
  readonly repository: string;
  readonly hasConfigOnDefaultBranch: boolean;
  readonly run?: ExecFn | undefined;
}

export interface BoardScriptStop {
  readonly ok: false;
  readonly stopKind: ProvisionStopKind;
  readonly detail?: string | undefined;
}

export type BoardScriptResult =
  { readonly ok: true; readonly output: ParsedBoardScriptOutput } | BoardScriptStop;

/** Runs `bun run <skillDir>/board.ts <flags>` in `folder` on `machine`, and reads its summary line. */
export async function runBoardScript(
  params: BoardScriptParams,
  flags: readonly string[],
): Promise<BoardScriptResult> {
  const scriptPath = `${params.skillDir.replace(/\/+$/, '')}/board.ts`;
  try {
    const res = await runBun(
      ['run', scriptPath, ...flags],
      {
        cwd: params.folder,
        on: params.machine,
        timeout: PROVISION_BOARD_TIMEOUT_MS,
      },
      params.run ?? exec,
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
