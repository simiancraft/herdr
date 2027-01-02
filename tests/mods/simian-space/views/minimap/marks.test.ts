import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  askLens,
  type LensQuestion,
} from '../../../../../src/mods/simian-space/model/select/lens.ts';
import {
  type MapMark,
  mapMark,
} from '../../../../../src/mods/simian-space/model/select/map-marks.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  collectText,
  createNode,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();
const { uiTokens } = await importMod<{
  uiTokens: () => { attentionBeacon: string; cardFlag: string; cyan: string; panelDenseBg: string };
}>('ui/tokens.ts');
const { AtlasView } = await importMod<{
  AtlasView: new () => {
    prepare(snapshot: SimianSpaceSnapshot): void;
    render(props: Record<string, unknown>): RecordedNode;
  };
}>('views/atlas/index.ts');
const { markPaths, paintMarks } = await importMod<{
  markPaths: (dots: unknown[], marks: ReadonlyMap<string, MapMark>) => { kind: MapMark }[];
  paintMarks: (t: unknown, paths: unknown[]) => RecordedNode[];
}>('views/minimap/marks.ts');

const NOW = 1_760_000_000_000;
const t = uiTokens();

/** One who waits, one who failed, and one whose computer went away with the request. */
function crew(): SimianSpaceSnapshot {
  const snapshot = buildDemoSnapshot(NOW);
  const away = snapshot.machines.find(({ connection }) => connection === 'unavailable')?.id;
  if (!away) throw new Error('Expected a computer that is away');
  const changes: Record<string, Partial<Body>> = {
    'planet-review': { status: 'error' },
    'planet-tel': { status: 'blocked', machineId: away },
  };
  return {
    ...snapshot,
    bodies: snapshot.bodies.map((body) => ({ ...body, ...changes[body.id] })),
  };
}

test.each([null, 'attention', 'consumption', 'context'] as const)(
  'the small map marks the agents that the large map marks, asked for %s',
  (question: LensQuestion | null) => {
    const snapshot = crew();
    const index = indexSnapshot(snapshot);
    const lens = question === null ? null : askLens(question, snapshot.bodies, index, NOW);
    const atlas = new AtlasView();
    atlas.prepare(snapshot);
    const root = atlas.render({
      canvasWidth: 1600,
      canvasHeight: 1200,
      t,
      index,
      snapshot,
      lens,
      nowMs: NOW,
      motionTime: 0,
      reducedMotion: true,
      reveal: null,
      selection: { kind: 'none' },
      camera: { x: 800, y: 600, zoom: 0.9, fitZoom: 0.35, set() {}, fit() {}, click: () => true },
      orbitPhase: () => 0,
      planet: () => createNode('div'),
      freeze() {},
      animate() {},
    });
    const part = (kind: string, id: string) =>
      findNodes(root, (node) => node.idName === `atlas-${kind}-world/${id}`);
    const isMarked = ({ id }: Body) => {
      const signs = part('point', id)
        .flatMap((node) => findNodes(node, () => true))
        .map((node) => lastCallArg(node, 'accessibility_label'));
      const number = lens?.answers.get(id);
      const isAnswer =
        number !== undefined &&
        part('label', id).some((node) => collectText(node).includes(`${number}${lens?.unit}`));
      return isAnswer || signs.includes('Needs you') || signs.includes('Failed');
    };
    const small = snapshot.bodies.filter((body) => mapMark(body, index, lens) !== null);
    expect(small.map(({ id }) => id)).toEqual(snapshot.bodies.filter(isMarked).map(({ id }) => id));
    const kinds = new Set(small.map((body) => mapMark(body, index, lens)));
    expect(kinds.has('answer')).toBe(question === 'consumption' || question === 'context');
    expect(small.length).toBeGreaterThan(1);
  },
);

test('every mark has its own color and a dark edge, and two that meet are drawn one after the other', () => {
  const dot = (key: string, x: number) => ({ x, y: 20, site: { key } });
  const dots = [dot('a', 20), dot('b', 24), dot('c', 60), dot('d', 90), dot('e', 120)];
  const marks = new Map<string, MapMark>([
    ['a', 'answer'],
    ['b', 'answer'],
    ['c', 'failed'],
    ['d', 'needs'],
  ]);
  const paths = markPaths(dots, marks);
  // Who waits lies on top of all others.
  expect(paths.map(({ kind }) => kind)).toEqual(['answer', 'answer', 'failed', 'needs']);
  const edge = t.panelDenseBg;
  expect(paintMarks(t, paths).map(({ paintColor }) => paintColor)).toEqual([
    ...[edge, t.cyan, edge, t.cyan],
    ...[edge, t.cardFlag, edge, t.attentionBeacon],
  ]);
  expect(markPaths(dots, new Map())).toEqual([]);
});
