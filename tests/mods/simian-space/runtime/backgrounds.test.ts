import { expect, test } from 'bun:test';
import {
  type Backgrounds,
  ownSky,
  readBackgrounds,
} from '../../../../src/mods/simian-space/model/backgrounds.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const { BackgroundSettings } = await importMod<{
  BackgroundSettings: new (
    motion: (off: boolean) => void,
    sync: (patch: Partial<Backgrounds>) => Promise<Backgrounds>,
  ) => {
    value: Backgrounds;
    failed: boolean;
    update: (patch: Partial<Backgrounds>, cx: unknown) => void;
  };
}>('runtime/backgrounds.ts');

test('validate saved fields independently and choose local skies by place type', () => {
  const prefs = readBackgrounds(
    '{"factory":false,"universe":"plain","machine":false,"tree":4,"reducedMotion":"false"}',
  );
  expect(prefs.tree).toBe('cinder');
  expect(prefs.universe).toBe('plain');
  expect(prefs.reducedMotion).toBe(false);
  expect(ownSky({ tab: 'factories', factoryId: 'example' }, prefs)).toBe(false);
  expect(ownSky({ tab: 'universe', scale: 'galaxy', machineId: 'a' }, prefs)).toBe(false);
  expect(ownSky({ tab: 'universe', scale: 'system', machineId: 'a', systemId: 'b' }, prefs)).toBe(
    true,
  );
  expect(readBackgrounds('{')).toEqual(readBackgrounds(null));
});

test('late load preserves edits, batches writes, and retains failed fields for retry', async () => {
  let run = Promise.resolve();
  const cx = {
    notify() {},
    spawn(body: (task: unknown) => Promise<void>) {
      run = body(cx);
    },
  };
  let off = false;
  let saved = readBackgrounds('{"events":"plain"}');
  let calls = 0;
  const state = new BackgroundSettings(
    (value) => {
      off = value;
    },
    async (patch) => {
      await Promise.resolve();
      if (++calls === 2) throw new Error('unavailable');
      saved = { ...saved, ...patch };
      return saved;
    },
  );
  state.update({}, cx);
  state.update({ settings: 'plain' }, cx);
  state.update({ settings: 'cygnus', reducedMotion: true }, cx);
  await run;
  expect(off).toBe(true);
  expect(state.failed).toBe(true);
  expect(state.value.events).toBe('plain');
  state.update({}, cx);
  await run;
  expect(state.failed).toBe(false);
  expect(saved.settings).toBe('cygnus');
  expect(saved.reducedMotion).toBe(true);
  expect(calls).toBe(3);
});
