import { describe, expect, test } from 'bun:test';
import {
  type MachineIds,
  NO_MACHINE_IDS,
  parseMachineNames,
  parseOwnId,
  sameMachineIds,
  withSendersHere,
} from '../../../../../src/mods/simian-space/model/live/machine-ids.ts';

const HERE = '0123456789abcdef0123456789abcdef';
const COMET = 'aaaabbbbccccddddaaaabbbbccccdddd';
const OTHER = '99998888777766669999888877776666';
const IDS: MachineIds = { own: HERE, names: new Map([[COMET, 'comet']]) };

const senders = (from: readonly (string | null)[], ids = IDS) =>
  withSendersHere(
    from.map((one, at) => ({ atMs: at, from: one, to: 'comet/t9' })),
    ids,
  ).map((talk) => talk.from);

describe('model/live/machine-ids', () => {
  test('a sender has the address it has here, whichever machine received the message', () => {
    expect(senders([`${COMET}/t3`, `${HERE}/t5`])).toEqual(['comet/t3', 't5']);
  });

  test('names, agents of this computer, and unknown senders stay as they are', () => {
    const from = ['t5', 'comet/t3', 'harbor/t3', null];
    expect(senders(from)).toEqual(from);
    expect(senders(from, NO_MACHINE_IDS)).toEqual(from);
  });

  test('an ID that no machine has is cut short, also before Herdr answered', () => {
    expect(senders([`${OTHER}/t3`])).toEqual(['99998888/t3']);
    expect(senders([`${COMET}/t3`, `${HERE}/t5`], NO_MACHINE_IDS)).toEqual([
      'aaaabbbb/t3',
      '01234567/t5',
    ]);
  });

  test('nothing else of a message changes, and one that stays is the same object', () => {
    const talks = [
      { atMs: 7, from: `${COMET}/t3`, to: 't1' },
      { atMs: 8, from: 't2', to: 't1' },
    ];
    const [crossed, near] = withSendersHere(talks, IDS);
    expect(crossed).toEqual({ atMs: 7, from: 'comet/t3', to: 't1' });
    expect(near).toBe(talks[1] as (typeof talks)[1]);
  });

  test('reads what Herdr prints, also of a machine that is away', () => {
    expect(parseOwnId(`{"core":{"id":"${HERE}","name":"here"},"live":4}`)).toBe(HERE);
    const list = {
      machines: [
        { id: COMET, name: 'comet', state: 'unreachable' },
        { id: null, name: 'never reached' },
        'nothing',
      ],
    };
    expect([...(parseMachineNames(JSON.stringify(list)) ?? [])]).toEqual([[COMET, 'comet']]);
  });

  test('two machines of one name stay unnamed', () => {
    const machines = [COMET, OTHER, HERE].map((id) => ({ id, name: 'comet' }));
    const names = parseMachineNames(
      JSON.stringify({ machines: [...machines, { id: 'x1', name: 'b' }] }),
    );
    expect([...(names ?? [])]).toEqual([['x1', 'b']]);
  });

  test.each(['', 'no such command', '[]', '{"machines":{}}', '{"core":"x"}', '{"core":{"id":7}}'])(
    'another form says nothing: %p',
    (text) => {
      expect(parseOwnId(text)).toBeNull();
      expect(parseMachineNames(text)).toBeNull();
    },
  );

  test('a new name is a change, the same names in new objects are none', () => {
    expect(sameMachineIds(IDS, { own: HERE, names: new Map(IDS.names) })).toBe(true);
    expect(sameMachineIds(IDS, { own: HERE, names: new Map([[COMET, 'comet2']]) })).toBe(false);
    expect(sameMachineIds(IDS, { ...IDS, own: null })).toBe(false);
  });
});
