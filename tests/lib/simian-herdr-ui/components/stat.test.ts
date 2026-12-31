import { describe, expect, test } from 'bun:test';
import type {
  StatComparison,
  StatPrimitiveInstance,
  StatRenderOptions,
  StatTone,
} from '../../../../src/lib/simian-herdr-ui/components/stat/stat.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderStat, statPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/stat/stat.ts'
);
const { STAT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/stat/scene.ts'
);
const { attrOfNode, collectNodeText, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const BASE = {
  id: 'st',
  label: 'Orders this week',
  value: 26,
  unit: 'orders',
  missingLabel: 'No week has ended yet.',
  note: 'Median 18',
} as const;
const MORE: StatComparison = { text: '8 more than usual', tone: 'better' };

function read(options: Partial<StatRenderOptions>) {
  const view = mountKit((ctx) => renderStat(ctx, { ...BASE, ...options }));
  const root = view.root();
  view.dispose();
  return {
    root,
    texts: collectNodeText(root),
    name: attrOfNode(findNodeById(root, 'st') ?? root, 'aria-label'),
  };
}

describe('components/stat', () => {
  test('shows the number with its unit, comparison, and note, and says them as one label', () => {
    const { texts, name } = read({ comparison: MORE });
    expect([...texts].sort()).toEqual(['26', '8 more than usual', 'Median 18', 'orders', '✓']);
    expect(name).toBe('Orders this week: 26 orders, 8 more than usual, better, Median 18');
  });

  test('the tone never rests on color alone', () => {
    const marks = (['better', 'worse', 'neutral'] as const satisfies readonly StatTone[]).map(
      (tone) => {
        const { root, name } = read({ comparison: { text: 'Different', tone } });
        const mark = findNodeById(root, 'st-mark');
        return [mark === null ? '' : collectNodeText(mark).join(''), name?.split(', ')[2]];
      },
    );
    expect(marks).toEqual([
      ['✓', 'better'],
      ['!', 'worse'],
      ['', 'Median 18'],
    ]);
  });

  test('a number that is not known shows its sentence, with no number, unit, or comparison', () => {
    for (const value of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { texts, name } = read({ value, comparison: MORE });
      expect(texts).toEqual(['No week has ended yet.', 'Median 18']);
      expect(name).toBe('Orders this week: No week has ended yet, Median 18');
    }
  });

  test('zero is a number like any other', () => {
    const { texts } = read({ value: 0, note: undefined });
    expect(texts).toEqual(['0', 'orders']);
    const instance: StatPrimitiveInstance = statPrimitive.create({ ...BASE, value: 0 });
    expect(instance.api.isMissing()).toBe(false);
  });

  test('writes the number with at most two decimals, or as the caller wants', () => {
    expect(read({ value: 21.456 }).texts[0]).toBe('21.46');
    expect(read({ value: 1500, formatValue: (value) => `${value / 1000}k` }).texts[0]).toBe('1.5k');
  });

  test('every scene renders without a doubled id', () => {
    for (const scene of STAT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
