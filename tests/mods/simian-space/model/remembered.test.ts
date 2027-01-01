import { expect, test } from 'bun:test';
import { remembered } from '../../../../src/mods/simian-space/model/remembered.ts';

test('works a value out once for each object, also when it is null', () => {
  const asked: string[] = [];
  const firstOf = remembered((words: readonly string[]) => {
    asked.push(words.join(' '));
    return words[0] ?? null;
  });
  const some = ['one', 'two'];
  const none: string[] = [];

  expect([firstOf(some), firstOf(some), firstOf(['one', 'two'])]).toEqual(['one', 'one', 'one']);
  expect([firstOf(none), firstOf(none)]).toEqual([null, null]);
  expect(asked).toEqual(['one two', 'one two', '']);
});
