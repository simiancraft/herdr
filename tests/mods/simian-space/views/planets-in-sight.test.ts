import { expect, test } from 'bun:test';
import type { SystemPictures } from '../../../../src/mods/simian-space/bodies/close-orbit.ts';
import type { InSight } from '../../../../src/mods/simian-space/model/in-sight.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../src/mods/simian-space/model/types.ts';
import { UNIVERSE_HANDLERS } from '../budgets/harness.ts';
import { importMod, installKitStandin, lastCallArg, type RecordedNode } from '../kit-standin.ts';
import { crowdedSystem } from './universe/band/crowded.ts';
import { planetStage } from './universe/planet/stage.ts';

await installKitStandin();
const { div } = await import('gpui-kit');
const { uiTokens } =
  await importMod<typeof import('../../../../src/mods/simian-space/ui/tokens.ts')>('ui/tokens.ts');
const { renderPlanetScale } = await importMod<{
  renderPlanetScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/planet/screen.ts');
const { renderSystemScale } = await importMod<{
  renderSystemScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/system.ts');
const { bodySystem } = await importMod<{
  bodySystem: (
    props: Record<string, unknown>,
    planet: Body,
    parent: Body | null,
    moons: readonly Body[],
    pictures: SystemPictures,
  ) => RecordedNode;
}>('views/inspector/parts/body-system.ts');
const { SystemDayView } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/system-day.ts')>(
    'runtime/system-day.ts',
  );

const NOW = Date.UTC(2026, 0, 15, 12);
const system = crowdedSystem(NOW, 9, 4);
const index = indexSnapshot(system.snapshot);
const [first] = index.peersBySystem.get(system.systemId) ?? [];
if (first === undefined) throw new Error('No planet in the sample');
const planet = first;
const moons = index.moonsByParent.get(planet.id) ?? [];
const stage = planetStage({ snapshot: system.snapshot, index, nowMs: NOW });

/** A scroll area that stands at `y`, and pictures that note who asks whether a planet is seen. */
function looker(viewport: number) {
  const area = {
    y: 0,
    offset: () => ({ x: 0, y: area.y }),
    viewport_size: () => ({ width: 300, height: viewport }),
  };
  const asked = new Map<string, InSight | undefined>();
  const within = (inSight: InSight | undefined): SystemPictures => ({
    ...stage.pictures,
    still: (_body, size) => div().size(size),
    planet: (body, size) => {
      asked.set(body.id, inSight);
      return div().size(size);
    },
    within,
  });
  return {
    area,
    asked,
    pictures: within(undefined),
    isSeenAt: (id: string, y: number) => {
      area.y = y;
      return asked.get(id)?.() ?? true;
    },
  };
}

const common = {
  t: uiTokens(),
  snapshot: system.snapshot,
  index,
  systemId: system.systemId,
  planetId: planet.id,
  machineId: index.systemById.get(system.systemId)?.machineId ?? null,
  selection: { kind: 'none' },
  expandedLists: new Set(),
  scan: 'activity',
  reducedMotion: false,
  preferDirectoriesWhenEmpty: false,
  nowMs: NOW,
  handlers: UNIVERSE_HANDLERS,
};

for (const [width, height] of [
  [1100, 900],
  [360, 640],
] as const)
  test(`a planet's page of ${width} pixels: the planet rests once its picture has left the view`, () => {
    const look = looker(height);
    const root = renderPlanetScale({
      ...common,
      scale: 'planet',
      canvasWidth: width,
      canvasHeight: height,
      pictures: look.pictures,
      planetScreen: { ...stage.planetScreen, scroll: { page: look.area, moons: look.area } },
    });
    const firstScreen = Number(lastCallArg(root.childNodes[0] as RecordedNode, 'h'));
    expect([...look.asked.keys()]).toContain(planet.id);
    for (const id of look.asked.keys()) {
      expect(look.isSeenAt(id, 0)).toBe(true);
      expect(look.isSeenAt(id, 150)).toBe(true);
      expect(look.isSeenAt(id, firstScreen)).toBe(false);
    }
    // In a narrow window the facts stand below the picture, which leaves the view long before them.
    expect(look.isSeenAt(planet.id, firstScreen / 2)).toBe(width === 1100);
  });

test('a system: the planets rest below the view, above it, and in the cards beside it', () => {
  const look = looker(700);
  const view = new SystemDayView({
    unsaved: () => [],
    trails: { agentTrail: () => ({ kind: 'waiting' }), wantTrails: () => {} },
  });
  const scene = view.scene({
    snapshot: system.snapshot,
    index,
    systemId: system.systemId,
    selectedId: index.peersBySystem.get(system.systemId)?.[4]?.id ?? null,
    question: null,
    demo: true,
    nowMs: NOW,
    canvasHeight: 700,
    provider: () => '',
    reducedMotion: false,
  });
  renderSystemScale({
    ...common,
    scale: 'system',
    canvasWidth: 700,
    canvasHeight: 700,
    pictures: look.pictures,
    systemScene: { ...scene, scroll: look.area },
  });
  const peers = scene.planets.filter(({ id }) => look.asked.has(id)).map(({ id }) => id);
  // Two cards fit; the edge of a further one stands at either side, without its planet.
  expect(peers.map((id) => look.isSeenAt(id, 0))).toEqual([false, true, true, false]);
  expect(peers.map((id) => look.isSeenAt(id, 1000))).toEqual([false, false, false, false]);
  view.close();
});

test('the inspector: a planet rests once it has left the view', () => {
  const look = looker(500);
  for (const parent of [null, planet]) {
    bodySystem(
      { ...common, canvasHeight: 700, inspectorScrollHandle: look.area },
      planet,
      parent,
      moons,
      look.pictures,
    );
    expect(look.isSeenAt(planet.id, 0)).toBe(true);
    expect(look.isSeenAt(planet.id, 230)).toBe(true);
    expect(look.isSeenAt(planet.id, 275)).toBe(false);
  }
});

test('a page whose place is not known yet lets its planets turn', () => {
  const look = looker(0);
  bodySystem(
    { ...common, canvasHeight: 700, inspectorScrollHandle: look.area },
    planet,
    null,
    moons,
    look.pictures,
  );
  expect(look.isSeenAt(planet.id, 900)).toBe(true);
  bodySystem(
    { ...common, canvasHeight: 700, inspectorScrollHandle: null },
    planet,
    null,
    moons,
    look.pictures,
  );
  expect(look.isSeenAt(planet.id, 900)).toBe(true);
});
