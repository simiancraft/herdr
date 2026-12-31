import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AsyncContext } from 'gpui-kit';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();
const { AgentWorlds } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/agent-worlds.ts')>(
    'runtime/agent-worlds.ts',
  );

test('agent cards share model worlds across states and separate helper size and context readings', async () => {
  const home = mkdtempSync(join(tmpdir(), 'agent-worlds-'));
  const worlds = new AgentWorlds();
  let pending = Promise.resolve();
  const task = {
    sleep: async () => {},
    notify: () => {},
    spawn: (run: (cx: AsyncContext) => Promise<void>) => {
      pending = run(cx);
    },
  };
  const cx = task as unknown as AsyncContext;
  try {
    herdrMock.appHome = () => home;
    herdrMock.readTextFile = async () => '{broken';
    const root = indexSnapshot(buildDemoSnapshot(1)).orderedBodies.find((b) => b.role === 'planet');
    if (!root) throw new Error('Missing demo planet');
    const body = {
      ...root,
      software: 'Codex',
      modelName: 'gpt-6-astra',
      contextUsed: 0,
      contextCapacity: 100,
    };
    worlds.prepare(cx);
    await pending;
    const missing = { ...body, contextUsed: null };
    const moon = { ...body, role: 'moon' as const };
    const busy = { ...body, contextUsed: 80 };
    for (const item of [body, missing, moon, busy])
      expect(worlds.lookup(item).path).toBeUndefined();
    worlds.flush(cx);
    await pending;
    const initial = worlds.lookup(body);
    expect(initial.identity.provider).toBe('openai');
    expect(initial.path).toContain('.svg');
    expect(worlds.lookup(body, false, 256).path).toBe(initial.path);
    worlds.flush(cx);
    await pending;
    expect(worlds.lookup(body, false, 256).path).toContain('-256.svg');
    expect(worlds.lookup(moon, false, 256).path).toContain('-32.svg');
    expect(worlds.lookup(moon, false, 256, true).path).toContain('-256.svg');
    expect(worlds.lookup({ ...body, status: 'idle', id: 'other' }).path).toBe(initial.path);
    const paths = [body, missing, moon, busy].map((item) => worlds.lookup(item).path);
    expect(paths.every(Boolean)).toBe(true);
    expect(new Set(paths).size).toBe(4);
  } finally {
    worlds.close();
    resetHerdrMock();
    rmSync(home, { recursive: true, force: true });
  }
});
