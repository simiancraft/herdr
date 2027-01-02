import { describe, expect, test } from 'bun:test';
import type { FactoryLoaderHost } from '../../../../src/mods/simian-space/io/async-host.ts';
import { MachineIdReader } from '../../../../src/mods/simian-space/io/machine-ids.ts';
import type { RawMachine } from '../../../../src/mods/simian-space/model/types.ts';

const HERE = '0123456789abcdef0123456789abcdef';
const COMET = 'aaaabbbbccccddddaaaabbbbccccdddd';
const LOCAL: RawMachine = { name: null, layout: 'ready' };
const away = (name: string, layout: RawMachine['layout'] = 'ready'): RawMachine => ({
  name,
  layout,
});
const ok = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value) });
type Answer = { readonly code: number; readonly stdout: string };

function reader(answer: (args: string) => Answer | Promise<Answer>) {
  const asked: string[] = [];
  const runs: Promise<void>[] = [];
  const clock = { nowMs: 0 };
  const host: FactoryLoaderHost = {
    spawn: (run) => {
      runs.push(run(host));
      return { cancel: () => {} };
    },
    notify: () => {
      throw new Error('the watch asks the window to draw, not the read');
    },
  };
  const ids = new MachineIdReader({
    hc: async (args) => {
      asked.push(args.join(' '));
      return await answer(args.join(' '));
    },
    now: () => clock.nowMs,
  });
  const look = async (...machines: readonly RawMachine[]) => {
    ids.maybeRead([LOCAL, ...machines], host);
    await Promise.all(runs);
  };
  return { ids, asked, clock, host, look };
}

const named = (name: string) => (args: string) =>
  args.startsWith('machine') ? ok({ machines: [{ id: COMET, name }] }) : ok({ core: { id: HERE } });

describe('io/machine-ids', () => {
  test('one computer alone asks nothing', async () => {
    const { asked, look } = reader(named('comet'));
    await look();
    expect(asked).toEqual([]);
  });

  test('asks once, and again when the list of machines changes', async () => {
    let name = 'comet';
    const { ids, asked, clock, look } = reader((args) => named(name)(args));
    await look(away('comet', 'loading'));
    expect(ids.ids).toEqual({ own: HERE, names: new Map([[COMET, 'comet']]) });
    expect([ids.consumeNews(), ids.consumeNews()]).toEqual([true, false]);
    clock.nowMs = 86_400_000;
    await look(away('comet', 'loading'));
    expect(asked).toHaveLength(2);
    const before = ids.ids;
    await look(away('comet'));
    expect(asked).toHaveLength(4);
    expect(ids.ids).toBe(before);
    expect(ids.consumeNews()).toBe(false);
    // Another name alone is a change of the list, with the same number of machines in the same state.
    name = 'harbor';
    await look(away('harbor'));
    expect([...ids.ids.names]).toEqual([[COMET, 'harbor']]);
  });

  test('without an answer everything stays as it was, and five minutes later it asks again', async () => {
    let isBroken = false;
    const { ids, asked, clock, look } = reader((args) => {
      if (!isBroken) return named('comet')(args);
      if (args.startsWith('machine')) throw new Error('no such program');
      return { code: 2, stdout: '{"error":{}}' };
    });
    await look(away('comet'));
    const known = ids.ids;
    isBroken = true;
    await look(away('comet'), away('harbor'));
    expect(ids.ids).toBe(known);
    const count = asked.length;
    clock.nowMs += 299_999;
    await look(away('comet'), away('harbor'));
    expect(asked).toHaveLength(count);
    clock.nowMs += 1;
    await look(away('comet'), away('harbor'));
    expect(asked).toHaveLength(count + 2);
  });

  test('a question that never ends holds up no later one, and a late answer counts no more', async () => {
    const late: ((answer: Answer) => void)[] = [];
    let isStuck = true;
    const { ids, asked, clock, host } = reader((args) =>
      isStuck ? new Promise((resolve) => late.push(resolve)) : named('comet')(args),
    );
    ids.maybeRead([LOCAL, away('comet')], host);
    await Bun.sleep(0);
    isStuck = false;
    clock.nowMs = 299_999;
    ids.maybeRead([LOCAL, away('comet')], host);
    expect(asked).toHaveLength(2);
    clock.nowMs += 1;
    ids.maybeRead([LOCAL, away('comet')], host);
    await Bun.sleep(0);
    expect(ids.ids.own).toBe(HERE);
    for (const answer of late) answer(ok({ core: { id: 'old' }, machines: [] }));
    await Bun.sleep(0);
    expect(ids.ids).toEqual({ own: HERE, names: new Map([[COMET, 'comet']]) });
  });
});
