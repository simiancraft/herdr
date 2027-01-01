/** What a planet's own screen takes besides the snapshot, with empty pictures and its real sections. */

import type { ActionAvailability } from '../../../../../../src/mods/simian-space/model/actions.ts';
import type { SnapshotIndex } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { AgentTrailState } from '../../../../../../src/mods/simian-space/model/session/trail.ts';
import type {
  Body,
  SimianSpaceSnapshot,
} from '../../../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin, type RecordedNode } from '../../../kit-standin.ts';

await installKitStandin();
const { div } = (await import('gpui-kit')) as unknown as {
  div: () => { size: (px: number) => RecordedNode };
};
const { PlanetRecords } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/runtime/planet-records.ts')
>('runtime/planet-records.ts');
const { MoonRings } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/body/moon-rings.ts')
>('model/body/moon-rings.ts');

const { sessionPullRequests } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/session/pull-requests.ts')
>('model/session/pull-requests.ts');
const { peersOf } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/select/planet-steps.ts')
>('model/select/planet-steps.ts');

const OPEN: ActionAvailability = { available: true, tooltip: 'Open' };
const STYLE = { color: '#ff8855', mark: 'circle', dash: 'solid' } as const;

export function planetStage(options: {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly nowMs: number;
  readonly trail?: AgentTrailState | undefined;
  readonly focus?: ActionAvailability;
  readonly onAction?: (action: string, bodyId: string) => void;
}) {
  const records = new PlanetRecords({
    agentTrail: () => options.trail ?? { kind: 'waiting' },
    wantTrails: () => {},
    pullRequests: (found) => sessionPullRequests(found.links, []),
    demoWork: () => null,
  });
  records.begin();
  const note = (action: string) => (body: Body) => options.onAction?.(action, body.id);
  return {
    pictures: {
      rings: new MoonRings(),
      planet: (_body: unknown, size: number) => div().size(size),
      still: (_body: unknown, size: number) => div().size(size),
      phase: () => 0,
    },
    planetScreen: {
      actions: () => ({
        terminal: OPEN,
        focus: options.focus ?? OPEN,
        pin: { active: false, label: 'Pin', availability: OPEN },
      }),
      onTerminal: note('terminal'),
      onFocus: note('focus'),
      onPin: note('pin'),
      sections: (planet: Body, width: number) =>
        records.sections({
          planet,
          ended: !options.index.bodyById.has(planet.id),
          snapshot: options.snapshot,
          index: options.index,
          demo: false,
          nowMs: options.nowMs,
          width,
          peers: peersOf(options.index, planet.id),
          styles: new Map(
            peersOf(options.index, planet.id).map((peer) => [peer.id, STYLE] as const),
          ),
          reducedMotion: false,
          onOpenData: () => {},
        }),
    },
  };
}
