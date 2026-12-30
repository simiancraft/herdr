import { describe, expect, test } from 'bun:test';
import { coreNames, targetText } from '../../../src/mods/sheet-pane-address/target.ts';

const machines = [
  { name: 'vps', host: 'vps' },
  { name: 'desk', host: 'studio-desktop' },
];

describe('targetText', () => {
  test('a terminal here carries the name this core answers to', () => {
    expect(targetText({ terminal: 't7', title: 'review', self: 'laptop', machines })).toBe(
      'hc terminal laptop/t7 ("review")',
    );
  });

  test('a machine whose alias is its own name needs no host', () => {
    expect(targetText({ terminal: 'vps/t7', title: 'review', self: 'laptop', machines })).toBe(
      'hc terminal vps/t7 ("review")',
    );
  });

  test('a machine known here by another name also gives its own', () => {
    expect(targetText({ terminal: 'desk/t7', title: 'review', self: 'laptop', machines })).toBe(
      'hc terminal desk/t7 ("review"; host studio-desktop)',
    );
  });

  test('without names or a title it is the address as shown', () => {
    expect(targetText({ terminal: 't7', title: null, self: null })).toBe('hc terminal t7');
    expect(targetText({ terminal: 't7', title: 't7', self: null })).toBe('hc terminal t7');
  });

  test('a title cannot break the line, close the quote, or run on', () => {
    const text = targetText({
      terminal: 't7',
      title: `a"b\r\nc\u001b\u2028d\u202e ${'x'.repeat(200)}`,
      self: 'laptop',
    });
    expect(text).toStartWith(`hc terminal laptop/t7 ("a'b c d xxx`);
    expect(text).toEndWith('…")');
    expect(text.length).toBeLessThan(90);
  });
});

describe('coreNames', () => {
  const answer = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });

  test("reads this core's name and the machines it knows", async () => {
    const hc = async ([first]: string[]) =>
      answer(first === 'server' ? { core: { name: 'laptop' } } : { machines });
    expect(await coreNames(hc)).toEqual({ self: 'laptop', machines });
  });

  test('takes only the names from an answer of another shape', async () => {
    const odd = [{ name: 'vps' }, { host: 'nameless' }, null, 'text', { name: 7 }];
    const hc = async ([first]: string[]) =>
      answer(first === 'server' ? { core: 'laptop' } : { machines: odd });
    expect(await coreNames(hc)).toEqual({ self: null, machines: [{ name: 'vps', host: null }] });
    expect(await coreNames(async () => answer({ machines: 'none' }))).toEqual({
      self: null,
      machines: [],
    });
  });

  test('leaves out what hc cannot answer', async () => {
    const none = { self: null, machines: [] };
    expect(await coreNames(async () => ({ code: 1, stdout: '', stderr: 'no' }))).toEqual(none);
    expect(await coreNames(async () => ({ code: 0, stdout: 'not json', stderr: '' }))).toEqual(
      none,
    );
    expect(await coreNames(() => Promise.reject(new Error('missing')))).toEqual(none);
  });
});
