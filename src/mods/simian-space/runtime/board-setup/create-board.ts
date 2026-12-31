/**
 * Creates the board with the confirmed run of `board.ts`, and says what is known of a board
 * whose creation did not finish.
 */

import { runBoardCreate } from '../../io/board-setup/create-board.ts';
import type { ExecFn } from '../../io/github.ts';
import {
  describeProvisionStop,
  formatLockWait,
  isProvisionLockActive,
  isProvisionLockBroken,
  type ParsedBoardScriptOutput,
  PROVISION_LOCK_TTL_MS,
  type ProvisionStopNotice,
  type RepositoryEntry,
} from '../../model/provisioning.ts';

export async function createBoard(params: {
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly folder: string;
  readonly skillDir: string;
  readonly repository: string;
  readonly hasConfigOnDefaultBranch: boolean;
  readonly run: ExecFn | undefined;
}): Promise<
  | { readonly ok: true; readonly output: ParsedBoardScriptOutput }
  | { readonly ok: false; readonly stop: ProvisionStopNotice }
> {
  const { repository, machineLabel } = params;
  const created = await runBoardCreate({
    machine: params.machine,
    folder: params.folder,
    skillDir: params.skillDir,
    repository,
    hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
    run: params.run,
  });
  if (created.ok) return created;
  // After a real `board.ts` run, ANY failure leaves board existence unknown and the
  // remote script may still be running (e.g. connection dropped). The caller keeps BOTH phase
  // `creating` AND `lockedAtMs` intact so Check boards waits for expiry when absent.
  const stop =
    created.stopKind === 'timeout'
      ? describeProvisionStop('timeout', { repository, machineLabel, detail: created.detail })
      : describeProvisionStop('create-uncertain', {
          repository,
          machineLabel,
          detail: created.detail,
        });
  return { ok: false, stop };
}

/** Why a repository still in phase `creating` cannot be set up again before Check boards. */
export function describeUnfinishedCreate(
  entry: RepositoryEntry,
  nowMs: number,
): ProvisionStopNotice {
  if (isProvisionLockActive(entry, nowMs)) {
    const waitMs = PROVISION_LOCK_TTL_MS - (nowMs - (entry.lockedAtMs ?? nowMs));
    return describeProvisionStop('lock-active', { waitText: formatLockWait(waitMs) });
  }
  if (isProvisionLockBroken(entry, nowMs)) return describeProvisionStop('timeout');
  return describeProvisionStop('create-uncertain');
}
