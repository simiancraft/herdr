import { peersOf } from '../model/select/planet-steps.ts';
import type { FormerPlanet, SnapshotIndex } from '../model/select/snapshot-index.ts';

/** Remembers the agents of the open screen and of those Back leads to: an ended one has a name. */
export class OpenPlanet {
  private readonly held = new Map<string, FormerPlanet>();
  private joined: {
    readonly of: SnapshotIndex;
    readonly former: FormerPlanet;
    readonly index: SnapshotIndex;
  } | null = null;

  /**
   * The index as it is, or with the agent of the open screen when that one is gone. `behind` names
   * the planets whose screens Back can still open.
   */
  join(
    index: SnapshotIndex,
    planetId: string | null,
    behind: readonly (string | null)[] = [],
  ): SnapshotIndex {
    for (const id of this.held.keys()) {
      if (id !== planetId && !behind.includes(id)) this.held.delete(id);
    }
    const body = planetId === null ? undefined : index.bodyById.get(planetId);
    if (body !== undefined) {
      this.held.set(body.id, { body, order: peersOf(index, body.id).map(({ id }) => id) });
    }
    const former = planetId === null || body !== undefined ? undefined : this.held.get(planetId);
    if (former === undefined) {
      this.joined = null;
      return index;
    }
    // The same object for the same snapshot: what is computed from an index is kept by it.
    if (this.joined?.of !== index || this.joined.former !== former) {
      this.joined = { of: index, former, index: { ...index, former } };
    }
    return this.joined.index;
  }
}
