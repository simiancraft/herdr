import { expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { findNodesBySlot, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);
const { renderSwitch } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);
const { renderSlider } = await import(
  '../../../../src/lib/simian-herdr-ui/components/slider/slider.ts'
);
const { renderMeter } = await import(
  '../../../../src/lib/simian-herdr-ui/components/meter/meter.ts'
);
const { renderProgress } = await import(
  '../../../../src/lib/simian-herdr-ui/components/progress/progress.ts'
);
const { renderTabs } = await import('../../../../src/lib/simian-herdr-ui/components/tabs/tabs.ts');
const { renderSegmentedControl } = await import(
  '../../../../src/lib/simian-herdr-ui/components/segmented-control/segmented-control.ts'
);

const items = [
  { value: 'one', label: 'One' },
  { value: 'two', label: 'Two' },
];
for (const skin of [undefined, SIMIAN_SPACE_SKIN]) {
  const name = skin?.name ?? 'neutral';
  for (const reducedMotion of [false, true]) {
    test(`${name} respects reduced motion (${reducedMotion}) on native control transitions`, () => {
      const cases = [
        ['switch-thumb', 'left', (ctx) => renderSwitch(ctx, { id: 'test', label: 'Switch' })],
        [
          'slider-fill',
          'width',
          (ctx) => renderSlider(ctx, { id: 'test', label: 'Slider', value: 12 }),
        ],
        [
          'slider-thumb',
          'left',
          (ctx) => renderSlider(ctx, { id: 'test', label: 'Slider', value: 12 }),
        ],
        ['tabs-indicator', 'opacity', (ctx) => renderTabs(ctx, { id: 'test', items })],
        [
          'segmented-control-label',
          'top',
          (ctx) => renderSegmentedControl(ctx, { id: 'test', items }),
        ],
        [
          'meter-segment',
          'opacity',
          (ctx) => renderMeter(ctx, { id: 'test', value: 30, scale: 'segmented' }),
        ],
        ['meter-fill', 'width', (ctx) => renderMeter(ctx, { id: 'test', value: 12 })],
        ['progress-fill', 'width', (ctx) => renderProgress(ctx, { id: 'test', value: 12 })],
      ] satisfies [string, string, Parameters<typeof mountKit>[0]][];
      for (const [slot, property, render] of cases) {
        const view = mountKit(render, { skin, reducedMotion });
        try {
          const part = findNodesBySlot(view.root(), slot)[0];
          if (!part) throw new Error(`Missing ${slot}`);
          expect(part.calls.some((c) => c.method === 'transition' && c.args[0] === property)).toBe(
            !reducedMotion,
          );
        } finally {
          view.dispose();
        }
      }
    });
  }
  for (const kind of ['progress', 'meter']) {
    test(`${name} ${kind} resolves changing values to pixels across resizes and zero`, () => {
      let value = 0;
      const view = mountKit(
        (ctx) => {
          const props = { id: 'test', value, min: 0, max: 100 };
          return kind === 'meter' ? renderMeter(ctx, props) : renderProgress(ctx, props);
        },
        { skin },
      );
      try {
        const measure = (width: number) => {
          const rail = findNodeById(view.root(), 'test-track-inner') as unknown as RecordedNode;
          rail.onSizeChange?.({ width, height: 6 }, makeFakeContext());
        };
        const pixels = () => {
          const fill = findNodesBySlot(view.rerender(), `${kind}-fill`)[0];
          if (!fill) throw new Error('Expected measured fill');
          return readLastCallArg(fill, 'w');
        };
        measure(200);
        expect(pixels()).toBe(0);
        value = 25;
        expect(pixels()).toBe(50);
        measure(320);
        expect(pixels()).toBe(80);
        value = 0;
        expect(pixels()).toBe(0);
      } finally {
        view.dispose();
      }
    });
  }
}
