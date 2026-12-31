/** Adds a board that was read back from GitHub to the factory register. */

import {
  chooseProvisionedFactoryName,
  describeProvisionStop,
  type ProvisionStopNotice,
} from '../../model/provisioning.ts';
import type { LocatedBoard } from './read-board.ts';

/** Saves a board as a factory; false when it could not be saved. */
export type RegisterBoard = (board: {
  readonly name: string;
  readonly repository: string;
  readonly boardTitle: string;
  readonly operator?: string | null | undefined;
  readonly url: string;
  readonly machine: string | null;
}) => Promise<boolean>;

/** Returns null once the board is saved, else the stop that keeps the repository entry. */
export async function addBoard(params: {
  readonly repository: string;
  readonly machine: string | null;
  readonly found: LocatedBoard;
  readonly operator?: string | undefined;
  readonly registerBoard: RegisterBoard;
}): Promise<ProvisionStopNotice | null> {
  const { repository, machine, found, operator, registerBoard } = params;
  const saved = await registerBoard({
    name: chooseProvisionedFactoryName({
      repository,
      boardTitle: found.name,
      operator,
      existingNames: [],
    }),
    repository,
    boardTitle: found.name,
    operator,
    url: found.url,
    machine,
  });
  if (saved) return null;
  return describeProvisionStop('unknown', {
    detail:
      'Could not save the factory to the register. Your repository entry was kept so you can try again.',
  });
}
