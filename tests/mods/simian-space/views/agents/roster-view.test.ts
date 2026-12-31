import { expect, test } from 'bun:test';
import { agentIdentity } from '../../../../../src/mods/simian-space/model/body/agent-worlds.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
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
    rateLabel: '30 tok/s',
  },
  { ...original, id: 'other', software: null, modelName: null, status: 'unknown' as const },
];
const index = indexSnapshot({ ...demo, bodies });
test('sort orders keep missing values last and preserve the source and other views', () => {
  const state = new AgentRosterView();
  const other = new AgentRosterView();
  for (const key of ['status', 'type', 'provider', 'model'] as const) {
    state.sort(key);
    expect(state.project(index).orderedBodies.map((b) => b.software)).toEqual([
      'Claude',
      'Codex',
      null,
    ]);
    state.sort(key);
    expect(state.project(index).orderedBodies.map((b) => b.software)).toEqual([
      'Codex',
      'Claude',
      null,
    ]);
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
  const render = () =>
    renderAgentsTab({
      ...props,
      stripZone:
        state.layout === 'list'
          ? null
          : renderAgentStrip({ ...props, tiles: state.layout === 'tiles' }),
    });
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
