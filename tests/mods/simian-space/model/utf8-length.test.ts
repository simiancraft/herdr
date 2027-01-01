import { expect, test } from 'bun:test';
import { utf8ByteLength } from '../../../../src/mods/simian-space/model/utf8-length.ts';

test('counts one to four bytes for a character', () => {
  expect(utf8ByteLength('abc')).toBe(3);
  expect(utf8ByteLength('é')).toBe(2);
  expect(utf8ByteLength('◆')).toBe(3);
  expect(utf8ByteLength('🟢')).toBe(4);
});

test('agrees with the real encoder, also for half of a pair', () => {
  const encoder = new TextEncoder();
  for (const text of ['', 'a é ◆ 🟢', '\ud83d', '\ud83dx', '\udfe2\ud83d', '\ud83d\ud83d\udfe2']) {
    expect(utf8ByteLength(text)).toBe(encoder.encode(text).length);
  }
});
