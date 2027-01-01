import { expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { wayInto } from '../../../../../src/mods/simian-space/model/nav/way-in.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';

const snapshot = buildDemoSnapshot(1_760_000_000_000);
const index = indexSnapshot(snapshot);

test('a listed sun and a connected machine have a way in, and nothing else has', () => {
  expect(wayInto({ kind: 'system', systemId: 'sys-nav' }, index)).toMatchObject({
    label: 'Solar system',
    tooltip: 'Open solar system',
    action: { type: 'zoom-system', systemId: 'sys-nav' },
  });
  expect(wayInto({ kind: 'system', systemId: 'sys-gone' }, index)).toBeNull();
  for (const { id, connection } of snapshot.machines) {
    const way = wayInto({ kind: 'machine', machineId: id }, index);
    if (connection === 'connected')
      expect(way?.action).toEqual({ type: 'zoom-machine', machineId: id });
    else expect(way).toBeNull();
  }
  expect(snapshot.machines.some(({ connection }) => connection !== 'connected')).toBe(true);
  expect(wayInto({ kind: 'body', bodyId: 'planet-arch' }, index)).toBeNull();
  expect(wayInto({ kind: 'none' }, index)).toBeNull();
});
