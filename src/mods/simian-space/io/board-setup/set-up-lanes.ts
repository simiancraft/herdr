/** Setting up the board's lanes: the run of the skill's `lanes.ts`, which writes to GitHub. */

import { checking, exec } from 'herdr';
import {
  classifyProvisionFailure,
  extractFailureDetail,
  PROVISION_LANES_TIMEOUT_MS,
  type ProvisionStopKind,
} from '../../model/provisioning.ts';
import type { ExecFn } from '../github.ts';
import { runBun } from './run-skill-script.ts';

export type LanesRunResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly stopKind: ProvisionStopKind;
      readonly detail?: string | undefined;
    };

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
