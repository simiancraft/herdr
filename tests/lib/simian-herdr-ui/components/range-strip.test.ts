import { describe, expect, test } from 'bun:test';
import type { RangeStripRenderOptions } from '../../../../src/lib/simian-herdr-ui/components/range-strip/range-strip.ts';
import type { MountedTreeDriver } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, runInHostRender, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderRangeStrip, rangeStripPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/range-strip/range-strip.ts'
);
const { RANGE_STRIP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/range-strip/scene.ts'
);
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { createKitHost } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { attrOfNode, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const BASE = {
  label: 'Hours shown',
  domain: { min: 0, max: 100 },
  yDomain: { min: 0, max: 10 },
  points: [
    { x: 0, y: 1 },
    { x: 60, y: 9 },
    { x: 60, y: 0 },
    { x: 100, y: 5 },
  ],
  span: 20,
  width: 500,
} as const;

function need(view: MountedTreeDriver, id: string): RecordedNode {
  const node = findNodeById(view.root(), id);
  if (node === null) throw new Error(`${id} is not rendered`);
  return node as unknown as RecordedNode;
}

function mountStrip(id: string, options: Partial<RangeStripRenderOptions> = {}) {
  const all: RangeStripRenderOptions = { ...BASE, ...options, id };
  const instance = rangeStripPrimitive.create(all);
  const view = mountKit((ctx) => renderRangeStrip(ctx, { ...all, instance }));
  const at = (x: number) => ({
    position: { x, y: 5 },
    local_position: { x, y: 5 },
    modifiers: { shift: false, control: false, alt: false, platform: false },
  });
  const strip = (): RecordedNode => need(view, `${id}-strip`);
  const send = (method: string, event: unknown): void => {
    for (const call of strip().calls.filter((found) => found.method === method)) {
      const handler = call.args.at(-1);
      if (typeof handler === 'function') handler(event, makeFakeContext());
    }
    view.rerender();
  };
  return {
    view,
    api: instance.api,
    down: (x: number): void => {
      strip().mouseDown.get('left')?.(
        { button: 'left', click_count: 1, ...at(x) },
        makeFakeContext(),
      );
      view.rerender();
    },
    move: (x: number, button: 'left' | null = 'left'): void => {
      const event = { pressed_button: button ?? undefined, ...at(x) };
      send('on_mouse_move', event);
      send('on_window_mouse_move', event);
    },
    up: (x: number): void => {
      const event = { button: 'left', click_count: 1, ...at(x) };
      send('on_window_mouse_up', event);
    },
  };
}

describe('components/range-strip', () => {
  test('is a slider that says which part is shown, and stands at the end at first', () => {
    const { view, api } = mountStrip('rs-role', {
      formatRange: (from, to) => `Hour ${from} to ${to}`,
    });
    try {
      checkPattern(view, 'slider');
      api.setValue(80);
      view.rerender();
      expect(attrOfNode(need(view, 'rs-role-strip'), 'aria-valuetext')).toBe('Hour 80 to 100');
      expect(findDuplicateIds(view.root())).toEqual([]);
    } finally {
      view.dispose();
    }
    const fresh = mountStrip('rs-end');
    expect(fresh.api.getValue()).toBe(80);
    expect(fresh.api.getFrame()).toEqual({ left: 400, width: 100 });
    fresh.view.dispose();
  });

  test('the keyboard moves the frame by a step, by its length, and to both ends', () => {
    const { view, api } = mountStrip('rs-keys', { step: 5 });
    try {
      view.focus('rs-keys-strip');
      const after = (key: string): number => {
        view.pressKey(key);
        return api.getValue();
      };
      expect(
        ['ArrowLeft', 'PageDown', 'ArrowRight', 'Home', 'ArrowLeft', 'End'].map(after),
      ).toEqual([75, 55, 60, 0, 0, 80]);
    } finally {
      view.dispose();
    }
  });

  test('a press beside the frame puts its middle there, and a drag takes it along', () => {
    const { view, api, down, move, up } = mountStrip('rs-drag');
    try {
      down(150);
      expect(api.getFrame().left).toBe(100);
      move(250);
      expect(api.getFrame().left).toBe(200);
      up(250);
      move(400);
      expect(api.getFrame().left).toBe(200);
      down(210);
      expect(api.getFrame().left).toBe(200);
      move(9000);
      expect(api.getValue()).toBe(80);
      move(300, null);
      move(100);
      expect(api.getValue()).toBe(80);
    } finally {
      view.dispose();
    }
  });

  test('its owner decides where the frame stands', () => {
    const asked: number[] = [];
    const { view, api } = mountStrip('rs-owned', {
      value: 40,
      onValueChange: (value) => asked.push(value),
      step: 10,
    });
    try {
      view.focus('rs-owned-strip');
      view.pressKey('ArrowLeft');
      expect(asked).toEqual([30]);
      expect(api.getValue()).toBe(40);
    } finally {
      view.dispose();
    }
  });

  test('its owner is drawn again after each move of a drag and each key, and a press takes the keys', () => {
    let value = 40;
    const all: RangeStripRenderOptions = {
      ...BASE,
      id: 'rs-notify',
      step: 10,
      onValueChange: (next) => {
        value = next;
      },
    };
    const host = createKitHost();
    const instance = rangeStripPrimitive.create({ ...all, value });
    const draw = (): RecordedNode =>
      runInHostRender(() =>
        renderRangeStrip(
          { host, tokens: simianSpaceTokens(), skin: SIMIAN_SPACE_SKIN, reducedMotion: true },
          { ...all, value, instance },
        ),
      ) as unknown as RecordedNode;
    let asked = 0;
    const cx = { ...makeFakeContext(), notify: () => (asked += 1) };
    const at = (x: number) => ({
      position: { x, y: 5 },
      local_position: { x, y: 5 },
      modifiers: {},
    });
    const strip = (): RecordedNode => {
      const node = findNodeById(draw(), 'rs-notify-strip');
      if (node === null) throw new Error('the strip is not rendered');
      return node as unknown as RecordedNode;
    };
    strip().mouseDown.get('left')?.({ button: 'left', click_count: 1, ...at(250) }, cx);
    expect(host.focusedPartAddress()).toContain('strip');
    for (const x of [240, 230]) {
      const before = asked;
      const move = strip().calls.find(({ method }) => method === 'on_window_mouse_move');
      const handler = move?.args.at(-1) as ((event: unknown, cx: unknown) => void) | undefined;
      handler?.({ pressed_button: 'left', ...at(x) }, cx);
      expect(asked).toBe(before + 1);
    }
    const dragged = value;
    expect(dragged).toBeLessThan(40);
    const before = asked;
    strip().onKeyDown?.({ key: 'ArrowLeft', modifiers: {} }, cx);
    expect(value).toBeCloseTo(dragged - 10);
    expect(asked).toBe(before + 1);
    host.dispose();
  });

  test('a frame as long as the stretch cannot move, and a tiny one can still be seen', () => {
    const whole = mountStrip('rs-whole', { span: 400 });
    whole.api.stepBy(-10);
    expect(whole.api.getFrame()).toEqual({ left: 0, width: 500 });
    whole.view.dispose();
    const tiny = mountStrip('rs-tiny', { span: 0.1 });
    expect(tiny.api.getFrame()).toEqual({ left: 492, width: 8 });
    tiny.view.dispose();
  });

  test('every scene renders without a doubled id', () => {
    for (const scene of RANGE_STRIP_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
