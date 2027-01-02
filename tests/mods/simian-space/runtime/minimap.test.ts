import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { WholeWindow } from '../../../../src/mods/simian-space/runtime/whole-window.ts';
import { findNodes } from '../../../drawn-tree.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import {
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';
import { wholeWindow } from './whole-window-standin.ts';

await installKitStandin();
interface SmallMap {
  begin(): void;
  render(
    props: unknown,
    mode: 'atlas',
    atlas: unknown,
    tree: unknown,
    focus: string | null,
    fit: () => void,
  ): RecordedNode;
  flush(cx: unknown): void;
  close(): void;
}
const { Minimap } = await importMod<{ Minimap: new (window: WholeWindow) => SmallMap }>(
  'runtime/minimap.ts',
);
const { AtlasPositions } = await importMod<{
  AtlasPositions: new () => { prepare(snapshot: unknown): void };
}>('views/atlas/positions.ts');
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');

const PLACE = 'mini-star/sys-nav';

function harness() {
  const atlas = new AtlasPositions();
  let snapshot = buildDemoSnapshot(Date.UTC(2026, 0, 15, 12));
  atlas.prepare(snapshot);
  const views: { render(): unknown }[] = [];
  const redrawn: unknown[] = [];
  const chosen: unknown[] = [];
  const cx = {
    ...makeFakeContext(),
    notify: (target?: unknown) => redrawn.push(target ?? 'the screen'),
    new(ViewClass: NestedViewClass, props: unknown) {
      const view = nestedView(ViewClass, props);
      const entity = { render: () => view.render(), release: () => true };
      views.push(entity);
      return entity;
    },
  };
  const minimap = new Minimap(wholeWindow(cx));
  const camera = { x: 0, y: 0, zoom: 1, set: () => {} };
  const frame = (
    selection: object = { kind: 'none' },
    focus: string | null = null,
    marked?: object,
    lens: object | null = null,
  ) => {
    minimap.begin();
    const props = {
      t: uiTokens(),
      camera: { ...camera },
      canvasWidth: 1440,
      canvasHeight: 900,
      index: indexSnapshot(snapshot),
      scale: 'all',
      lens,
      selection,
      marked,
      select: (target: unknown, at: { notify(): void }) => {
        chosen.push(target);
        at.notify();
      },
    };
    const drawn = minimap.render(props, 'atlas', atlas, {}, focus, () => {});
    minimap.flush(cx);
    return drawn;
  };
  const rename = (name: string) => {
    const systems = snapshot.systems.map((one) => (one.id === 'sys-nav' ? { ...one, name } : one));
    snapshot = { ...snapshot, systems };
    atlas.prepare(snapshot);
  };
  const inView = (drawn: RecordedNode) =>
    (drawn.childNodes[0] as RecordedNode).childNodes.includes(views[0] as unknown as RecordedNode);
  return { minimap, camera, views, redrawn, chosen, frame, rename, inView };
}

test('the places rest in a view of their own while the map under them moves', () => {
  const { minimap, camera, views, frame, inView } = harness();
  const widths = [0, 1, 2, 3].map((step) => {
    camera.zoom = 4 + step;
    const drawn = frame();
    expect(inView(drawn)).toBe(step >= 2);
    // The frame of what the window shows is the first part over the regions.
    const plot = drawn.childNodes[0] as RecordedNode;
    return lastCallArg(plot.childNodes.at(-2) as RecordedNode, 'w');
  });
  expect(new Set(widths).size).toBe(4);
  expect(views).toHaveLength(1);
  minimap.close();
});

test('who answers the question asked of the map has a larger dot at once, until it is over', () => {
  const { minimap, frame, inView } = harness();
  const large = (drawn: RecordedNode) =>
    findNodes(drawn, (node) => lastCallArg(node, 'size') === 7 && node.idName === null).length;
  const lens = { answers: new Map([['planet-arch', '82%']]) };
  expect(large(frame())).toBe(0);
  for (let n = 0; n < 2; n += 1) frame();
  expect(inView(frame())).toBe(true);
  expect(large(frame(undefined, null, undefined, lens))).toBe(1);
  for (let n = 0; n < 2; n += 1) frame(undefined, null, undefined, lens);
  expect(inView(frame(undefined, null, undefined, lens))).toBe(true);
  expect(large(frame())).toBe(0);
  minimap.close();
});

test('a new name, mark, or focused place shows at once', () => {
  const { minimap, views, redrawn, frame, rename, inView } = harness();
  const rest = (...args: Parameters<typeof frame>) => {
    for (let n = 0; n < 2; n += 1) frame(...args);
    return frame(...args);
  };
  expect(inView(rest())).toBe(true);
  rename('Lantern');
  expect(lastCallArg(findById(frame(), PLACE) as RecordedNode, 'accessibility_label')).toMatch(
    /^Lantern/,
  );
  expect(inView(rest())).toBe(true);
  const system = { kind: 'system', systemId: 'sys-nav' };
  expect(inView(frame(system))).toBe(false);
  expect(inView(rest(system))).toBe(true);
  expect(inView(frame(system, PLACE))).toBe(false);
  expect(inView(rest(system, PLACE))).toBe(true);
  const left = [{ kind: 'none' }, null, { kind: 'body', bodyId: 'planet-arch' }] as const;
  expect(inView(frame(...left))).toBe(false);
  expect(inView(rest(...left))).toBe(true);
  expect(inView(frame())).toBe(false);
  expect(views).toHaveLength(1);
  expect(redrawn).toEqual(Array.from({ length: 4 }, () => views[0]));
  minimap.close();
});

test('a press on a place inside that view redraws the whole screen', () => {
  const { minimap, views, redrawn, chosen, frame } = harness();
  for (let n = 0; n < 3; n += 1) frame();
  const place = findById(views[0]?.render() as RecordedNode, PLACE);
  const own = { ...makeFakeContext(), notify: () => redrawn.push('only the places') };
  place?.onClick?.({ click_count: 1 }, own);
  expect(chosen).toEqual([{ kind: 'system', systemId: 'sys-nav' }]);
  expect(redrawn).toEqual(['the screen']);
  minimap.close();
});
