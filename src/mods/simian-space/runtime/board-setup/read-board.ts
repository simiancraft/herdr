/** Reads a setup's board back from GitHub, by its known address or by the title the dry run gave. */

import {
  type BoardReadBack,
  findOwnerBoardsByTitle,
  readBoard,
} from '../../io/board-setup/read-board.ts';
import { discoverBoards } from '../../io/discover-boards.ts';
import type { ExecFn } from '../../io/github.ts';

/** A board found on GitHub: its cleaned title and its address. */
export interface LocatedBoard {
  readonly name: string;
  readonly url: string;
}

/**
 * Reads a board whose address is known in one query. Returns null when the read failed,
 * was incomplete, `current()` turned false, or the board is closed.
 */
export async function readOpenBoard(
  url: string,
  machine: string | null,
  current: () => boolean,
  run: ExecFn | undefined,
): Promise<BoardReadBack | null> {
  try {
    const board = await readBoard(url, machine, current, run);
    return board.closed ? null : board;
  } catch {
    return null;
  }
}

/**
 * Looks for the open board with the exact expected title (case-insensitive) at the expected
 * owner, reading only that owner's boards matching the title. Older entries without a
 * recorded title or owner fall back to the full discovery. Returns null only after GitHub
 * was read completely; a failed or incomplete read throws.
 */
export async function findExactExpectedBoard(
  machine: string | null,
  expectedTitle: string | null,
  expectedOwner: string | null,
  current: () => boolean,
  run: ExecFn | undefined,
): Promise<LocatedBoard | null> {
  if (expectedTitle && expectedOwner) {
    const matches = await findOwnerBoardsByTitle(
      expectedOwner,
      expectedTitle,
      machine,
      current,
      run,
    );
    return matches[0] ?? null;
  }
  const { boards, warnings } = await discoverBoards(machine, current, run);
  if (!current() || warnings.length > 0) throw new Error('Incomplete board list.');
  if (!expectedTitle) return null;
  const titleLower = expectedTitle.trim().toLowerCase();
  return boards.find((b) => b.name.toLowerCase() === titleLower) ?? null;
}
