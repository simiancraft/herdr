import type { Body } from '../types.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

export interface PlanetStep {
  readonly id: 'planet-prev' | 'planet-next';
  readonly delta: -1 | 1;
  readonly word: 'Previous' | 'Next';
  readonly key: '[' | ']';
  readonly body: Body;
}

/** The agent of an open screen, also one that is no longer there. */
export function openBody(index: SnapshotIndex, bodyId: string): Body | null {
  const { former } = index;
  return index.bodyById.get(bodyId) ?? (former?.body.id === bodyId ? former.body : null);
}

/**
 * The planets one steps through: those of the same system, or the moons of the same planet. One
 * that is no longer there keeps its place among them, so that the steps still lead on from it.
 */
export function peersOf(index: SnapshotIndex, bodyId: string): readonly Body[] {
  const body = openBody(index, bodyId);
  if (body === null) return [];
  const siblings =
    body.role === 'planet'
      ? index.peersBySystem.get(body.systemId)
      : body.parentId === null
        ? undefined
        : index.moonsByParent.get(body.parentId);
  const peers = siblings ?? [];
  if (index.bodyById.has(bodyId)) return peers;
  const order = index.former?.order ?? [];
  const before = new Set(order.slice(0, order.indexOf(bodyId)));
  const at = peers.reduce((place, { id }, peerAt) => (before.has(id) ? peerAt + 1 : place), 0);
  return [...peers.slice(0, at), body, ...peers.slice(at)];
}

/** The one before or after, past the ends from the other side; null where there is no other. */
export function stepPeer(index: SnapshotIndex, bodyId: string, delta: -1 | 1): Body | null {
  const peers = peersOf(index, bodyId);
  const at = peers.findIndex((peer) => peer.id === bodyId);
  if (at < 0 || peers.length < 2) return null;
  return peers[(at + delta + peers.length) % peers.length] ?? null;
}

/** The two steps of the header; none for a planet alone in its system. */
export function planetSteps(index: SnapshotIndex, bodyId: string): readonly PlanetStep[] {
  const before = stepPeer(index, bodyId, -1);
  const after = stepPeer(index, bodyId, 1);
  if (before === null || after === null) return [];
  return [
    { id: 'planet-prev', delta: -1, word: 'Previous', key: '[', body: before },
    { id: 'planet-next', delta: 1, word: 'Next', key: ']', body: after },
  ];
}
