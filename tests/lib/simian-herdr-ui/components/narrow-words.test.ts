import { expect, test } from 'bun:test';
import { findNodes } from '../../../drawn-tree.ts';
import {
  collectText,
  lastCallArg,
  type RecordedNode,
} from '../../../mods/simian-space/kit-standin.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderCheckbox } = await import(
  '../../../../src/lib/simian-herdr-ui/components/checkbox/checkbox.ts'
);
const { renderRadio } = await import(
  '../../../../src/lib/simian-herdr-ui/components/radio/radio.ts'
);
const { renderSwitch } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);

const WORDS = { label: 'Auto refresh', description: 'A line that is longer than a narrow card' };

for (const [name, mount] of [
  ['checkbox', () => mountKit((ctx) => renderCheckbox(ctx, { id: 'a', ...WORDS }))],
  ['switch', () => mountKit((ctx) => renderSwitch(ctx, { id: 'a', ...WORDS }))],
  [
    'radio',
    () => mountKit((ctx) => renderRadio(ctx, { id: 'a', items: [{ value: 'one', ...WORDS }] })),
  ],
] as const)
  test(`the words beside a ${name} break into lines where its place is narrow`, () => {
    const view = mount();
    try {
      const root = view.root() as unknown as RecordedNode;
      expect(root.calls.some(({ method }) => method === 'max_w_full')).toBe(true);
      const words = findNodes(root, (node) => node.childNodes.length === 2).at(-1);
      expect(words && collectText(words)).toEqual([WORDS.label, WORDS.description]);
      expect(words && lastCallArg(words, 'min_w')).toBe(0);
    } finally {
      view.dispose();
    }
  });
