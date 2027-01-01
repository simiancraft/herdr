import { peersOf } from '../model/select/planet-steps.ts';
import type { FormerPlanet, SnapshotIndex } from '../model/select/snapshot-index.ts';

/** Remembers the agent of the open screen, so that the screen still has a name once it ends. */
export class OpenPlanet {
  private held: FormerPlanet | null = null;
  private joined: {
    readonly of: SnapshotIndex;
    readonly former: FormerPlanet;
    readonly index: SnapshotIndex;
  } | null = null;

  /** The index as it is, or with the agent of the open screen when that one is gone. */
  join(index: SnapshotIndex, planetId: string | null): SnapshotIndex {
    const body = planetId === null ? undefined : index.bodyById.get(planetId);
    if (planetId === null || body !== undefined) {
      this.joined = null;
      this.held =
        body === undefined ? null : { body, order: peersOf(index, body.id).map(({ id }) => id) };
      return index;
    }
    const { held } = this;
    if (held?.body.id !== planetId) return index;
    // The same object for the same snapshot: what is computed from an index is kept by it.
    if (this.joined?.of !== index || this.joined.former !== held) {
      this.joined = { of: index, former: held, index: { ...index, former: held } };
    }
    return this.joined.index;
  }
}
