/**
 * Writes the lanes of a created board, and only of an empty one: finds the board, counts its
 * cards, waits until GitHub lists it, points `runs/board.json` at it, then runs `lanes.ts`.
 */

import { runBoardCreate } from '../../io/board-setup/create-board.ts';
import { runBoardDryRun } from '../../io/board-setup/dry-run.ts';
import { runLanesSetup } from '../../io/board-setup/set-up-lanes.ts';
import type { ExecFn } from '../../io/github.ts';
import { describeProvisionStop, type ProvisionStopNotice } from '../../model/provisioning.ts';
import { findExactExpectedBoard, readOpenBoard } from './read-board.ts';

export interface LanesSetupParams {
  readonly repository: string;
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly folder: string;
  readonly skillDir: string;
  readonly hasConfigOnDefaultBranch: boolean;
  readonly boardUrl: string | null;
  readonly boardTitle: string | null;
  readonly expectedBoardTitle: string | null;
  readonly expectedBoardOwner: string | null;
  readonly current: () => boolean;
}

interface LanesSetupTools {
  readonly run: ExecFn | undefined;
  /** Shows on the repository's card that GitHub is being read while `work` runs. */
  readonly whileChecking: <T>(work: () => Promise<T>) => Promise<T>;
  readonly sleep: (ms: number) => Promise<void>;
  /** Pauses between dry runs while GitHub's project list lags behind the new board. */
  readonly retryDelaysMs: readonly number[];
}

/** What is known of the board so far, for the repository entry. */
export interface KnownBoard {
  readonly boardUrl: string;
  readonly boardTitle: string | null;
}

interface LanesStop {
  readonly ok: false;
  readonly stop: ProvisionStopNotice;
  readonly known: KnownBoard | null;
}

export async function setUpLanes(
  params: LanesSetupParams,
  tools: LanesSetupTools,
): Promise<{ readonly ok: true; readonly known: KnownBoard } | LanesStop> {
  const empty = await findEmptyBoard(params, tools);
  if (!empty.ok) return empty;
  const { known } = empty;

  const unlisted = await waitUntilListed(params, tools, known.boardUrl);
  if (unlisted) return { ok: false, stop: unlisted, known };

  const mismatch = await pointAtBoard(params, tools, known.boardUrl);
  if (mismatch) return { ok: false, stop: mismatch, known };

  const lanes = await runLanesSetup({
    machine: params.machine,
    folder: params.folder,
    skillDir: params.skillDir,
    run: tools.run,
  });
  if (!lanes.ok) {
    const stop = describeProvisionStop(lanes.stopKind, {
      repository: params.repository,
      machineLabel: params.machineLabel,
      detail: lanes.detail,
    });
    return { ok: false, stop, known };
  }
  return { ok: true, known };
}

async function findEmptyBoard(
  params: LanesSetupParams,
  tools: LanesSetupTools,
): Promise<{ readonly ok: true; readonly known: KnownBoard } | LanesStop> {
  // Without a known address, look for the exact expected title at the expected owner only.
  let knownUrl = params.boardUrl;
  let knownTitle = params.boardTitle;
  if (!knownUrl) {
    const located = await tools.whileChecking(async () => {
      try {
        return await findExactExpectedBoard(
          params.machine,
          params.expectedBoardTitle ?? params.boardTitle,
          params.expectedBoardOwner,
          params.current,
          tools.run,
        );
      } catch {
        return null;
      }
    });
    if (located) {
      knownUrl = located.url;
      knownTitle = located.name;
    }
  }
  if (!knownUrl) {
    return { ok: false, stop: describeProvisionStop('lanes-missing'), known: null };
  }

  // Own read of the board before running lanes.ts: only items.totalCount === 0 allows it.
  const url = knownUrl;
  const counted = await tools.whileChecking(() =>
    readOpenBoard(url, params.machine, params.current, tools.run),
  );
  if (!counted) {
    return {
      ok: false,
      stop: describeProvisionStop('lanes-missing'),
      known: { boardUrl: knownUrl, boardTitle: knownTitle },
    };
  }
  const known: KnownBoard = { boardUrl: counted.url, boardTitle: counted.name };
  if (counted.itemCount > 0) {
    const stop = describeProvisionStop('board-has-cards', { cardCount: counted.itemCount });
    return { ok: false, stop, known };
  }
  return { ok: true, known };
}

/**
 * Before re-running `board.ts` to refresh `runs/board.json`, runs `board.ts --dry-run`
 * first so we NEVER create a second board when GitHub's project list lags behind create.
 * Retries a few times over ~15 s if the board is not listed yet, then stops cleanly.
 * Returns null once the dry run saw the board at `urlForCount`.
 */
async function waitUntilListed(
  params: LanesSetupParams,
  tools: LanesSetupTools,
  urlForCount: string,
): Promise<ProvisionStopNotice | null> {
  const { sleep, retryDelaysMs } = tools;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    // Nobody waits any more, so what GitHub lists stays unknown.
    if (!params.current()) return describeProvisionStop('lanes-missing');
    const dryCheck = await runBoardDryRun({
      machine: params.machine,
      folder: params.folder,
      skillDir: params.skillDir,
      repository: params.repository,
      hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
      run: tools.run,
    });
    if (!dryCheck.ok) {
      return describeProvisionStop(dryCheck.stopKind, {
        repository: params.repository,
        machineLabel: params.machineLabel,
        detail: dryCheck.detail,
      });
    }
    if (dryCheck.dryRun.exists !== null) {
      if (dryCheck.dryRun.exists.url.toLowerCase() !== urlForCount.toLowerCase()) {
        return describeProvisionStop('pointer-mismatch', {
          detail: `board.ts --dry-run saw ${dryCheck.dryRun.exists.url} instead of the empty board ${urlForCount}, so lanes were not rewritten.`,
        });
      }
      return null;
    }
    const waitMs = retryDelaysMs[attempt];
    if (waitMs !== undefined) {
      await sleep(waitMs);
    }
  }
  return describeProvisionStop('board-not-listed-yet');
}

/**
 * Dry run confirmed `exists` with the exact counted address: now runs `board.ts` once
 * to refresh `runs/board.json` and verifies its returned address still equals `urlForCount`.
 * Returns null when it does.
 */
async function pointAtBoard(
  params: LanesSetupParams,
  tools: LanesSetupTools,
  urlForCount: string,
): Promise<ProvisionStopNotice | null> {
  const pointerSync = await runBoardCreate({
    machine: params.machine,
    folder: params.folder,
    skillDir: params.skillDir,
    repository: params.repository,
    hasConfigOnDefaultBranch: params.hasConfigOnDefaultBranch,
    run: tools.run,
  });
  const pointerUrl = pointerSync.ok
    ? (pointerSync.output.exists?.url ?? pointerSync.output.created?.url ?? null)
    : null;
  if (!(pointerSync.ok && pointerUrl) || pointerUrl.toLowerCase() !== urlForCount.toLowerCase()) {
    return describeProvisionStop('pointer-mismatch', {
      detail: pointerSync.ok
        ? `board.ts pointed to ${pointerUrl ?? 'an unknown board'} instead of the empty board ${urlForCount}, so lanes were not rewritten.`
        : (pointerSync.detail ??
          'Could not verify runs/board.json with board.ts before writing lanes.'),
    });
  }
  return null;
}
