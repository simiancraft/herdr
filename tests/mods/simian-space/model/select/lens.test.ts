import { describe, expect, test } from 'bun:test';
import {
  askLens,
  KeptLens,
  type LensQuestion,
  lensNumber,
  lensQuestion,
  lensWords,
} from '../../../../../src/mods/simian-space/model/select/lens.ts';
import type { Body, Machine } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody } from './fixtures.ts';

const NOBODY_AWAY = { machineById: new Map<string, Machine>(), peersBySystem: new Map() };

const NOW = Date.UTC(2026, 0, 15, 12);

const full = (id: string, percent: number | null): Body =>
  makeBody({
    id,
    address: id,
    contextUsed: percent,
    contextCapacity: percent === null ? null : 100,
  });

const busy = (id: string, perMin: number, rest: Partial<NonNullable<Body['rates']>> = {}): Body =>
  makeBody({
    id,
    address: id,
    rates: {
      readPerMin: perMin,
      readCachedPerMin: 0,
      writtenPerMin: 0,
      rateCovered: true,
      ...rest,
    },
  });

const ask = (question: LensQuestion, bodies: readonly Body[], before?: ReadonlySet<string>) =>
  askLens(question, bodies, NOBODY_AWAY, NOW, before);

describe('a question asked of the whole map', () => {
  test('the first five stand out with their number, and who did not say is counted', () => {
    const bodies = [10, 93, 71, 20, 88.9, 64, 50].map((percent, at) => full(`p${at}`, percent));
    const lens = ask('context', [...bodies, full('x', null), full('y', null)]);
    expect([...lens.answers]).toEqual([
      ['p1', '93%'],
      ['p4', '88%'],
      ['p2', '71%'],
      ['p5', '64%'],
      ['p6', '50%'],
    ]);
    expect(lens.unknown).toBe(2);
    expect(lensWords(lens)).toEqual({
      title: 'Five fullest contexts',
      meaning: 'Number · context in use',
      unknown: '2 not known',
    });
  });

  test('the title counts them, as nothing is sorted on the map', () => {
    const title = (question: LensQuestion, percents: readonly number[]) =>
      lensWords(
        ask(
          question,
          percents.map((percent, at) =>
            question === 'context' ? full(`p${at}`, percent) : busy(`p${at}`, percent),
          ),
        ),
      ).title;
    expect(title('context', [10, 20])).toBe('Two fullest contexts');
    expect(title('context', [10])).toBe('Fullest context');
    expect(title('context', [])).toBe('Fullest contexts');
    expect(title('consumption', [1, 2, 3, 4, 5, 6])).toBe('Five largest users');
    expect(title('consumption', [1])).toBe('Largest user');
  });

  test('equal ones come in the order of their ids, in whatever order they are given', () => {
    const bodies = ['f', 'b', 'd', 'a', 'e', 'c', 'g'].map((id) => full(id, 40));
    const first = [...ask('context', bodies).answers.keys()];
    expect(first).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect([...ask('context', bodies.toReversed()).answers.keys()]).toEqual(first);
  });

  test('tokens are told as a lower bound where a part was not seen', () => {
    const lens = ask('consumption', [
      busy('a', 20_000),
      busy('b', 1_500, { rateCovered: false }),
      busy('c', 900, { writtenPerMin: null }),
      busy('d', 5),
    ]);
    expect([...lens.answers]).toEqual([
      ['a', '20k'],
      ['b', '≥1.5k'],
      ['c', '≥900'],
      ['d', '5'],
    ]);
  });

  test('the unit stands beside the number, but not in a narrow window, where the legend names it', () => {
    const kept = new KeptLens();
    const snapshot = { bodies: [full('a', 50), busy('b', 183_000)] };
    const unit = (question: LensQuestion, isNarrow: boolean) =>
      kept.ask(question, snapshot, NOBODY_AWAY, NOW, null, isNarrow)?.unit;
    expect(unit('consumption', false)).toBe('/min');
    // The same snapshot, in a window that was made narrow.
    expect(unit('consumption', true)).toBe('');
    expect(unit('consumption', false)).toBe('/min');
    expect(unit('context', false)).toBe('');
    expect(lensNumber('consumption', '183k')).toBe('183k/min');
    expect(lensNumber('context', '50%')).toBe('50%');
    expect(lensWords(ask('consumption', [busy('b', 1)])).meaning).toContain('per minute');
  });

  test('a seen zero is known and no answer; when nobody has more, the words say so', () => {
    const lens = ask('consumption', [busy('a', 0), makeBody({ id: 'b', address: 'b' })]);
    expect(lens.answers.size).toBe(0);
    expect(lens.unknown).toBe(1);
    expect(lensWords(lens).meaning).toBe('Nobody uses tokens now');
    expect(lensWords(ask('context', [full('a', 0)]))).toMatchObject({
      meaning: 'Every context is empty',
      unknown: null,
    });
  });

  test('the number of an unavailable machine is from before, so it is not known', () => {
    const away = { id: 'mach-a', connection: 'unavailable' } as Machine;
    const bodies = [
      makeBody({ ...full('a', 90), machineId: 'mach-a' }),
      makeBody({ ...full('b', 30), machineId: 'mach-b' }),
    ];
    const lens = askLens('context', bodies, { machineById: new Map([['mach-a', away]]) }, NOW);
    expect([...lens.answers.keys()]).toEqual(['b']);
    expect(lens.unknown).toBe(1);
  });
});

describe('the fifth and the sixth', () => {
  const four = ['a', 'b', 'c', 'd'];
  const fifth = (lens: { answers: ReadonlyMap<string, string> }) =>
    [...lens.answers.keys()].filter((id) => !four.includes(id));

  test('do not take turns while their numbers go up and down by a little', () => {
    const kept = new KeptLens();
    const round = (five: number, six: number) => {
      const bodies = [...four.map((id) => full(id, 90)), full('five', five), full('six', six)];
      const lens = kept.ask('context', { bodies }, NOBODY_AWAY, NOW);
      if (!lens) throw new Error('Expected an answer');
      return fifth(lens);
    };
    expect(round(50, 49)).toEqual(['five']);
    for (const [five, six] of [
      [50, 51],
      [49, 50.9],
      [51, 50],
      [50, 51.5],
    ] as const)
      expect(round(five, six)).toEqual(['five']);
    // Clearly ahead, the sixth takes the place, and then holds it in the same way.
    expect(round(50, 53)).toEqual(['six']);
    expect(round(53, 52)).toEqual(['six']);
    expect(round(55, 52)).toEqual(['five']);
  });

  test('for tokens a tenth more is needed', () => {
    const held = new Set([...four, 'five']);
    const with6 = (rate: number) => [
      ...four.map((id) => busy(id, 9_000)),
      busy('five', 1_000),
      busy('six', rate),
    ];
    expect(fifth(ask('consumption', with6(1_090), held))).toEqual(['five']);
    expect(fifth(ask('consumption', with6(1_110), held))).toEqual(['six']);
    expect(fifth(ask('consumption', with6(1_010)))).toEqual(['six']);
  });

  test('a new question starts without the places of the last one', () => {
    const kept = new KeptLens();
    const bodies = (five: number, six: number) => ({
      bodies: [...four.map((id) => full(id, 90)), full('five', five), full('six', six)],
    });
    kept.ask('context', bodies(50, 49), NOBODY_AWAY, NOW);
    kept.ask(null, bodies(50, 49), NOBODY_AWAY, NOW);
    const lens = kept.ask('context', bodies(50, 51), NOBODY_AWAY, NOW);
    expect(lens && fifth(lens)).toEqual(['six']);
  });
});

test('one snapshot is asked once, and the answers stay one object until they change', () => {
  const kept = new KeptLens();
  let reads = 0;
  const snapshot = (percent: number) => ({
    get bodies() {
      reads++;
      return [full('a', percent), full('b', null)];
    },
  });
  const first = snapshot(40);
  const lens = kept.ask('context', first, NOBODY_AWAY, NOW);
  for (let frame = 0; frame < 100; frame++)
    expect(kept.ask('context', first, NOBODY_AWAY, NOW)).toBe(lens);
  expect(reads).toBe(1);
  expect(kept.ask('context', snapshot(40.4), NOBODY_AWAY, NOW)).toBe(lens);
  expect(kept.ask('context', snapshot(42), NOBODY_AWAY, NOW)).not.toBe(lens);
  expect(kept.ask('consumption', snapshot(42), NOBODY_AWAY, NOW)?.question).toBe('consumption');
});

test('a system is asked about its own planets, and keeps no places of another one', () => {
  const kept = new KeptLens();
  const planets = (percent: number) =>
    ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => full(id, id === 'f' ? percent : 50));
  const snapshot = { bodies: [full('elsewhere', 99)] };
  const index = {
    machineById: new Map<string, Machine>(),
    peersBySystem: new Map([
      ['one', planets(51)],
      ['two', planets(49)],
    ]),
  };
  const ids = (systemId: string | null) => [
    ...(kept.ask('context', snapshot, index, NOW, systemId)?.answers.keys() ?? []),
  ];
  expect(ids('one')).toEqual(['f', 'a', 'b', 'c', 'd']);
  expect(ids('two')).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(ids(null)).toEqual(['elsewhere']);
});

describe('who needs a person', () => {
  const MINUTE = 60_000;
  const state = (id: string, status: Body['status'], minutes: number | null) =>
    makeBody({
      id,
      address: id,
      status,
      sinceMs: minutes === null ? null : NOW - minutes * MINUTE,
      sinceSource: minutes === null ? null : 'agent',
    });

  test('who waits comes before who failed, the longest first, and the others are known to be well', () => {
    const lens = ask('attention', [
      state('works', 'working', 300),
      state('failed-long', 'error', 200),
      state('waits', 'blocked', 2),
      state('failed', 'error', 10),
      state('waits-long', 'blocked', 75),
      state('done', 'done', 5),
      state('silent', 'unknown', 5),
    ]);
    expect([...lens.answers]).toEqual([
      ['waits-long', '1h'],
      ['waits', '2m'],
      ['failed-long', '3h'],
      ['failed', '10m'],
    ]);
    expect([lens.unit, lens.unknown]).toEqual(['', 1]);
    expect(lensWords(lens)).toEqual({
      title: 'Four who need you first',
      meaning: 'Number · waiting for so long, or failed so long ago; who waits comes first',
      unknown: '1 not known',
    });
  });

  test('a time that is not known is no zero, and its agent still stands out before who failed', () => {
    const { answers } = ask('attention', [state('b', 'error', 9), state('a', 'blocked', null)]);
    expect([...answers]).toEqual([
      ['a', '–'],
      ['b', '9m'],
    ]);
    expect(lensNumber('attention', '–')).toBe('time not known');
    expect(lensNumber('attention', '9m')).toBe('9m');
  });

  test('says so where nobody does, and names one alone', () => {
    const title = (bodies: readonly Body[]) => lensWords(ask('attention', bodies));
    expect(title([state('a', 'working', 1)])).toMatchObject({
      title: 'Needs you',
      meaning: 'Nobody needs you',
    });
    expect(title([state('a', 'blocked', 1)]).title).toBe('One who needs you');
  });

  test('the time goes on without a new snapshot, and the answers stay one object until a word changes', () => {
    const kept = new KeptLens();
    const snapshot = { bodies: [state('a', 'blocked', 2)] };
    const at = (seconds: number) =>
      kept.ask('attention', snapshot, NOBODY_AWAY, NOW + seconds * 1000);
    const first = at(0);
    expect(at(0.5)).toBe(first);
    expect(at(30)).toBe(first);
    expect(at(60)?.answers.get('a')).toBe('3m');
  });

  test('is a question to the map alone', () => {
    expect(lensQuestion('attention', true)).toBe('attention');
    expect(lensQuestion('attention', false)).toBeNull();
    expect(lensQuestion('context', false)).toBe('context');
    expect(lensQuestion('activity', true)).toBeNull();
  });
});
