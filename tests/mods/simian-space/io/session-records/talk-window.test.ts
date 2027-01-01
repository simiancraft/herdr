import { expect, test } from 'bun:test';
import type { ParsedPidUsageRecord } from '../../../../../src/mods/simian-space/io/session-records/usage-parse.ts';
import type { HistoryDayRecord } from '../../../../../src/mods/simian-space/model/history/types.ts';
import { importMod, installKitStandin } from '../../kit-standin.ts';

await installKitStandin();
const { SessionTalkWindow } = await importMod<
  typeof import('../../../../../src/mods/simian-space/io/session-records/talk-window.ts')
>('io/session-records/talk-window.ts');

const NOON = new Date(2026, 5, 15, 12).getTime();

test('messages that could not be saved go with the next save, once', async () => {
  const talks = new SessionTalkWindow();
  const saves: (readonly number[])[] = [];
  const answers: (() => Promise<{ saved: boolean }>)[] = [
    () => Promise.resolve({ saved: false }),
    () => Promise.reject(new Error('no folder')),
  ];
  const poll = (...messages: number[]) => {
    const record = {
      recentTalks: messages.map((atMs) => ({ atMs, rawSender: 't2' })),
    } as unknown as ParsedPidUsageRecord;
    return talks.applyPolledBucket(
      new Map([[7, ['t1']]]),
      new Map([[7, record]]),
      ['t1'],
      new Map(),
      new Map(),
      NOON,
      (day: HistoryDayRecord) => {
        saves.push((day.talks ?? []).map((talk) => talk.atMs - NOON));
        return answers.shift()?.() ?? Promise.resolve({ saved: true });
      },
      false,
      () => false,
    );
  };
  await poll(NOON - 9);
  await poll(NOON - 9, NOON - 5);
  await poll(NOON - 9, NOON - 5);
  await poll(NOON - 9, NOON - 5);
  expect(saves).toEqual([[-9], [-9, -5], [-9, -5]]);
});
