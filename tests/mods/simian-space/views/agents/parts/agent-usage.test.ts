import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import type { Body, TokenRates } from '../../../../../../src/mods/simian-space/model/types.ts';
import {
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { agentUsage } = await importMod<{
  agentUsage: (t: Record<string, string>, body: Body, scale: undefined) => RecordedNode;
}>('views/agents/parts/agent-usage.ts');

const body = buildDemoSnapshot(120_000).bodies[0];
if (body === undefined) throw new Error('the demo has an agent');
const silent: TokenRates = {
  readPerMin: 0,
  readCachedPerMin: 0,
  writtenPerMin: 0,
  rateCovered: true,
};

/** The track and the height of the two bars, of the context and of the tokens. */
const bars = (patch: Partial<Body>) =>
  [1, 3].map((at) => {
    const bar = agentUsage(uiTokens(), { ...body, ...patch }, undefined).childNodes[at];
    if (bar === undefined) throw new Error('both bars have a place');
    return { track: lastCallArg(bar, 'bg') !== undefined, height: lastCallArg(bar, 'h') };
  });

test('what an agent does not report has no bar, and keeps its place; zero has an empty one', () => {
  const known = bars({ contextUsed: 0, contextCapacity: 200_000, rates: silent });
  const unknown = bars({ contextUsed: null, contextCapacity: null, rates: undefined });
  expect(known.map(({ track }) => track)).toEqual([true, true]);
  expect(unknown.map(({ track }) => track)).toEqual([false, false]);
  expect(unknown.map(({ height }) => height)).toEqual(known.map(({ height }) => height));
});
