/** Creating the board: the real run of the skill's `board.ts`, which writes to GitHub. */

import { checking } from 'herdr';
import { type BoardScriptParams, type BoardScriptResult, runBoardScript } from './board-script.ts';

/** Runs `bun run <skillDir>/board.ts` (confirmed write) in `folder` on `machine`. */
export async function runBoardCreate(params: BoardScriptParams): Promise<BoardScriptResult> {
  if (checking()) {
    return { ok: false, stopKind: 'unknown', detail: 'Unavailable during check mode.' };
  }
  return await runBoardScript(params, []);
}
