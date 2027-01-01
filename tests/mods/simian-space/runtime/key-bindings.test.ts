import { expect, test } from 'bun:test';
import { bindKeysOnce } from '../../../../src/mods/simian-space/runtime/key-bindings.ts';

const tab = { keystroke: 'tab', action: 'x:next', context: 'X' };
const esc = { keystroke: 'escape', action: 'x:escape', context: 'X' };

test('keys are bound once per script engine, and again when a build brings other keys', () => {
  const bound: string[][] = [];
  const cx = {
    bind_keys: (bindings: readonly { readonly keystroke: string }[]) => {
      bound.push(bindings.map((binding) => binding.keystroke));
      return bindings.length;
    },
  };
  const engine = {};
  bindKeysOnce(engine, [tab], cx);
  bindKeysOnce(engine, [{ ...tab }], cx);
  expect(bound).toEqual([['tab']]);
  bindKeysOnce(engine, [tab, esc], cx);
  expect(bound).toEqual([['tab'], ['tab', 'escape']]);
  bindKeysOnce({}, [tab], cx);
  expect(bound).toHaveLength(3);
});
