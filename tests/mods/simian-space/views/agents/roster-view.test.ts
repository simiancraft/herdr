import { describe, expect, test } from 'bun:test';
import { placesOf } from '../../../../../src/mods/simian-space/model/agent-places.ts';
import { agentIdentity } from '../../../../../src/mods/simian-space/model/body/agent-worlds.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { flowSummary, STEP_MS } from '../../../../../src/mods/simian-space/model/flow/summary.ts';
import {
  directionLabel,
  rosterToolbar,
} from '../../../../../src/mods/simian-space/model/focus/roster-controls.ts';
import {
  rateWords,
  usageSummary,
  usageText,
} from '../../../../../src/mods/simian-space/model/format/usage.ts';
import { needsOf } from '../../../../../src/mods/simian-space/model/next-need.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../../src/mods/simian-space/model/types.ts';
import { AgentRosterView } from '../../../../../src/mods/simian-space/views/agents/roster-view.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

await installKitStandin();
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/index.ts');
const { renderAgentStrip } = await importMod<{
  renderAgentStrip: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-strip.ts');
const { renderAgentTiles } = await importMod<{
  renderAgentTiles: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-tiles.ts');
const { TileScroll } = await importMod<{ TileScroll: new () => object }>('runtime/tile-scroll.ts');
const { StillParts } = await importMod<{ StillParts: new () => object }>('runtime/still-parts.ts');
const { textWidth, uiTokens } = await importMod<{
  textWidth: (text: string, size: number) => number;
  uiTokens: () => Record<string, string>;
}>('ui/tokens.ts');
const demo = buildDemoSnapshot(120000);
const base = indexSnapshot(demo);
const original = base.bodyById.get('planet-arch');
const helper = base.bodyById.get('moon-schema');
if (!(original && helper)) throw new Error('Missing demo bodies');
const bodies = [
  { ...original, software: 'Codex', modelName: 'gpt-5', status: 'idle' as const },
  {
    ...helper,
    software: 'Claude',
    modelName: 'claude',
    status: 'working' as const,
    rates: { readPerMin: 1000, readCachedPerMin: 900, writtenPerMin: 1800, rateCovered: true },
  },
  { ...original, id: 'other', software: null, modelName: null, status: 'unknown' as const },
];
const index = indexSnapshot({ ...demo, bodies });
test('sort orders keep missing values last and preserve the source and other views', () => {
  const state = new AgentRosterView();
  const other = new AgentRosterView();
  expect(directionLabel('priority', false)).toBe('Pinned first');
  expect(state.project(index).orderedBodies[0]).toBe(index.orderedBodies[0]);
  for (const key of ['status', 'type', 'provider', 'model'] as const) {
    state.sort(key);
    const ascending = state.project(index).orderedBodies;
    expect(directionLabel(key, state.descending, ascending[0]?.status)).toBe(
      key === 'status' ? 'Working first' : 'A to Z',
    );
    expect(ascending.map((b) => b.software)).toEqual(['Claude', 'Codex', null]);
    state.sort(key);
    const descending = state.project(index).orderedBodies;
    expect(directionLabel(key, state.descending, descending[0]?.status)).toBe(
      key === 'status' ? 'Idle first' : 'Z to A',
    );
    expect(descending.map((b) => b.software)).toEqual(['Codex', 'Claude', null]);
  }
  state.sort('provider');
  const resolved = state.project(index, (b) =>
    agentIdentity({
      ...b,
      modelName: b.software === 'Codex' ? 'claude' : b.software ? 'gpt-5' : null,
    }),
  );
  expect(resolved.orderedBodies[0]?.software).toBe('Codex');
  expect(other.project(index)).toBe(index);
  state.sort('priority');
  expect(state.project(index)).toBe(index);
});
test('tiles and list switch independently of sorting, retain provider marks, and keep helper rate separate', () => {
  const state = new AgentRosterView();
  const cx = makeFakeContext();
  const props = {
    agentsView: state,
    t: uiTokens(),
    index,
    selection: { kind: 'none' },
    nowMs: 120000,
    focusedBodyId: null,
    rememberedBodyId: null,
    canvasWidth: 1280,
    canvasHeight: 900,
    reducedMotion: false,
    handlers: { onClickAgentRow() {} },
    navigate() {},
  };
  const scroll = new TileScroll();
  const parts = new StillParts();
  const render = () =>
    renderAgentsTab({
      ...props,
      stripZone:
        state.layout === 'list'
          ? null
          : state.layout === 'tiles'
            ? renderAgentTiles({
                ...props,
                parts,
                scroll,
                revision: state.revision,
                visit: state.visit,
              })
            : renderAgentStrip(props),
    });
  const compact = () => renderAgentsTab({ ...props, canvasWidth: 420 });
  findById(compact(), 'agents-sort-next-trigger')?.onClick?.({ click_count: 1 }, cx);
  expect(state.sortCursor).toBe('priority');
  expect(state.order).toBe('priority');
  findById(compact(), 'agents-sort-next-menu-item-provider')?.onClick?.({ click_count: 1 }, cx);
  expect(state.order as string).toBe('provider');
  expect(state.sortCursor).toBeNull();
  state.sort('priority');
  state.activate('next', null);
  state.sortKey('down', null);
  state.sortKey('enter', null);
  expect(state.order as string).toBe('status');
  expect(state.sortCursor).toBeNull();
  state.sort('priority');
  const root = render();
  const child = bodies[1];
  if (!child) throw new Error('Missing helper');
  const nested = { ...child, id: 'nested', parentId: 'moon-schema', status: 'blocked' as const };
  let jump = '';
  const nestedStrip = renderAgentStrip({
    ...props,
    index: indexSnapshot({ ...demo, bodies: [...bodies, nested] }),
    navigate: (id: string) => {
      jump = id;
    },
  });
  findById(nestedStrip, 'agent-request-via-planet-arch-nested')?.onClick?.({ click_count: 1 }, cx);
  expect(jump).toBe('nested');
  const mark = findById(root, 'agent-provider-planet-arch')?.childNodes[0];
  expect(mark && lastCallArg(mark, 'size')).toBe(24);
  const orbit = findById(root, 'agent-orbit-moon-schema');
  expect(orbit && lastCallArg(orbit, 'spin')).toBeGreaterThan(0);
  for (const mode of ['tiles', 'list', 'combined'] as const) {
    findById(render(), `agents-view-${mode}`)?.onClick?.({ click_count: 1 }, cx);
    expect(state.layout).toBe(mode);
    const changed = render();
    expect(Boolean(findById(changed, 'agents-list'))).toBe(mode !== 'tiles');
    expect(Boolean(findById(changed, 'agents-tiles'))).toBe(mode === 'tiles');
    expect(Boolean(findById(changed, 'agent-strip'))).toBe(mode === 'combined');
  }
  findById(root, 'agents-sort-type')?.onClick?.({ click_count: 1 }, cx);
  expect(state.order).toBe('type');
  const muted = renderAgentStrip({ ...props, reducedMotion: true });
  const still = findById(muted, 'agent-orbit-moon-schema');
  expect(still && lastCallArg(still, 'spin')).toBeUndefined();
});

test('flow sorts observed totals in either direction and keeps missing history last', () => {
  const view = new AgentRosterView();
  view.observe(true, 1800000000000);
  for (const key of ['turns', 'waiting'] as const) {
    for (const sign of [-1, 1]) {
      view.sort(key);
      const values = view.project(indexSnapshot(demo)).orderedBodies.map((body) => {
        const data = view.flow(body);
        return key === 'turns' ? data.finishedTurns : data.waitingSeconds;
      });
      expect(directionLabel(key, view.descending)).toBe(sign === -1 ? 'High first' : 'Low first');
      expect(values.at(-1)).toBeNull();
      expect(values).toEqual(
        [...values].sort((a, b) =>
          a === null ? Number(b !== null) : b === null ? -1 : sign * (a - b),
        ),
      );
    }
  }
  view.activate('14d', null);
  expect(view.range).toBe('14d');
  view.observe(false, 1800000000000);
  const first = bodies[0];
  if (!first) throw new Error('Missing test body');
  expect(view.flow(first).finishedTurns).toBeNull();
});

test('Tokens sums Read and Written. Context sorts by share and missing values stay last', () => {
  const first = bodies[0];
  if (!first) throw new Error('Missing example agent');
  const high = {
    ...first,
    id: 'high',
    contextUsed: 84,
    contextCapacity: 100,
    rates: { readPerMin: 36000, readCachedPerMin: 32000, writtenPerMin: 2000, rateCovered: true },
  };
  const full = {
    ...first,
    id: 'full',
    contextUsed: 93,
    contextCapacity: 100,
    rates: { readPerMin: 5000, readCachedPerMin: 3000, writtenPerMin: 11000, rateCovered: false },
  };
  const unreported = {
    ...first,
    id: 'none',
    contextUsed: null,
    contextCapacity: null,
    rates: { readPerMin: null, readCachedPerMin: null, writtenPerMin: null, rateCovered: false },
  };
  const sample = indexSnapshot({ ...demo, bodies: [unreported, full, high] });
  const view = new AgentRosterView();
  const ids = () => view.project(sample).orderedBodies.map((b) => b.id);
  view.sort('tokens');
  expect(directionLabel(view.order, view.descending)).toBe('High first');
  expect(ids()).toEqual(['high', 'full', 'none']);
  view.sort('tokens');
  expect(directionLabel(view.order, view.descending)).toBe('Low first');
  expect(ids()).toEqual(['full', 'high', 'none']);
  view.sort('context');
  expect(directionLabel(view.order, view.descending)).toBe('High first');
  expect(ids()).toEqual(['full', 'high', 'none']);
  view.sort('context');
  expect(directionLabel(view.order, view.descending)).toBe('Low first');
  expect(ids()).toEqual(['high', 'full', 'none']);
  const summary = usageSummary(sample.orderedBodies);
  expect(summary.peak).toBe(38000);
  expect(summary.highest?.id).toBe('high');
  expect(summary.full).toBe(1);
  expect(rateWords(summary.rates)).toBe('Read ≥41k · Written ≥13k / min');
  expect(usageText(full).context).toContain('93% nearly full');
  expect(usageText(high).context).not.toContain('nearly full');
  expect(usageText(high).tip).toContain('New 4k · From cache 32k');
  expect(usageText(full).summary).toBe('Read ≥5k · Written ≥11k / min');
  expect(usageText(unreported).summary).toBe('Tokens not reported');
  expect(usageText(high).summary).toBe('Read 36k · Written 2k / min');
  const off = { ...sample, usage: 'off' as const };
  expect(view.project(off)).toBe(off);
  expect(view.order).toBe('priority');
  for (let i = 0; i < 12; i++) {
    view.activate('next', null);
    expect(['tokens', 'context']).not.toContain(view.order);
  }
});

test('the summary opens the busiest agent and sorts by context without changing attention', () => {
  const state = new AgentRosterView();
  const cx = makeFakeContext();
  let opened = '';
  const render = (enabled: boolean) =>
    renderAgentsTab({
      agentsView: state,
      t: uiTokens(),
      index: { ...index, usage: enabled ? 'on' : 'off' },
      selection: { kind: 'none' },
      nowMs: 120000,
      canvasWidth: 1280,
      canvasHeight: 900,
      handlers: {
        onClickAgentRow: (id: string) => {
          opened = id;
        },
      },
    });
  const before = index.attention.questions;
  const tree = render(true);
  findById(tree, 'agents-most-tokens')?.onClick?.({ click_count: 1 }, cx);
  expect(opened).toBe(usageSummary(index.orderedBodies).highest?.id ?? 'missing');
  findById(tree, 'agents-full')?.onClick?.({ click_count: 1 }, cx);
  expect(state.order).toBe('context');
  expect(state.descending).toBe(true);
  expect(index.attention.questions).toBe(before);
  const disabled = render(false);
  for (const id of [
    'agents-most-tokens',
    'agents-full',
    'agents-sort-tokens',
    'agents-sort-context',
  ])
    expect(findById(disabled, id)).toBeNull();
});

test('explicit sorts reveal the leader without re-centering on live updates', () => {
  const state = new AgentRosterView();
  const selected = 'planet-arch';
  state.activate('status', null);
  const sorted = state.project(index);
  expect(sorted.orderedBodies[0]?.id).toBe('moon-schema');
  expect(state.stripAnchor(selected)).toBe('moon-schema');
  const changed = indexSnapshot({
    ...demo,
    bodies: bodies.map((body) =>
      body.id === selected ? { ...body, status: 'blocked' as const } : body,
    ),
  });
  expect(state.project(changed).orderedBodies[0]?.id).toBe('moon-schema');
  expect(state.stripAnchor(selected)).toBe('moon-schema');
  state.activate('reverse', null);
  const reversed = state.project(changed);
  expect(state.stripAnchor(selected)).toBe(reversed.orderedBodies[0]?.id ?? null);
  // On the next visit another agent leads, so the carousel lets the old leader go.
  const [first] = reversed.orderedBodies;
  state.leave();
  expect(state.project(changed).orderedBodies[0]).toBe(first);
  expect(state.stripAnchor(selected)).toBe(first?.id ?? null);
  state.leave();
  const without = indexSnapshot({
    ...demo,
    bodies: bodies.map((body) =>
      body.id === first?.id ? { ...body, status: 'working' as const } : body,
    ),
  });
  expect(state.project(without).orderedBodies[0]?.id).not.toBe(first?.id);
  expect(state.stripAnchor(selected)).toBeNull();
  state.activate('reverse', null);
  state.project(without);
  state.followSelection();
  expect(state.stripAnchor(selected)).toBeNull();
});
test('only an explicit sort or other data counts as a new order', () => {
  const state = new AgentRosterView();
  state.observe(false, 0);
  state.project(index);
  state.activate('24h', null);
  state.activate('tiles', null);
  expect(state.revision).toBe(0);
  state.activate('waiting', null);
  expect(state.revision).toBe(1);
  state.activate('30m', null);
  expect(state.revision).toBe(2);
  state.activate('reverse', null);
  expect(state.revision).toBe(3);
  state.observe(false, STEP_MS);
  state.project(index);
  expect(state.revision).toBe(3);
  state.observe(true, STEP_MS);
  expect(state.revision).toBe(4);
});
test('pending flow sort preserves priority and observed zero enables ranking without column flicker', () => {
  const end = 1800000000000;
  let available = false;
  const state = new AgentRosterView((body, range) =>
    flowSummary(
      range,
      end,
      available && body.id === 'planet-arch'
        ? [{ startMs: end - STEP_MS, finishedTurns: 0, waitingSeconds: 0, coveredSeconds: 300 }]
        : [],
    ),
  );
  state.observe(false, end);
  for (const order of ['turns', 'waiting'] as const) {
    state.activate(order, null);
    expect(state.project(index)).toBe(index);
    expect(state.pendingOrder).toBe(true);
    expect(state.showHistory).toBe(false);
    expect(state.stripAnchor(null)).toBeNull();
  }
  available = true;
  expect(state.project(index).orderedBodies[0]?.id).toBe('planet-arch');
  expect(state.pendingOrder).toBe(false);
  expect(state.showHistory).toBe(true);
  available = false;
  state.project(index);
  expect(state.showHistory).toBe(true);
  state.activate('24h', null);
  state.project(index);
  expect(state.showHistory).toBe(false);
});

const agent = (id: string, status: Body['status'], patch: Partial<Body> = {}): Body => ({
  ...original,
  id,
  address: id,
  label: id,
  rootPlanetId: id,
  parentId: null,
  pinned: false,
  sinceMs: 1000,
  status,
  ...patch,
});
const crew = (...all: Body[]) => indexSnapshot({ ...demo, bodies: all, attentionQueue: [] });
const placesIn = (projected: ReturnType<typeof crew>) => placesOf(projected).map(({ id }) => id);
const calm = crew(agent('a', 'working'), agent('b', 'idle'), agent('c', 'idle'));
const busyC = crew(agent('a', 'idle'), agent('b', 'idle'), agent('c', 'blocked'));

test('without a click no agent changes its place', () => {
  const rates = { readPerMin: 9e6, readCachedPerMin: 0, writtenPerMin: 1, rateCovered: true };
  const start = [agent('a', 'working'), agent('b', 'idle'), agent('c', 'idle')];
  const [a, b, c] = start as [Body, Body, Body];
  const cases: [string, Body[], string[]][] = [
    ['a new state', [a, b, { ...c, status: 'blocked' }], ['a', 'b', 'c']],
    ['new numbers', [a, b, { ...c, rates, contextUsed: 9 }], ['a', 'b', 'c']],
    ['a new agent that comes first', [agent('new', 'blocked'), a, b, c], ['a', 'b', 'c', 'new']],
    ['an ended agent', [a, c], ['a', 'b', 'c']],
    ['another agent in the same terminal', [a, { ...b, label: 'x' }, c], ['a', 'b', 'c']],
  ];
  for (const order of ['priority', 'status', 'tokens', 'type'] as const)
    for (const [what, bodiesNow, expected] of cases) {
      const state = new AgentRosterView();
      state.sort(order);
      expect(placesIn(state.project(crew(...start)))).toEqual(['a', 'b', 'c']);
      expect([order, what, placesIn(state.project(crew(...bodiesNow)))]).toEqual([
        order,
        what,
        expected,
      ]);
    }
});

test('an agent that is gone and comes back finds its place, with what it is now', () => {
  const state = new AgentRosterView();
  state.project(calm);
  const gone = state.project(crew(agent('a', 'working'), agent('c', 'idle')));
  expect(placesOf(gone)[1]).toEqual({
    id: 'b',
    body: null,
    ended: { name: 'b', rootPlanetId: 'b' },
  });
  const next = agent('b', 'done', { label: 'successor' });
  const back = state.project(crew(agent('a', 'working'), next, agent('c', 'idle')));
  expect(placesOf(back)[1]?.body).toMatchObject({ label: 'successor', status: 'done' });
  // It ended again: its place says the last name, not the one of its predecessor.
  const again = state.project(crew(agent('a', 'working'), agent('c', 'idle')));
  expect(placesOf(again)[1]).toMatchObject({ body: null, ended: { name: 'successor' } });
});

test('an agent that ended is in no total', () => {
  const rates = { readPerMin: 1000, readCachedPerMin: 0, writtenPerMin: 0, rateCovered: true };
  const state = new AgentRosterView();
  state.project(crew(agent('a', 'idle', { rates }), agent('b', 'blocked', { rates })));
  const left = state.project(crew(agent('a', 'idle', { rates })));
  expect(placesIn(left)).toHaveLength(2);
  expect(left.orderedBodies.map(({ id }) => id)).toEqual(['a']);
  expect(usageSummary(left.orderedBodies)).toEqual(
    usageSummary(crew(agent('a', 'idle', { rates })).orderedBodies),
  );
  expect(needsOf(left)).toEqual([]);
});

test('every reason to order anew does so once, and the order holds again after it', () => {
  const reasons: [string, (state: AgentRosterView) => void, string[]][] = [
    ['a sort', (state) => state.activate('priority', null), ['c', 'a', 'b']],
    ['another sort', (state) => state.activate('status', null), ['c', 'a', 'b']],
    ['Re-sort', (state) => state.activate('resort', null), ['c', 'a', 'b']],
    ['another layout', (state) => state.activate('tiles', null), ['c', 'a', 'b']],
    ['nearly full', (state) => state.activate('full', null), ['c', 'a', 'b']],
    ['a return to Agents or to the window', (state) => state.leave(), ['c', 'a', 'b']],
    ['Demo', (state) => state.observe(true, 0), ['c', 'a', 'b']],
    ['the same layout', (state) => state.activate('combined', null), ['a', 'b', 'c']],
    ['a selection', (state) => state.followSelection(), ['a', 'b', 'c']],
    ['a new interval', (state) => state.activate('24h', null), ['a', 'b', 'c']],
    ['a later time', (state) => state.observe(false, STEP_MS * 3), ['a', 'b', 'c']],
  ];
  for (const [what, act, expected] of reasons) {
    const state = new AgentRosterView();
    state.observe(false, 0);
    state.project(calm);
    state.project(busyC);
    act(state);
    const now = state.project(busyC);
    expect([what, placesIn(now)]).toEqual([what, expected]);
    expect([what, state.outdated]).toEqual([what, expected[0] === 'a']);
    expect([what, placesIn(state.project(calm))]).toEqual([what, expected]);
  }
});

test('"reverse" orders anew by what is there now', () => {
  const state = new AgentRosterView();
  state.activate('status', null);
  state.project(calm);
  state.activate('reverse', null);
  expect(placesIn(state.project(busyC))).toEqual(['a', 'b', 'c']);
  expect(state.firstStatus).toBe('idle');
  expect(placesIn(state.project(calm))).toEqual(['a', 'b', 'c']);
  // The first agent works now, but the order was set as "Idle first".
  const root = renderAgentsTab({
    agentsView: state,
    t: uiTokens(),
    index: state.project(calm),
    selection: { kind: 'none' },
    nowMs: 120000,
    canvasWidth: 700,
    canvasHeight: 900,
    handlers: { onClickAgentRow() {} },
  });
  expect(
    collectText(root).filter(
      (text) => text.startsWith('Idle first') || text.startsWith('Working first'),
    ),
  ).toEqual(['Idle first']);
  expect(signsOf(root)).toContain('[chevron-down] Idle first');
});

test('the order is out of date until the next one, also when it would fit again', () => {
  const state = new AgentRosterView();
  state.project(calm);
  expect(state.outdated).toBe(false);
  state.project(busyC);
  expect(state.outdated).toBe(true);
  state.project(calm);
  expect(state.outdated).toBe(true);
  const { revision } = state;
  let top = -1;
  state.activate('resort', { scroll_to_item: (row) => (top = row) });
  expect(state.outdated && state.revision === revision + 1 && top === 0).toBe(true);
  state.project(calm);
  expect(state.outdated).toBe(false);
});

test('projecting twice changes nothing, and an ended agent leaves with the next order', () => {
  const state = new AgentRosterView();
  state.project(calm);
  const fewer = crew(agent('c', 'blocked'), agent('a', 'working'));
  expect(state.project(fewer)).toEqual(state.project(fewer));
  expect(placesIn(state.project(fewer))).toEqual(['a', 'b', 'c']);
  state.activate('resort', null);
  expect(state.project(fewer)).toBe(fewer);
  expect(placesIn(state.project(fewer))).toEqual(['c', 'a']);
});

test('a sort that waits for its first data is done once when it arrives', () => {
  const end = 1800000000000;
  let turns: Record<string, number> = {};
  const state = new AgentRosterView((body, range) => {
    const finishedTurns = turns[body.id];
    return flowSummary(
      range,
      end,
      finishedTurns === undefined
        ? []
        : [{ startMs: end - STEP_MS, finishedTurns, waitingSeconds: 0, coveredSeconds: 300 }],
    );
  });
  state.observe(false, end);
  state.activate('turns', null);
  expect(placesIn(state.project(calm))).toEqual(['a', 'b', 'c']);
  turns = { b: 1, c: 5 };
  expect(placesIn(state.project(calm))).toEqual(['c', 'b', 'a']);
  expect(state.outdated).toBe(false);
  turns = { b: 9, c: 5 };
  expect(placesIn(state.project(calm))).toEqual(['c', 'b', 'a']);
  expect(state.outdated).toBe(true);
  turns = {};
  expect(placesIn(state.project(calm))).toEqual(['c', 'b', 'a']);
  expect(state.pendingOrder).toBe(false);
});

test('the place of Re-sort has one size with and without it, in the order of the keyboard', () => {
  for (const usage of ['on', 'off'] as const)
    for (const canvasWidth of [330, 420, 700, 900, 1280, 1870]) {
      const state = new AgentRosterView();
      const shown = (source_: ReturnType<typeof crew>) =>
        renderAgentsTab({
          agentsView: state,
          t: uiTokens(),
          index: state.project({ ...source_, usage }),
          selection: { kind: 'none' },
          nowMs: 120000,
          canvasWidth,
          canvasHeight: 900,
          handlers: { onClickAgentRow() {} },
        });
      const size = (root: RecordedNode) => {
        const place = findById(root, 'agents-resort-place');
        return place && [lastCallArg(place, 'w'), lastCallArg(place, 'h')];
      };
      const before = shown(calm);
      const after = shown(busyC);
      expect(findById(before, 'agents-resort')).toBeNull();
      expect(findById(after, 'agents-resort')).not.toBeNull();
      expect(size(before)).toEqual(size(after));
      expect(size(after)?.[0]).toBe(lastCallArg(findById(after, 'agents-resort') ?? after, 'w'));
      const drawn: string[] = [];
      const walk = (node: RecordedNode) => {
        if (node.idName) drawn.push(node.idName);
        node.childNodes.forEach(walk);
      };
      walk(after);
      const path = rosterToolbar(canvasWidth, 'priority', usage === 'on', true).map(({ id }) => id);
      expect(drawn.filter((id) => path.includes(id))).toEqual(path);
      expect(rosterToolbar(canvasWidth, 'priority', usage === 'on').map(({ id }) => id)).toEqual(
        path.filter((id) => id !== 'agents-resort'),
      );
    }
});

test('the list keeps the row of an ended agent, without a click', () => {
  const state = new AgentRosterView();
  const opened: string[] = [];
  state.project(calm);
  const root = renderAgentsTab({
    agentsView: state,
    t: uiTokens(),
    index: state.project(crew(agent('a', 'working'), agent('c', 'idle'))),
    selection: { kind: 'none' },
    nowMs: 120000,
    canvasWidth: 1280,
    canvasHeight: 900,
    handlers: { onClickAgentRow: (id: string) => opened.push(id) },
  });
  const row = findById(root, 'agent-ended-b');
  expect(row && collectText(row)).toEqual(['b', 'Ended']);
  const heights = findById(root, 'agents-list')?.childNodes.map((one) => lastCallArg(one, 'h'));
  expect(heights).toEqual([66, 66, 66]);
  const list = findById(root, 'agents-list');
  list?.onItemClick?.('b', makeFakeContext());
  expect(opened).toEqual([]);
  list?.onItemClick?.('c', makeFakeContext());
  expect(opened).toEqual(['c']);
});

test('the list shows the quiet picture of a planet that turns in the strip', () => {
  const pictures = (path: string) => ({
    lookup: (body: Body) => ({ identity: agentIdentity(body), path }),
  });
  const root = renderAgentsTab({
    agentsView: new AgentRosterView(),
    t: uiTokens(),
    index: crew(agent('a', 'working')),
    selection: { kind: 'none' },
    nowMs: 120000,
    canvasWidth: 1280,
    canvasHeight: 900,
    worlds: { ...pictures('turning'), quiet: () => pictures('quiet') },
    handlers: { onClickAgentRow() {} },
  });
  const planets = (node: RecordedNode | null): (string | null)[] =>
    node ? [node.srcPath, ...node.childNodes.flatMap(planets)].filter(isPlanet) : [];
  const isPlanet = (path: string | null) => path === 'turning' || path === 'quiet';
  expect(planets(findById(root, 'agents-list'))).toEqual(['quiet']);
});

describe('the list in a narrow window', () => {
  const draw = (canvasWidth: number, usage: 'on' | 'off') => {
    const state = new AgentRosterView();
    state.project({ ...calm, usage });
    return renderAgentsTab({
      agentsView: state,
      t: uiTokens(),
      index: state.project({ ...crew(agent('a', 'working'), agent('c', 'idle')), usage }),
      selection: { kind: 'none' },
      nowMs: 120000,
      canvasWidth,
      canvasHeight: 900,
      handlers: { onClickAgentRow() {} },
    });
  };

  // Seen in the window: the stacked card with context and tokens is about 142 px high.
  test('a row with context and tokens below each other is higher, also for an ended agent', () => {
    const heights = (width: number, usage: 'on' | 'off') =>
      findById(draw(width, usage), 'agents-list')?.childNodes.map((row) => lastCallArg(row, 'h'));
    expect(heights(306, 'on')).toEqual([156, 156, 156]);
    expect(heights(306, 'off')).toEqual([128, 128, 128]);
    expect(heights(460, 'on')).toEqual([128, 128, 128]);
    expect(heights(1280, 'on')).toEqual([66, 66, 66]);
  });

  test('the rates stand whole in their row, also where they are only a lower bound', () => {
    const rates = { readPerMin: 182_400, readCachedPerMin: 0, writtenPerMin: 14_800 };
    const line = (canvasWidth: number, rateCovered: boolean) => {
      const source = crew(agent('a', 'working', { rates: { ...rates, rateCovered } }));
      const root = renderAgentsTab({
        agentsView: new AgentRosterView(),
        t: uiTokens(),
        index: { ...source, usage: 'on' },
        selection: { kind: 'none' },
        nowMs: 120000,
        canvasWidth,
        canvasHeight: 900,
        handlers: { onClickAgentRow() {} },
      });
      const words = collectText(findById(root, 'agents-list') ?? root);
      return words.find((word) => word.startsWith('Read '));
    };
    // 230 px under the portrait of a card, 198 px in the column of the table.
    expect(line(306, true)).toBe('Read 182.4k · Written 14.8k / min');
    expect(line(306, false)).toBe('Read ≥182k · Written ≥14k / min');
    expect(line(1280, true)).toBe('Read 182k · Written 14k / min');
    for (const covered of [true, false]) {
      expect(textWidth(line(306, covered) ?? '', 11)).toBeLessThanOrEqual(230);
      expect(textWidth(line(1280, covered) ?? '', 11)).toBeLessThanOrEqual(198);
    }
  });

  test('the line for the records that are off is whole, in one line or in two', () => {
    for (const width of [230, 306, 340, 460, 1280]) {
      const line = findById(draw(width, 'off'), 'agents-usage-off-link');
      const words = collectText(line ?? draw(width, 'off'));
      expect(words.join(' · ')).toBe('Read session records · Off · Settings › Data');
      const room = width - 2 * (width < 306 ? 8 : 24) - 22;
      for (const word of words) expect(textWidth(word, 11.5)).toBeLessThanOrEqual(room);
      expect(words.length).toBe(width < 360 ? 2 : 1);
    }
  });
});

test('a row that waits and one that failed show it at their edge, each in its own color', () => {
  const t = uiTokens();
  const draw = (selected: string | null) =>
    renderAgentsTab({
      agentsView: new AgentRosterView(),
      t,
      index: crew(agent('waits', 'blocked'), agent('failed', 'error'), agent('works', 'working')),
      selection: selected ? { kind: 'body', bodyId: selected } : { kind: 'none' },
      nowMs: 120000,
      canvasWidth: 1280,
      canvasHeight: 900,
      handlers: { onClickAgentRow() {} },
    });
  const edges = (root: RecordedNode) => {
    const found: Record<string, unknown> = {};
    const walk = (node: RecordedNode) => {
      const row = lastCallArg(node, 'border_l') === 2 && lastCallArg(node, 'h') === 66;
      const id = ['waits', 'failed', 'works'].find((one) =>
        findById(node, `agent-provider-${one}`),
      );
      if (row && id) found[id] = lastCallArg(node, 'border_color');
      node.childNodes.forEach(walk);
    };
    walk(root);
    return found;
  };
  expect(edges(draw(null))).toMatchObject({ waits: t.blocked, failed: t.error });
  expect(edges(draw(null)).works).not.toBe(t.blocked);
  expect(edges(draw('failed'))).toMatchObject({ waits: t.blocked, failed: t.cyan });
});
