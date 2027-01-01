import { describe, expect, test } from 'bun:test';
import type {
  MomentRow,
  MomentRowsRenderOptions,
  RowMoment,
} from '../../../../src/lib/simian-herdr-ui/components/moment-rows/moment-rows.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, runInHostRender, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { momentRowsHeight, momentRowsPrimitive, renderMomentRows } = await import(
  '../../../../src/lib/simian-herdr-ui/components/moment-rows/moment-rows.ts'
);
const { MOMENT_ROWS_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/moment-rows/scene.ts'
);
const { createKitHost } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { attrOfNode, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const moment = (id: string, x: number): RowMoment => ({ id, x });
const LOOK = { mark: 'circle', color: '#69a7ff' } as const;
const ROWS: readonly MomentRow[] = [
  { id: 'top', label: 'Top', ...LOOK, moments: [moment('a', 10), moment('b', 50)] },
  {
    id: 'low',
    label: 'Low',
    ...LOOK,
    mark: 'square',
    moments: [moment('c', 50), moment('far', 130)],
  },
];
const BASE = {
  label: 'What happened',
  domain: { min: 0, max: 100 },
  ticks: [
    { value: 0, label: '0' },
    { value: 50, label: '50' },
    { value: 100, label: 'Now' },
  ],
  rows: ROWS,
  sides: { left: 40, right: 60 },
  width: 500,
} as const;

function create(options: Partial<MomentRowsRenderOptions> = {}) {
  return momentRowsPrimitive.create({ ...BASE, id: 'mr', ...options });
}

describe('components/moment-rows', () => {
  test('marks stand on the axis of the charts above, and none outside it', () => {
    const plot = create().api.getPlot();
    expect(plot).toMatchObject({ left: 40, length: 400, height: momentRowsHeight(2) });
    expect(plot.marks.map(({ id, px }) => [id, px])).toEqual([
      ['a', 80],
      ['b', 240],
      ['c', 240],
    ]);
    const [top, , low] = plot.marks;
    expect((low?.py ?? 0) - (top?.py ?? 0)).toBe(38);
  });

  test('moments at one place are one mark with a count, and no mark is moved from its place', () => {
    const marksOf = (moments: readonly RowMoment[], width = 500) =>
      create({ width, rows: [{ id: 'one', label: 'One', ...LOOK, moments }] })
        .api.getPlot()
        .marks.map(({ px, count, countPx }) => [px, count, countPx]);
    expect(marksOf([moment('a', 10), moment('b', 10), moment('c', 11)])).toEqual([
      [80, 2, null],
      [84, 1, 92],
    ]);
    expect(marksOf([moment('a', 10), moment('b', 10), moment('c', 20)])).toEqual([
      [80, 2, 88],
      [120, 1, 128],
    ]);
  });

  test('ten moments at the right end stay there, with a count inside the picture', () => {
    const ten = Array.from({ length: 10 }, (_unused, at) => moment(`m${at}`, 100));
    const rows = [{ id: 'one', label: 'One', ...LOOK, moments: ten }];
    for (const right of [0, 8, 16, 60]) {
      const options = { ...BASE, id: 'mr-end', width: 290, sides: { left: 26, right }, rows };
      const instance = momentRowsPrimitive.create(options);
      const { marks } = instance.api.getPlot();
      expect(marks.map(({ px, count }) => [px, count])).toEqual([[290 - right, 10]]);
      const view = mountKit((ctx) => renderMomentRows(ctx, { ...options, instance }));
      try {
        const count = findNodeById(view.root(), 'mr-end-count-m0') as unknown as RecordedNode;
        const left = Number(count.calls.find(({ method }) => method === 'left')?.args[0]);
        // Two digits; without any side at all, half of them stand beside the end of the axis.
        expect(left + 14).toBeLessThanOrEqual(290 + (right === 0 ? 7 : 0));
      } finally {
        view.dispose();
      }
    }
  });

  test('the keys read the places of the caller, or the moments themselves', () => {
    const read = (stops?: readonly number[]): (number | null)[] => {
      const seen: (number | null)[] = [];
      const { api } = create({ stops, onReadingChange: (x) => seen.push(x) });
      api.readFirst();
      api.stepReading(1);
      api.readLast();
      api.clearReading();
      return seen;
    };
    expect(read()).toEqual([10, 50, null]);
    expect(read([5, 25, 95, 120])).toEqual([5, 25, 95, null]);
  });

  test('the region says how many marks it shows, and what is at the place being read', () => {
    const all: MomentRowsRenderOptions = {
      ...BASE,
      id: 'mr-says',
      formatReading: (x) => `At ${x}`,
    };
    const instance = momentRowsPrimitive.create(all);
    const view = mountKit((ctx) => renderMomentRows(ctx, { ...all, instance }));
    try {
      const words = (): string => {
        const node = findNodeById(view.root(), 'mr-says-plot');
        return node === null ? '' : String(attrOfNode(node, 'aria-label'));
      };
      expect(words()).toContain('3 marks');
      view.focus('mr-says-plot');
      view.pressKey('ArrowRight');
      expect(words()).toContain('At 10');
      view.pressKey('Escape');
      expect(words()).not.toContain('At 10');
    } finally {
      view.dispose();
    }
  });

  test('a place held by the caller is drawn, and each move asks for a new drawing', () => {
    const held: { x: number | null } = { x: null };
    const host = createKitHost();
    const draw = (): RecordedNode =>
      runInHostRender(() =>
        renderMomentRows(
          { host, tokens: simianSpaceTokens(), skin: SIMIAN_SPACE_SKIN, reducedMotion: true },
          {
            ...BASE,
            id: 'mr-held',
            activeX: held.x,
            onReadingChange: (x) => {
              held.x = x;
            },
          },
        ),
      ) as unknown as RecordedNode;
    let asked = 0;
    const cx = { ...makeFakeContext(), notify: () => (asked += 1) };
    const move = (x: number): void => {
      const plot = findNodeById(draw(), 'mr-held-plot') as unknown as RecordedNode;
      const handler = plot.calls.find(({ method }) => method === 'on_mouse_move')?.args.at(-1) as
        | ((event: unknown, cx: unknown) => void)
        | undefined;
      handler?.({ position: { x, y: 5 }, local_position: { x, y: 5 }, modifiers: {} }, cx);
    };
    expect(findNodeById(draw(), 'mr-held-guide')).toBeNull();
    move(90);
    expect(held.x).toBe(10);
    expect(asked).toBe(1);
    expect(findNodeById(draw(), 'mr-held-guide')).not.toBeNull();
    move(91);
    expect(asked).toBe(1);
    move(230);
    expect(held.x).toBe(50);
    held.x = null;
    expect(findNodeById(draw(), 'mr-held-guide')).toBeNull();
    host.dispose();
  });

  test('every scene renders without a doubled id', () => {
    for (const scene of MOMENT_ROWS_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
