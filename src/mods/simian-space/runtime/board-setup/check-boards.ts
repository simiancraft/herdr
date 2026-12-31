/** Checks GitHub for a board whose creation did not finish, before any retry is allowed. */

import type { ExecFn } from '../../io/github.ts';
import type { RepositoryRegisterChange } from '../../io/repository-register.ts';
import {
  describeProvisionStop,
  formatLockWait,
  isProvisionLockActive,
  PROVISION_LOCK_TTL_MS,
  type ProvisionStopNotice,
  type RepositoryEntry,
} from '../../model/provisioning.ts';
import { findExactExpectedBoard } from './read-board.ts';

/**
 * Says what the check means for `entry`: the change its register entry needs, if any, and the
 * stop its card shows from then on, if any. A failed or incomplete read throws.
 */
export async function checkForCreatedBoard(params: {
  readonly entry: RepositoryEntry;
  readonly current: () => boolean;
  readonly now: () => number;
  readonly run: ExecFn | undefined;
}): Promise<{
  readonly status: 'found' | 'absent' | 'waiting';
  readonly change: RepositoryRegisterChange | null;
  readonly stop: ProvisionStopNotice | null;
}> {
  const { entry, now } = params;
  const found = await findExactExpectedBoard(
    entry.machine,
    entry.expectedBoardTitle ?? entry.boardTitle ?? null,
    entry.expectedBoardOwner ?? null,
    params.current,
    params.run,
  );
  if (found) {
    return {
      status: 'found',
      change: {
        kind: 'release-lock',
        id: entry.id,
        phase: 'lanes-missing',
        boardUrl: found.url,
        boardTitle: found.name,
      },
      stop: describeProvisionStop('lanes-missing'),
    };
  }

  const nowMs = now();
  if (isProvisionLockActive(entry, nowMs)) {
    const waitMs = Math.max(1_000, PROVISION_LOCK_TTL_MS - (nowMs - (entry.lockedAtMs ?? nowMs)));
    return {
      status: 'waiting',
      change: null,
      stop: describeProvisionStop('lock-active', { waitText: formatLockWait(waitMs) }),
    };
  }

  return {
    status: 'absent',
    change: {
      kind: 'release-lock',
      id: entry.id,
      phase: 'added',
      expectedBoardTitle: null,
      expectedBoardOwner: null,
    },
    stop: null,
  };
}
