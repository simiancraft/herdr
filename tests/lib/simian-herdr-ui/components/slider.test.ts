import { describe, expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { SLIDER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/slider/scene.ts'
);
const { createSliderController, renderSlider, sliderPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/slider/slider.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/slider', () => {
  test('passes WAI-ARIA slider pattern check for labelled, ariaLabel, formatted, and readOnly sliders', () => {
    const labelled = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-labelled',
        label: 'Volume',
        defaultValue: 40,
      }),
    );
    checkPattern(labelled, 'slider');
    labelled.dispose();

    const bare = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-bare',
        ariaLabel: 'Brightness',
        defaultValue: 60,
        formatValue: (v) => `${v}%`,
      }),
    );
    const bareThumbBefore = findNodeById(bare.root(), 'sl-bare-thumb');
    expect(bareThumbBefore).not.toBeNull();
    if (bareThumbBefore !== null) {
      expect(gpuiRoleOfNode(bareThumbBefore)).toBe('slider');
      expect(attrOfNode(bareThumbBefore, 'aria-valuetext')).toBe('60%');
    }
    checkPattern(bare, 'slider');
    expect(findNodesBySlot(bare.root(), 'slider-label').length).toBe(0);
    const bareThumb = findNodeById(bare.root(), 'sl-bare-thumb');
    expect(bareThumb).not.toBeNull();
    if (bareThumb !== null) {
      expect(attrOfNode(bareThumb, 'aria-valuetext')).toBe('0%');
    }
    bare.dispose();

    const readOnly = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-ro',
        label: 'Locked level',
        defaultValue: 50,
        readOnly: true,
      }),
    );
    checkPattern(readOnly, 'slider');
    readOnly.dispose();
  });

  test('steps and clamps on ArrowRight, ArrowUp, ArrowLeft, ArrowDown, PageUp, PageDown, Home, and End', () => {
    const changes: Array<{ value: number; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-keys',
        label: 'Throttle',
        defaultValue: 20,
        min: 10,
        max: 50,
        step: 2,
        largeStep: 12,
        onValueChange: (value, details) => {
          changes.push({ value, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const readNow = () =>
        Number(attrOfNode(findNodeById(view.root(), 'sl-keys-thumb') as never, 'aria-valuenow'));
      view.focus('sl-keys-thumb');

      view.pressKey('ArrowRight');
      expect(readNow()).toBe(22);

      view.pressKey('ArrowUp');
      expect(readNow()).toBe(24);

      view.pressKey('ArrowLeft');
      expect(readNow()).toBe(22);

      view.pressKey('ArrowDown');
      expect(readNow()).toBe(20);

      view.pressKey('PageUp');
      expect(readNow()).toBe(32);

      view.pressKey('PageUp');
      expect(readNow()).toBe(44);

      view.pressKey('PageUp');
      expect(readNow()).toBe(50);

      view.pressKey('ArrowRight');
      expect(readNow()).toBe(50);

      view.pressKey('PageDown');
      expect(readNow()).toBe(38);

      view.pressKey('Home');
      expect(readNow()).toBe(10);

      view.pressKey('ArrowLeft');
      expect(readNow()).toBe(10);

      view.pressKey('End');
      expect(readNow()).toBe(50);

      expect(changes[0]).toEqual({ value: 22, reason: 'step-key', source: 'keyboard' });
      expect(changes[changes.length - 1]).toEqual({
        value: 50,
        reason: 'step-key',
        source: 'keyboard',
      });
    } finally {
      view.dispose();
    }
  });

  test('drags from a thumb edge across repaints, clamps outside, and stops on release', () => {
    const changes: [number, string][] = [];
    const view = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'drag',
        ariaLabel: 'Output',
        defaultValue: 50,
        trackWidthPx: 114,
        step: 10,
        onValueChange: (value, details) => changes.push([value, details.reason]),
      }),
    );
    const track = () => findNodeById(view.root(), 'drag-track') as unknown as RecordedNode;
    const cx = makeFakeContext();
    const point = (x: number) => ({ position: { x, y: 0 }, local_position: { x, y: -22 } });
    try {
      track().mouseDown.get('left')?.({ ...point(62), button: 'left' }, cx);
      view.rerender();
      expect(changes).toEqual([]);
      const move = (x: number) => {
        const fn = track().calls.find((c) => c.method === 'on_window_mouse_move')?.args[0];
        if (typeof fn !== 'function') throw new Error('Expected active drag observer');
        fn({ ...point(x), pressed_button: 'left' }, cx);
        view.rerender();
      };
      for (const slot of ['slider-thumb', 'slider-fill']) {
        const part = findNodesBySlot(view.root(), slot)[0];
        if (!part) throw new Error('Missing slider part');
        expect(readLastCallArg(part, 'transition')).toBeUndefined();
      }
      move(84);
      move(150);
      move(-10);
      expect(changes).toEqual([
        [70, 'drag'],
        [100, 'drag'],
        [0, 'drag'],
      ]);
      const up = track().calls.find((c) => c.method === 'on_window_mouse_up')?.args[1];
      if (typeof up !== 'function') throw new Error('Expected window release observer');
      up({ ...point(-10), button: 'left' }, cx);
      view.rerender();
      expect(track().calls.some((c) => c.method === 'on_window_mouse_move')).toBe(false);
      const hover = track().calls.find((c) => c.method === 'on_mouse_move')?.args[0];
      if (typeof hover === 'function') hover({ ...point(60), pressed_button: 'left' }, cx);
      expect(changes).toHaveLength(3);
    } finally {
      view.dispose();
    }
  });

  test('snaps track pointer clicks to nearest step and positions whole thumb at min, mid, and max', () => {
    const tokens = resolveKitTokens();
    const defaultTrackW = tokens.space.s32 * 5;
    const regularThumb = tokens.density.regular.indicator;
    const compactThumb = tokens.density.compact.indicator;

    const minView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-min',
        label: 'Min',
        value: 0,
        min: 0,
        max: 100,
        density: 'regular',
      }),
    );
    const minThumb = findNodeById(minView.root(), 'sl-min-thumb');
    const minFill = findNodeById(minView.root(), 'sl-min-fill');
    const minTrack = findNodeById(minView.root(), 'sl-min-track');
    expect(minThumb).not.toBeNull();
    expect(minFill).not.toBeNull();
    expect(minTrack).not.toBeNull();
    if (minThumb !== null && minFill !== null && minTrack !== null) {
      expect(readLastCallArg(minTrack, 'w')).toBe(defaultTrackW);
      expect(readLastCallArg(minThumb, 'left')).toBe(0);
      expect(readLastCallArg(minFill, 'w')).toBe(0);
    }
    minView.dispose();

    const midView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-mid',
        label: 'Mid',
        value: 50,
        min: 0,
        max: 100,
        density: 'regular',
      }),
    );
    const midThumb = findNodeById(midView.root(), 'sl-mid-thumb');
    const midFill = findNodeById(midView.root(), 'sl-mid-fill');
    if (midThumb !== null && midFill !== null) {
      const expectedLeft = Math.round(0.5 * (defaultTrackW - regularThumb));
      expect(readLastCallArg(midThumb, 'left')).toBe(expectedLeft);
      expect(readLastCallArg(midFill, 'w')).toBe(Math.round(expectedLeft + regularThumb / 2));
    }
    midView.dispose();

    const maxCompactView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-max',
        label: 'Max',
        value: 100,
        min: 0,
        max: 100,
        density: 'compact',
        trackWidthPx: 200,
      }),
    );
    const maxThumb = findNodeById(maxCompactView.root(), 'sl-max-thumb');
    const maxFill = findNodeById(maxCompactView.root(), 'sl-max-fill');
    if (maxThumb !== null && maxFill !== null) {
      const thumbLeft = readLastCallArg(maxThumb, 'left') as number;
      expect(thumbLeft).toBe(200 - compactThumb);
      expect(thumbLeft + compactThumb).toBe(200);
      expect(readLastCallArg(maxFill, 'w')).toBe(Math.round(thumbLeft + compactThumb / 2));
    }
    maxCompactView.dispose();

    const pointerView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-ptr',
        label: 'Pointer',
        defaultValue: 0,
        min: 0,
        max: 100,
        step: 10,
        trackWidthPx: 114,
        density: 'regular',
      }),
    );
    try {
      const trackNode = findNodeById(
        pointerView.root(),
        'sl-ptr-track',
      ) as unknown as RecordedNode | null;
      expect(trackNode).not.toBeNull();
      const leftDown = trackNode?.mouseDown.get('left');
      expect(typeof leftDown).toBe('function');
      leftDown?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: 57, y: 2 },
          local_position: { x: 57, y: 2 },
          modifiers: { shift: false, control: false, alt: false, platform: false },
        },
        makeFakeContext(),
      );
      pointerView.rerender();
      const thumbAfter = findNodeById(pointerView.root(), 'sl-ptr-thumb');
      expect(thumbAfter).not.toBeNull();
      if (thumbAfter !== null) {
        expect(attrOfNode(thumbAfter, 'aria-valuenow')).toBe('50');
      }
    } finally {
      pointerView.dispose();
    }
  });

  test('enforces disabled and readOnly guards, cancel(), controller, controlled mode, and pending spinner', () => {
    const disabledView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-dis',
        label: 'Disabled',
        defaultValue: 30,
        disabled: true,
      }),
    );
    const disThumb = findNodeById(disabledView.root(), 'sl-dis-thumb');
    expect(disThumb).not.toBeNull();
    if (disThumb !== null) {
      expect(attrOfNode(disThumb, 'aria-disabled')).toBe('true');
    }
    disabledView.focus('sl-dis-thumb');
    disabledView.pressKey('ArrowRight');
    const disThumbAfter = findNodeById(disabledView.root(), 'sl-dis-thumb');
    if (disThumbAfter !== null) {
      expect(attrOfNode(disThumbAfter, 'aria-valuenow')).toBe('30');
    }
    disabledView.dispose();

    const cancelView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-cancel',
        label: 'Guarded',
        defaultValue: 40,
        onValueChange: (_next, details) => {
          details.cancel();
        },
      }),
    );
    cancelView.focus('sl-cancel-thumb');
    cancelView.pressKey('ArrowRight');
    const cancelThumb = findNodeById(cancelView.root(), 'sl-cancel-thumb');
    if (cancelThumb !== null) {
      expect(attrOfNode(cancelThumb, 'aria-valuenow')).toBe('40');
    }
    cancelView.dispose();

    const controller = createSliderController();
    const ctrlView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-ctrl',
        label: 'Controlled via API',
        defaultValue: 25,
        step: 5,
        pending: true,
        controller,
        formatValue: (v) => `${v} dB`,
      }),
    );
    try {
      expect(findNodesBySlot(ctrlView.root(), 'slider-spinner').length).toBe(1);
      const valNode = findNodeById(ctrlView.root(), 'sl-ctrl-value');
      expect(valNode !== null ? collectNodeText(valNode) : []).toEqual(['25 dB']);

      controller.call((api) => api.setValue(60));
      ctrlView.rerender();
      const thumb1 = findNodeById(ctrlView.root(), 'sl-ctrl-thumb');
      expect(thumb1 !== null ? attrOfNode(thumb1, 'aria-valuenow') : null).toBe('60');

      controller.call((api) => api.reset());
      ctrlView.rerender();
      const thumb2 = findNodeById(ctrlView.root(), 'sl-ctrl-thumb');
      expect(thumb2 !== null ? attrOfNode(thumb2, 'aria-valuenow') : null).toBe('25');

      expect(sliderPrimitive.definitionName).toBe('slider');
    } finally {
      ctrlView.dispose();
    }

    let controlledVal = 20;
    const controlledView = mountKit((ctx) =>
      renderSlider(ctx, {
        id: 'sl-controlled',
        label: 'External',
        value: controlledVal,
        step: 5,
        onValueChange: (next) => {
          controlledVal = next;
        },
      }),
    );
    try {
      controlledView.focus('sl-controlled-thumb');
      controlledView.pressKey('ArrowRight');
      expect(controlledVal).toBe(25);
      controlledView.rerender();
      const thumb = findNodeById(controlledView.root(), 'sl-controlled-thumb');
      expect(thumb !== null ? attrOfNode(thumb, 'aria-valuenow') : null).toBe('25');
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene in SLIDER_CATALOGUE_ENTRY cleanly with zero duplicate IDs', () => {
    for (const scene of SLIDER_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
