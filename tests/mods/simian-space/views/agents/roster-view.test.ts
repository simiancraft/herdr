import { expect, test } from 'bun:test';
import { agentIdentity } from '../../../../../src/mods/simian-space/model/body/agent-worlds.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { flowSummary, STEP_MS } from '../../../../../src/mods/simian-space/model/flow/summary.ts';
import { directionLabel } from '../../../../../src/mods/simian-space/model/focus/roster-controls.ts';
import {
  usageSummary,
  usageText,
} from '../../../../../src/mods/simian-space/model/format/usage.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { AgentRosterView } from '../../../../../src/mods/simian-space/views/agents/roster-view.ts';
import {
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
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
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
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
            ? renderAgentTiles({ ...props, parts, scroll, revision: state.revision })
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
  expect(summary.read).toBe('at least 41k');
  expect(summary.written).toBe('at least 13k');
  expect(usageText(full).context).toContain('93% nearly full');
  expect(usageText(high).context).not.toContain('nearly full');
  expect(usageText(high).tip).toContain('New 4k · From cache 32k');
  expect(usageText(full).summary.toLowerCase()).toContain('at least');
  expect(usageText(unreported).summary).toBe('Read · Written not reported');
  expect(usageText(high).compact).toBe('Read 36k · Written 2k / min');
  expect(usageText(full).compact).toContain('/ min');
  expect(usageSummary([unreported]).written).toBe('Not reported');
  expect(usageSummary([{ ...high, rates: { ...high.rates, writtenPerMin: 0 } }]).written).toBe('0');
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
  expect(state.project(changed).orderedBodies[0]?.id).toBe(selected);
  expect(state.stripAnchor(selected)).toBe('moon-schema');
  state.activate('reverse', null);
  const reversed = state.project(changed);
  expect(state.stripAnchor(selected)).toBe(reversed.orderedBodies[0]?.id ?? null);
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
