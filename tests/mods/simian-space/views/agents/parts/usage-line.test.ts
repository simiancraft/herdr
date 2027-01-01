import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import {
  flowSummary,
  STEP_MS,
} from '../../../../../../src/mods/simian-space/model/flow/summary.ts';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body, TokenRates } from '../../../../../../src/mods/simian-space/model/types.ts';
import { AgentRosterView } from '../../../../../../src/mods/simian-space/views/agents/roster-view.ts';
import {
  collectText,
  collectTooltips,
  createNode,
  importMod,
  installKitStandin,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();
const { renderAgentsTab } = await importMod<{
  renderAgentsTab: (props: Record<string, unknown>) => RecordedNode;
}>('views/agents/index.ts');
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');

const end = 1800000000000;
const demo = buildDemoSnapshot(120000);
const source = indexSnapshot(demo).bodyById.get('planet-arch');
if (!source) throw new Error('Missing demo body');
const crew = (count: number, usage: TokenRates | undefined, patch: Partial<Body> = {}): Body[] =>
  Array.from({ length: count }, (_, i) => ({
    ...source,
    id: `agent-${i}`,
    rootPlanetId: `agent-${i}`,
    status: 'idle',
    ...patch,
    rates: usage,
  }));
const rates = (read: number, rateCovered = true, helped = false): TokenRates => ({
  readPerMin: read,
  readCachedPerMin: 0,
  writtenPerMin: read,
  rateCovered,
  ...(helped ? { helpers: { readPerMin: read * 0.995, writtenPerMin: read * 0.995 } } : {}),
});
const longName = 'an-agent-with-a-name-far-too-long-for-any-button-in-the-line';
const crews: Record<string, Body[]> = {
  silent: crew(3, undefined),
  quiet: crew(3, rates(1)),
  helped: crew(3, rates(41000, true, true)),
  uncovered: crew(3, rates(41000, false, true)),
  most: crew(3, rates(333.3e6, false, true), { label: longName }),
  many: crew(140, rates(7.1e6, true, true), { status: 'error', label: longName }),
};

function tab(bodies: Body[], width: number, order: AgentRosterView['order'], history: boolean) {
  const view = new AgentRosterView((_, range) =>
    flowSummary(
      range,
      end,
      history
        ? [{ startMs: end - STEP_MS, finishedTurns: 2, waitingSeconds: 0, coveredSeconds: 300 }]
        : [],
    ),
  );
  view.layout = 'tiles';
  view.observe(false, end);
  view.activate(order, null);
  const index = view.project(indexSnapshot({ ...demo, bodies }));
  const root = renderAgentsTab({
    agentsView: view,
    t: uiTokens(),
    index: { ...index, usage: 'on' },
    selection: { kind: 'none' },
    nowMs: 120000,
    canvasWidth: width,
    canvasHeight: 900,
    stripZone: createNode('div'),
    handlers: { onClickAgentRow: () => {} },
  });
  const header = root.childNodes[0];
  if (!header) throw new Error('Missing header');
  return header;
}

const amount = (node: RecordedNode, method: string) => {
  const value = node.calls.find((call) => call.method === method)?.args[0];
  return typeof value === 'number' ? value : 0;
};
const has = (node: RecordedNode, method: string) =>
  node.calls.some((call) => call.method === method);

/** Width in one row, and rows in the given width, for the readout font: 0.56 of its size. */
function natural(node: RecordedNode, inherited = 12): number {
  const size = amount(node, 'text_size') || inherited;
  const parts = [
    ...node.texts.map((text) => text.length * size * 0.56),
    ...node.childNodes.map((child) => natural(child, size)),
  ];
  const inner =
    node.kind === 'v_flex'
      ? Math.max(0, ...parts)
      : parts.reduce((sum, part) => sum + part, 0) +
        amount(node, 'gap') * Math.max(0, parts.length - 1);
  return inner + 2 * amount(node, 'px');
}
function rows(node: RecordedNode, width: number): number {
  const inside = node.childNodes.map((child) => rows(child, width));
  if (node.kind === 'v_flex') return inside.reduce((sum, own) => sum + own, 0);
  if (!has(node, 'flex_wrap')) return Math.max(1, ...inside);
  let count = 1;
  let used = 0;
  for (const child of node.childNodes) {
    const next = natural(child);
    if (used > 0 && used + amount(node, 'gap') + next > width) {
      count++;
      used = 0;
    }
    used += (used > 0 ? amount(node, 'gap') : 0) + next;
  }
  return count;
}

test('the header keeps its rows whatever the numbers, names, and notes say', () => {
  for (let width = 300; width <= 1700; width += 28) {
    const counts = new Map<number, string>();
    for (const [name, bodies] of Object.entries(crews))
      for (const order of ['priority', 'turns', 'tokens'] as const)
        for (const history of [false, true])
          counts.set(rows(tab(bodies, width, order, history), width - 48), `${name} ${order}`);
    expect(counts.size, `${width}: ${[...counts].join(' | ')}`).toBe(1);
  }
});

test('the longest totals fit at every width and the helper share is always reachable', () => {
  const shares = {
    helped: 'Of which helpers >99% of read · >99% of written',
    uncovered: 'Includes helpers · share not known',
    most: 'Includes helpers · share not known',
  };
  let shown = 0;
  for (let width = 300; width <= 1700; width += 28)
    for (const [name, share] of Object.entries(shares)) {
      const header = tab(crews[name] ?? [], width, 'priority', true);
      const line = header.childNodes.at(-1)?.childNodes.at(-1);
      const numbers = line?.childNodes[0];
      if (!(line && numbers)) throw new Error('Missing usage line');
      expect(natural(numbers), `${name} at ${width}`).toBeLessThanOrEqual(width - 48);
      const visible = collectText(line).includes(share);
      const tooltip = collectTooltips(line).some((text) => text.includes(share));
      expect(visible !== tooltip, `${name} at ${width}`).toBe(true);
      if (width >= 740) expect(visible).toBe(true);
      if (visible) shown++;
      if (name !== 'helped') expect(collectText(line).join(' ')).toContain(' ≥');
    }
  expect(shown).toBeGreaterThan(0);
});

test('the head says what the cards, the tiles, and the table below it say', () => {
  const wordsAt = (bodies: Body[], width: number, layout: AgentRosterView['layout']) => {
    const view = new AgentRosterView();
    view.layout = layout;
    const root = renderAgentsTab({
      agentsView: view,
      t: uiTokens(),
      index: { ...view.project(indexSnapshot({ ...demo, bodies })), usage: 'on' },
      selection: { kind: 'none' },
      nowMs: 120000,
      canvasWidth: width,
      canvasHeight: 900,
      handlers: { onClickAgentRow: () => {} },
    });
    const words = (node: RecordedNode | null | undefined) =>
      (node ? collectText(node) : []).filter((text) => /^(Read|In|Tokens) /.test(text));
    const [header] = root.childNodes;
    const tip = collectTooltips(header ?? root).find((text) => text.includes('five minutes'));
    return {
      tip,
      head: words(header),
      below: [...new Set(words(root).slice(words(header).length))],
    };
  };
  const zero = 'Read 0 · Written 0 / min';
  const none = 'Tokens not reported';
  const some = [...crew(2, rates(0)), ...crew(1, undefined, { label: 'silent' })];
  const mixed = some.map((body, i) => ({ ...body, id: `own-${i}`, rootPlanetId: `own-${i}` }));
  for (const width of [312, 700, 1280])
    for (const layout of ['list', 'tiles', 'combined'] as const) {
      expect(wordsAt(crew(3, rates(0)), width, layout)).toMatchObject({
        head: [zero],
        below: [zero],
      });
      expect(wordsAt(crew(3, undefined), width, layout)).toMatchObject({
        head: [none],
        below: [none],
      });
      const { tip, head, below } = wordsAt(mixed, width, layout);
      expect(tip).toStartWith('1 of 3 agents did not report.\n');
      for (const bodies of [crew(3, rates(0)), crew(3, undefined)])
        expect(wordsAt(bodies, width, layout).tip).toStartWith('Tokens per minute');
      expect(head).toEqual(['Read ≥0 · Written ≥0 / min']);
      expect(below.sort()).toEqual([zero, none]);
    }
});
