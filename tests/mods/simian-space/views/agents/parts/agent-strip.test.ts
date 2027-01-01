import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import {
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from '../../../../../../src/mods/simian-space/model/flow/summary.ts';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body } from '../../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();
const { renderAgentStrip } = await importMod<{
  renderAgentStrip: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/parts/agent-strip.ts');
const { FLOW_SLOT } = await importMod<{ FLOW_SLOT: { card: number; cell: number } }>(
  'ui/tokens.ts',
);
const { readout } = await importMod<{
  readout: (
    t: unknown,
    data: FlowSummary,
    id: string,
    style: 'card' | 'cell',
    change: () => void,
  ) => RecordedNode;
}>('views/flow/readouts.ts');
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');

const end = 1800000000000;
const some = flowSummary('30m', end, [
  { startMs: end - STEP_MS, finishedTurns: 3, waitingSeconds: 60, coveredSeconds: 300 },
]);
const none = flowSummary('30m', end, []);
const demo = buildDemoSnapshot(120000);
const source = indexSnapshot(demo).bodyById.get('planet-arch');
if (!source) throw new Error('Missing demo body');
const planet = (id: string, patch: Partial<Body> = {}): Body => ({
  ...source,
  id,
  rootPlanetId: id,
  parentId: null,
  role: 'planet',
  ...patch,
});
const unreported = {
  contextUsed: null,
  contextCapacity: null,
  rates: { readPerMin: null, readCachedPerMin: null, writtenPerMin: null, rateCovered: false },
};
const bodies = [
  planet('recorded', {
    contextUsed: 50,
    contextCapacity: 100,
    rates: { readPerMin: 100, readCachedPerMin: 0, writtenPerMin: 10, rateCovered: true },
  }),
  planet('silent', unreported),
  planet('failed', { ...unreported }),
  planet('parent'),
  planet('helper', {
    role: 'moon',
    parentId: 'parent',
    rootPlanetId: 'parent',
    status: 'blocked',
  }),
];
const data: Record<string, FlowSummary> = {
  recorded: some,
  failed: { ...none, readFailure: 'Local history could not be loaded.' },
  parent: some,
};
const t = uiTokens();

function slots(root: RecordedNode, id: string) {
  const tile = findById(root, `agent-tile-${id}`);
  if (!tile) throw new Error(`Missing tile ${id}`);
  return tile.childNodes.map((node) => lastCallArg(node, 'h'));
}

test('line, chart, and footer keep one height whatever a tile holds', () => {
  const strip = renderAgentStrip({
    t,
    index: indexSnapshot({ ...demo, bodies }),
    selection: { kind: 'none' },
    focusedBodyId: null,
    rememberedBodyId: null,
    nowMs: 120000,
    canvasWidth: 1600,
    canvasHeight: 1200,
    reducedMotion: true,
    navigate() {},
    flow: (body: Body) => readout(t, data[body.id] ?? none, `flow-${body.id}`, 'card', () => {}),
  });
  const request = findById(strip, 'agent-request-helper') as RecordedNode;
  expect(request.childNodes[0]?.kind).toBe('svg');
  expect(collectText(request).join('')).not.toContain('!');
  const expected = slots(strip, 'recorded');
  expect(expected.slice(-2)).toEqual([FLOW_SLOT.card, 28]);
  for (const id of ['silent', 'failed', 'parent']) expect(slots(strip, id)).toEqual(expected);
});

test('the list column and the tile say that there is no data at the height of a chart', () => {
  for (const style of ['card', 'cell'] as const)
    for (const flow of [some, none]) {
      const node = readout(t, flow, 'flow', style, () => {});
      expect(lastCallArg(node, 'h')).toBe(FLOW_SLOT[style]);
    }
  expect(readout(t, none, 'flow', 'cell', () => {}).childNodes[0]?.texts).toEqual(['No data']);
});
