import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
  AGENT_CATALOG,
  agentIdentity,
  agentWorldFor,
  parseAgentRoster,
} from '../../../../../src/mods/simian-space/model/body/agent-worlds.ts';
import {
  generateHostPlanetSvg,
  hashPlanetDefinition,
} from '../../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';

test('the gallery has real marks and a distinct reproducible seed per public identity', () => {
  const seeds = new Set<number>();
  for (const row of AGENT_CATALOG) {
    for (const path of [row.icon, row.providerIcon])
      expect(existsSync(`src/${path.replace('simian-space/', 'simian-space/assets/art/')}`)).toBe(
        true,
      );
    const def = agentWorldFor(row);
    if (def.seed !== undefined) seeds.add(def.seed);
    expect(def.key).toContain(hashPlanetDefinition(def));
    expect(def).toEqual(agentWorldFor(row));
    for (const size of [32, 96] as const)
      expect(generateHostPlanetSvg(def, size).svg).toContain('feTurbulence');
  }
  expect(seeds.size).toBe(AGENT_CATALOG.length);
});
test('known app, explicit model, and unknown do not compete for the provider mark', () => {
  const lookup = (software: string | null, modelName: string | null = null) =>
    agentIdentity({ software, modelName });
  expect(lookup('Claude Code v2.3').family).toBe('claude-code');
  expect(lookup('Antigravity', 'claude-opus').provider).toBe('anthropic');
  expect(lookup('codex', 'new-model').provider).toBe('unknown');
  expect(lookup('other-codex').provider).toBe('unknown');
  expect(lookup(null, 'org/qwen3:latest').family).toBe('qwen');
  expect(lookup(null, 'GPT-OSS').family).toBe('oss');
  const gemini = lookup('agy', 'gemini');
  const gemma = lookup(null, 'gemma');
  expect(gemini.providerIcon).toBe(gemma.providerIcon);
  expect(gemini.icon).not.toBe(gemma.icon);
  expect(agentWorldFor(gemini).planet?.geology.palette).toEqual(
    agentWorldFor(gemma).planet?.geology.palette,
  );
  expect(agentWorldFor(gemini).seed).not.toBe(agentWorldFor(gemma).seed);
  expect(agentWorldFor(gemini).key).not.toBe(agentWorldFor(gemini, 0).key);
  expect(agentWorldFor(gemini, 0).planet?.geology).toEqual(
    agentWorldFor(gemini, 1).planet?.geology,
  );
  expect(agentWorldFor(gemini, 0.5).planet?.weather.cloudCover).toBe(0.375);
});
test('private additions cannot control file paths or markup', () => {
  const extra = {
    model: 'custom/version',
    app: 'example',
    family: '../test',
    label: '<custom>',
    provider: 'constructor',
  };
  const rows = parseAgentRoster([null, 4, {}, extra, extra]);
  expect(rows).toHaveLength(1);
  const row = agentIdentity({ software: 'Example', modelName: 'CUSTOM/version' }, rows);
  expect(row.provider).toBe('unknown');
  expect(row.icon).toEndWith('identity-unknown.svg');
  const def = agentWorldFor(row);
  expect(def.key).not.toContain('custom');
  expect(generateHostPlanetSvg(def, 32).svg).not.toContain('custom');
});

test('context increases through nine distinct, bounded steps without changing terrain', () => {
  for (const row of AGENT_CATALOG) {
    const clear = agentWorldFor(row, 0);
    const keys = new Set<string>();
    let previous = -1;
    for (let i = 0; i <= 8; i++) {
      const def = agentWorldFor(row, i / 8);
      const cover = def.planet?.weather.cloudCover;
      expect(cover).toBeGreaterThan(previous);
      expect(cover).toBeLessThanOrEqual(0.46);
      previous = cover ?? -1;
      expect(def.planet?.geology).toEqual(clear.planet?.geology);
      expect(def.key).toStartWith('agent-v2-');
      expect(def.key).toContain(hashPlanetDefinition(def));
      keys.add(def.key);
    }
    expect(keys.size).toBe(9);
    expect(keys.has(agentWorldFor(row, null).key)).toBe(false);
    expect(agentWorldFor(row, 0.84).key).toBe(agentWorldFor(row, 7 / 8).key);
    expect(agentWorldFor(row, 2).key).toBe(agentWorldFor(row, 1).key);
  }
});

test('unknown models retain a dark, neutral terrain including the summits at full context', () => {
  const unknown = agentIdentity({ software: 'codex', modelName: 'unrecognized' });
  expect(unknown.provider).toBe('unknown');
  const { planet } = agentWorldFor(unknown, 1);
  if (!planet) throw new Error('Missing world');
  expect(planet.weather.cloudCover).toBeCloseTo(0.4002);
  for (const color of planet.geology.palette) {
    expect(Math.max(...color)).toBeLessThan(0.55);
    expect(Math.max(...color) - Math.min(...color)).toBeLessThan(0.06);
  }
});

test('close pairs differ in palette or brightness and have different coastlines', () => {
  for (const [first, second] of [
    ['astra-6', 'local-14b'],
    ['claude', 'sonnet'],
    ['mimo', 'nemotron'],
    ['glm', 'ovis'],
  ] as const) {
    const geology = (modelName: string) =>
      agentWorldFor(agentIdentity({ software: null, modelName }), 1).planet?.geology;
    const a = geology(first),
      b = geology(second);
    expect(a?.continentSize).not.toBe(b?.continentSize);
    expect(a?.seaLevel).not.toBe(b?.seaLevel);
    if (first !== 'claude') expect(a?.palette).not.toEqual(b?.palette);
  }
});
