import { remembered } from './remembered.ts';
import type { SnapshotIndex } from './select/snapshot-index.ts';
import type { Body } from './types.ts';

/** What is still known of an agent that ended while its place is held. */
export interface EndedAgent {
  readonly name: string;
  readonly rootPlanetId: string;
}

/** One place on Agents: a running agent as it is now, or one that ended. */
export type AgentPlace =
  | { readonly id: string; readonly body: Body }
  | { readonly id: string; readonly body: null; readonly ended: EndedAgent };

/** Every place in order. `orderedBodies` names the running agents alone, for all totals. */
export const placesOf = remembered(
  (index: SnapshotIndex): readonly AgentPlace[] =>
    index.places ?? index.orderedBodies.map((body) => ({ id: body.id, body })),
);

/** The planet a place belongs to, also after the agent ended; null without a place. */
export function rootOfPlace(places: readonly AgentPlace[], id: string): string | null {
  const place = places.find((other) => other.id === id);
  if (place === undefined) return null;
  return place.body === null ? place.ended.rootPlanetId : place.body.rootPlanetId;
}
