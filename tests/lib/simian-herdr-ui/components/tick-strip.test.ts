import { describe, expect, test } from 'bun:test';
import type {
  TickStripApi,
  TickStripPrimitiveInstance,
  TickStripRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/tick-strip/tick-strip.ts';
import type { MountedTreeDriver } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { pointerOver } from '../pointer.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderTickStrip, tickStripPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tick-strip/tick-strip.ts'
);
const { TICK_STRIP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tick-strip/scene.ts'
);
const { attrOfNode, collectNodeText, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const MOMENTS = [
  { id: 'one', at: 10, label: 'First visit' },
  { id: 'two', at: 50, label: 'Second visit' },
  { id: 'three', at: 50.1, label: 'Third visit' },
  { id: 'four', at: 90, label: 'Fourth visit' },
] as const;

const BASE = {
  label: 'Visits',
  emptyLabel: 'Nobody came.',
  domain: { min: 0, max: 100 },
  moments: MOMENTS,
  width: 500,
} as const;

function need(view: MountedTreeDriver, id: string): RecordedNode {
  const node = findNodeById(view.root(), id);
  if (node === null) throw new Error(`${id} is not rendered`);
  return node as unknown as RecordedNode;
}

function mountStrip(id: string, options: Partial<TickStripRenderOptions>) {
  const all: TickStripRenderOptions = { ...BASE, ...options, id };
  const instance: TickStripPrimitiveInstance = tickStripPrimitive.create(all);
  const view = mountKit((ctx) => renderTickStrip(ctx, { ...all, instance }));
  const api: TickStripApi = instance.api;
  return {
    view,
    api,
    pointer: pointerOver(view, `${id}-strip`, need),
    xOf: (index: number): number => api.getPlot().ticks[index]?.x ?? Number.NaN,
    reading: (): string => {
      const node = findNodeById(view.root(), `${id}-reading`);
      return node === null ? '' : collectNodeText(node).join('');
    },
  };
}

describe('components/tick-strip', () => {
  test('names the moment below the pointer, or how many there are, and forgets it on leaving', () => {
    const { view, pointer, xOf, reading } = mountStrip('ts-read', {
      formatCount: (count) => `${count} visits`,
    });
    try {
      pointer.move(xOf(0) + 5, 12);
      expect(reading()).toBe('First visit');
      pointer.move(xOf(1), 12);
      expect(reading()).toBe('2 visits');
      pointer.move((xOf(0) + xOf(1)) / 2, 12);
      expect(reading()).toBe('');
      pointer.move(xOf(2), 12);
      pointer.leave();
      expect(reading()).toBe('');
      expect(findDuplicateIds(view.root())).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('a press reports every moment behind the tick, and nothing beside a tick', () => {
    const pressed: (readonly string[])[] = [];
    const { view, pointer, xOf } = mountStrip('ts-press', { onPress: (ids) => pressed.push(ids) });
    try {
      pointer.press((xOf(0) + xOf(1)) / 2, 12);
      expect(pressed).toEqual([]);
      pointer.press(xOf(1), 12);
      expect(pressed).toEqual([['two', 'three']]);
    } finally {
      view.dispose();
    }
  });

  test('the keyboard starts at the first tick, walks, and presses', () => {
    const pressed: (readonly string[])[] = [];
    const { view, reading } = mountStrip('ts-keys', { onPress: (ids) => pressed.push(ids) });
    try {
      view.tab();
      expect(reading()).toBe('First visit');
      view.pressKey('ArrowRight');
      expect(reading()).toBe('2 moments');
      expect(attrOfNode(need(view, 'ts-keys-strip'), 'aria-label')).toBe(
        'Visits, 4 moments, 2 moments',
      );
      view.pressKey('Enter');
      expect(pressed).toEqual([['two', 'three']]);
      view.pressKey('End');
      expect(reading()).toBe('Fourth visit');
      view.pressKey('ArrowRight');
      expect(reading()).toBe('Fourth visit');
      view.pressKey('Home');
      expect(reading()).toBe('First visit');
      view.pressKey('Escape');
      expect(reading()).toBe('');
    } finally {
      view.dispose();
    }
  });

  test('keeps the reading on the same moment when moments are added before it', () => {
    let moments: TickStripRenderOptions['moments'] = MOMENTS;
    const view = mountKit((ctx) => renderTickStrip(ctx, { ...BASE, id: 'ts-grow', moments }));
    const reading = (): string => collectNodeText(need(view, 'ts-grow-reading')).join('');
    try {
      view.focus('ts-grow-strip');
      view.pressKey('End');
      expect(reading()).toBe('Fourth visit');
      moments = [{ id: 'zero', at: 2, label: 'Early visit' }, ...MOMENTS];
      view.rerender();
      expect(reading()).toBe('Fourth visit');
    } finally {
      view.dispose();
    }
  });

  test('says so in a sentence without a moment inside the stretch of time', () => {
    const { view } = mountStrip('ts-empty', {
      moments: [{ id: 'late', at: 400, label: 'Too late' }],
    });
    try {
      expect(collectNodeText(view.root())).toEqual(['Visits', 'Nobody came.']);
      expect(findNodeById(view.root(), 'ts-empty-strip')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('the same label width puts the same moment in the same column', () => {
    const short = mountStrip('ts-short', { label: 'Gate', labelWidth: 90 });
    const long = mountStrip('ts-long', { label: 'Garden door', labelWidth: 90 });
    try {
      expect(short.xOf(1)).toBe(long.xOf(1));
      expect(short.api.getPlot().labelWidth).toBe(90);
    } finally {
      short.view.dispose();
      long.view.dispose();
    }
  });

  test('every scene renders without a doubled id', () => {
    for (const scene of TICK_STRIP_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
