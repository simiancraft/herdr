/** Which agents a map marks, so that the large and the small one never disagree. */

import type { Body } from '../types.ts';
import { isHostUnavailable } from './availability.ts';
import type { Lens } from './lens.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

/** What an agent wants of the person. */
export type MapCall = 'needs' | 'failed';
/** `answer` stands out by its number alone, as under Consumption. */
export type MapMark = MapCall | 'answer';

/** What a computer said before it went away calls nobody. */
export function mapCall(
  body: Pick<Body, 'status' | 'machineId'>,
  index: Pick<SnapshotIndex, 'machineById'>,
): MapCall | null {
  if ((body.status !== 'blocked' && body.status !== 'error') || isHostUnavailable(body, index))
    return null;
  return body.status === 'blocked' ? 'needs' : 'failed';
}

/**
 * Who calls is marked under every question. Who answers one about numbers is marked for that, also
 * when the same agent calls: its name on the large map says both.
 */
export function mapMark(
  body: Body,
  index: Pick<SnapshotIndex, 'machineById'>,
  lens: Pick<Lens, 'question' | 'answers'> | null | undefined,
): MapMark | null {
  const isAnswer = !!lens && lens.question !== 'attention' && lens.answers.has(body.id);
  return isAnswer ? 'answer' : mapCall(body, index);
}
