import { afterEach, expect, test } from 'bun:test';
import { TILE_GAP, tileHeight } from '../../../../../../src/mods/simian-space/model/agent-tiles.ts';
import { agentIdentity } from '../../../../../../src/mods/simian-space/model/body/agent-worlds.ts';
import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import {
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from '../../../../../../src/mods/simian-space/model/flow/summary.ts';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../../../src/mods/simian-space/model/types.ts';
import { type NestedViewClass, nestedView } from '../../../../../nested-view.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
  runInHostRender,
  scrollMock,
} from '../../../kit-standin.ts';

await installKitStandin();
const { renderAgentTiles } = await importMod<{
  renderAgentTiles: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-tiles.ts');
const { TileScroll } = await importMod<{ TileScroll: new () => object }>('runtime/tile-scroll.ts');
const { StillParts } = await importMod<{ StillParts: new () => { flush(cx: unknown): void } }>(
  'runtime/still-parts.ts',
);
const { readout } = await importMod<{
  readout: (
    t: unknown,
    data: FlowSummary,
    id: string,
    style: 'card',
    change: () => void,
  ) => RecordedNode;
}>('views/flow/readouts.ts');
const { uiTokens, FLOW_SLOT } = await importMod<{
  uiTokens: () => Record<string, string>;
  FLOW_SLOT: { card: number };
}>('ui/tokens.ts');
afterEach(resetHerdrMock);

const end = 1800000000000;
const some = flowSummary('30m', end, [
  { startMs: end - STEP_MS, finishedTurns: 3, waitingSeconds: 60, coveredSeconds: 300 },
]);
const none = flowSummary('30m', end, []);
const demo = buildDemoSnapshot(120000);
const source = indexSnapshot(demo).bodyById.get('planet-arch');
if (!source) throw new Error('Missing demo body');
const agent = (id: string, patch: Partial<Body> = {}): Body => ({
  ...source,
  id,
  label: id,
  rootPlanetId: id,
  parentId: null,
  role: 'planet',
  status: 'idle',
  ...patch,
});
const helpers = (parent: string, count: number, status: Body['status'] = 'working') =>
  Array.from({ length: count }, (_, i) =>
    agent(`${parent}-${i}`, { role: 'moon', parentId: parent, rootPlanetId: parent, status }),
  );
const longName = 'An agent with a name far too long for one line of any tile on this page';
const mixed = [
  agent('plain'),
  agent('silent', {
    contextUsed: null,
    contextCapacity: null,
    rates: { readPerMin: null, readCachedPerMin: null, writtenPerMin: null, rateCovered: false },
  }),
  agent('unnamed', { software: null, modelName: null, sinceMs: null }),
  agent('long', { label: longName }),
  agent('few'),
  ...helpers('few', 3, 'blocked'),
  agent('many'),
  ...helpers('many', 12),
];
const t = uiTokens();
const props = (bodies: Body[], patch: Record<string, unknown> = {}) => ({
  t,
  index: indexSnapshot({ ...demo, bodies }),
  selection: { kind: 'none' },
  focusedBodyId: null,
  rememberedBodyId: null,
  nowMs: 120000,
  canvasWidth: 1571,
  canvasHeight: 9000,
  reducedMotion: true,
  revision: 0,
  visit: 0,
  parts: new StillParts(),
  scroll: new TileScroll(),
  navigate() {},
  flow: (body: Body) =>
    readout(t, body.id === 'plain' ? some : none, `flow-${body.id}`, 'card', () => {}),
  ...patch,
});
const draw = (input: ReturnType<typeof props>) => runInHostRender(() => renderAgentTiles(input));
const rowsOf = (root: RecordedNode) => findById(root, 'agents-tile-rows')?.childNodes ?? [];

test('until the host moved, the tiles stand where they will be, outside their rows', () => {
  const many = Array.from({ length: 60 }, (_, i) => agent(`m${i}`));
  const input = props(many, { canvasHeight: 900 });
  const shown = (root: RecordedNode) => findById(root, 'agents-tiles-ahead');
  const labels = (node: RecordedNode | null) => (node ? collectText(node) : []);
  draw(input);
  scrollMock.offsetY = 2000;
  const settled = draw(input);
  expect(shown(settled)).toBeNull();
  const { length } = rowsOf(settled);

  const turned = props([...many].reverse(), {
    canvasHeight: 900,
    visit: 1,
    scroll: input.scroll,
    parts: input.parts,
  });
  const first = draw(turned);
  const ahead = shown(first);
  expect(labels(ahead)).toContain('m59');
  expect(ahead?.childNodes.map((line) => lastCallArg(line, 'top'))[0]).toBe(0);
  expect(ahead?.childNodes.every((line) => line.isAbsolute)).toBe(true);
  // The rows keep their places and heights, so the host moves by the same distance.
  expect(rowsOf(first).length).toBe(length);
  expect(rowsOf(first).flatMap((row) => row.childNodes)).toEqual([]);
  expect(rowsOf(first).map((row) => lastCallArg(row, 'h'))).toEqual(
    rowsOf(settled).map((row) => lastCallArg(row, 'h')),
  );

  scrollMock.offsetY = 0;
  const next = draw(turned);
  expect(shown(next)).toBeNull();
  expect(collectText(next)).toContain('m59');
});

test('the planets of the rows kept ready above and below the view rest', () => {
  const places = new Map<string, () => boolean>();
  const lookup = (body: Body) => ({ identity: agentIdentity(body), path: undefined });
  const worlds = {
    lookup,
    within: (inSight: () => boolean) => ({
      lookup: (body: Body) => {
        places.set(body.id, inSight);
        return lookup(body);
      },
    }),
  };
  const many = Array.from({ length: 60 }, (_, i) => agent(`m${i}`));
  const input = props(many, { canvasHeight: 900, worlds });
  scrollMock.viewportHeight = 900;
  const stride = tileHeight({ width: 1571, usageOff: false, flow: FLOW_SLOT.card }) + TILE_GAP;
  scrollMock.offsetY = 4 * stride;
  draw(input);
  const columns = rowsOf(draw(input))[4]?.childNodes.length ?? 0;
  const isSeen = (row: number) => places.get(`m${row * columns}`)?.();
  expect(columns).toBeGreaterThan(1);
  expect([isSeen(3), isSeen(4)]).toEqual([false, true]);
  // The host scrolls without a drawing; the answer follows at once.
  scrollMock.offsetY = 4 * stride - TILE_GAP - 1;
  expect(isSeen(3)).toBe(true);
});

for (const [name, patch] of [
  ['wide', {}],
  ['narrow', { canvasWidth: 280 }],
  ['without flow', { flow: undefined }],
] as const)
  for (const usage of ['on', 'off'] as const)
    test(`every part of every tile has one height: ${name}, records ${usage}`, () => {
      const input = props(mixed, patch);
      const root = draw({ ...input, index: { ...input.index, usage } });
      const tiles = rowsOf(root).flatMap((row) => row.childNodes);
      expect(tiles.length).toBe(mixed.length);
      expect(findById(root, 'agent-request-few-0')).not.toBeNull();
      const height = tileHeight({
        width: input.canvasWidth,
        usageOff: usage === 'off',
        flow: name === 'without flow' ? 0 : 55,
      });
      for (const row of rowsOf(root)) expect(lastCallArg(row, 'h')).toBe(height);
      for (const tile of tiles) {
        const parts = tile.childNodes.filter((node) => !node.isAbsolute);
        const heights = parts.map((node) => Number(lastCallArg(node, 'h')));
        expect(lastCallArg(tile, 'h')).toBe(height);
        // The parts fill the tile inside its border of one pixel on each side.
        expect(heights.reduce((sum, part) => sum + part, 2)).toBe(height);
      }
    });

test('a long name is cut and stands in full in the tooltip', () => {
  const tile = findById(draw(props(mixed)), 'agent-tile-long');
  const header = tile?.childNodes.find((node) => node.tooltipText?.includes(longName));
  expect(header?.childNodes[0]?.calls.some(({ method }) => method === 'truncate')).toBe(true);
});

test('all agents have their place, but only the rows near the view hold tiles', () => {
  scrollMock.viewportHeight = 840;
  scrollMock.offsetY = 1264;
  const bodies = Array.from({ length: 58 }, (_, i) => agent(`a${i}`));
  const root = draw(props(bodies, { canvasHeight: 1084 }));
  expect(rowsOf(root).map((row) => row.childNodes.length)).toEqual([
    0, 0, 0, 5, 5, 5, 5, 5, 0, 0, 0, 0,
  ]);
  expect(findById(root, 'agents-tiles-next')).toBeNull();
});

test('a stack that fits scrolls the page; a long one takes the wheel until its end', () => {
  const root = draw(props(mixed));
  expect(findById(root, 'agent-stack-few')).toBeNull();
  const holder = (node: RecordedNode): RecordedNode | undefined =>
    node.childNodes.some((child) => child.idName === 'agent-stack-many')
      ? node
      : node.childNodes.map(holder).find(Boolean);
  const stack = holder(root);
  const held = (y: number, delta: number) => {
    scrollMock.offsetY = y;
    let stopped = false;
    const cx = { ...makeFakeContext(), stop_propagation: () => (stopped = true) };
    stack?.scrollWheel?.({ delta: { x: 0, y: delta } }, cx);
    return stopped;
  };
  expect(stack).toBeDefined();
  expect(held(0, -58)).toBe(true);
  expect(held(0, 58)).toBe(false);
  expect(held(100, 58)).toBe(true);
  expect(held(9999, -58)).toBe(false);
});

test('a click on a helper keeps the tile it was made in', () => {
  const pressed: string[] = [];
  const opened: string[] = [];
  const scroll = Object.assign(new TileScroll(), { press: (id: string) => pressed.push(id) });
  const root = draw(props(mixed, { scroll, navigate: (id: string) => opened.push(id) }));
  findById(root, 'agent-request-few-0')?.onClick?.({ click_count: 1 }, makeFakeContext());
  expect([pressed, opened]).toEqual([['few'], ['few-0']]);
});

/** What a tile shows and how, without the functions it holds. */
const picture = (node: RecordedNode): unknown => [
  node.kind,
  node.idName,
  node.tooltipText,
  node.texts,
  node.calls.map(({ method, args }) => [method, JSON.stringify(args)]),
  node.childNodes.map(picture),
];

const known = { software: 'claude', modelName: 'claude-opus-4-1' };
const busy = { readPerMin: 9e6, readCachedPerMin: 0, writtenPerMin: 1, rateCovered: true };
for (const [name, change, patch] of [
  ['name', { label: 'renamed' }, {}],
  ['program', { software: 'codex' }, {}],
  ['model', { modelName: 'Unheard 9' }, {}],
  ['model version', { modelName: 'claude-opus-4-2' }, {}],
  ['state', { status: 'error' }, {}],
  ['machine', { systemName: 'Elsewhere' }, {}],
  ['context', { contextUsed: 7 }, {}],
  [
    'rates',
    { rates: { readPerMin: 5, readCachedPerMin: 1, writtenPerMin: 9, rateCovered: true } },
    {},
  ],
  ['keyboard mark', {}, { focusedBodyId: 'plain' }],
  ['width', {}, { canvasWidth: 280 }],
] as const)
  test(`a kept part never shows an old ${name}`, () => {
    const parts = new StillParts();
    let views = 0;
    const cx = {
      new(ViewClass: NestedViewClass<RecordedNode>, given: unknown) {
        views += 1;
        return Object.assign(nestedView(ViewClass, given).render(), { release: () => true });
      },
    };
    const others = [agent('busiest', { rates: busy }), agent('other')];
    for (let i = 0; i < 3; i += 1) {
      draw(props([agent('plain', known), ...others], { parts }));
      parts.flush(cx);
    }
    expect(views).toBe(9);
    const next = [agent('plain', { ...known, ...change }), ...others];
    const kept = draw(props(next, { ...patch, parts }));
    const fresh = draw(props(next, patch));
    expect(rowsOf(kept).map(picture)).toEqual(rowsOf(fresh).map(picture));
  });

test('one that waits and one that failed stand out by their edge, each in its own color', () => {
  const crew = [agent('waits', { status: 'blocked' }), agent('failed', { status: 'error' })];
  const root = draw(props([...crew, agent('works', { status: 'working' })]));
  const look = (id: string) => {
    const tile = findById(root, `agent-tile-${id}`);
    const footer = tile?.childNodes.filter((node) => !node.isAbsolute).at(-1);
    return [tile && lastCallArg(tile, 'border_color'), footer && lastCallArg(footer, 'bg')];
  };
  expect(look('waits')).toEqual([t.blocked, t.blockedFill]);
  expect(look('failed')).toEqual([t.error, t.errorFill]);
  expect(look('works')).toEqual([t.hairline, t.scrimPlate]);
  const chosen = draw(props(crew, { selection: { kind: 'body', bodyId: 'waits' } }));
  const tile = findById(chosen, 'agent-tile-waits');
  expect(tile && lastCallArg(tile, 'border_color')).toBe(t.cyan);
});

test('an ended agent keeps a tile of the same size with its name alone', () => {
  const bodies = [agent('one'), agent('two')];
  const input = props(bodies);
  const [one, two] = bodies.map((body) => ({ id: body.id, body }));
  const ended = { name: 'gone', rootPlanetId: 'gone' };
  const places = [one, { id: 'gone', body: null, ended }, two];
  const root = draw({ ...input, index: { ...input.index, places } as typeof input.index });
  const tiles = rowsOf(root)[0]?.childNodes ?? [];
  expect(tiles.map((tile) => tile.idName)).toEqual([
    'agent-tile-one',
    'agent-ended-gone',
    'agent-tile-two',
  ]);
  for (const method of ['w', 'h'])
    expect(new Set(tiles.map((tile) => lastCallArg(tile, method))).size).toBe(1);
  const gone = tiles[1];
  expect(gone && collectText(gone)).toEqual(['gone', 'Ended']);
  expect(gone?.onClick).toBeNull();
  expect(gone && lastCallArg(gone, 'border_color')).toBe(t.hairline);
  const focused = draw({
    ...props(bodies, { focusedBodyId: 'gone' }),
    index: { ...input.index, places } as typeof input.index,
  });
  expect(lastCallArg(findById(focused, 'agent-ended-gone') ?? focused, 'border_color')).toBe(
    t.cyan,
  );
});
