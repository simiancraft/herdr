/**
 * Kitchen-sink catalogue scenes for `slider`, comparing min, mid, and max
 * whole-thumb end positioning, interactive keyboard and pointer stepping,
 * disabled, focused, read-only, and pending states, and compact vs regular
 * density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSlider } from './slider.ts';

export const SLIDER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'slider',
  title: 'Slider',
  category: 'basics',
  summary:
    'Accessible range slider with 4px well groove, tone fill, whole-end disc thumb, keyboard stepping (ArrowLeft, ArrowRight, PageUp, PageDown, Home, and End), and pointer track positioning.',
  parts: ['root', 'label', 'track', 'fill', 'thumb', 'value', 'spinner'],
  scenes: [
    {
      id: 'slider-extremes',
      title: 'Min, Mid, and Max Extremes',
      description: 'Compares 0%, 50%, and 100% positions to verify the thumb stays whole at ends.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-slider-extremes')
          .gap(tokens.space.s8)
          .children([
            renderSlider(ctx, {
              id: 'sink-slider-min',
              label: 'Min (0%)',
              value: 0,
              min: 0,
              max: 100,
              formatValue: formatPercent,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-mid',
              label: 'Mid (50%)',
              value: 50,
              min: 0,
              max: 100,
              formatValue: formatPercent,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-max',
              label: 'Max (100%)',
              value: 100,
              min: 0,
              max: 100,
              formatValue: formatPercent,
            }),
          ]);
      },
    },
    {
      id: 'slider-interactive',
      title: 'Interactive Keyboard & Track Click',
      description: 'Live sliders supporting arrow keys, page steps, bounds keys, and track clicks.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-slider-interactive')
          .gap(tokens.space.s8)
          .children([
            renderSlider(ctx, {
              id: 'sink-slider-live-gain',
              label: 'Audio Gain',
              defaultValue: 65,
              min: 0,
              max: 100,
              step: 5,
              largeStep: 20,
              formatValue: formatPercent,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-live-tone',
              label: 'Threshold',
              defaultValue: 75,
              min: 0,
              max: 100,
              tone: 'success',
            }),
            renderSlider(ctx, {
              id: 'sink-slider-bare',
              ariaLabel: 'Unlabelled sensitivity',
              defaultValue: 40,
              min: 0,
              max: 100,
            }),
          ]);
      },
    },
    {
      id: 'slider-states-density',
      title: 'States & Density',
      description: 'Focused, disabled, read-only, pending, and compact vs regular thumb sizing.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-slider-states-density')
          .gap(tokens.space.s8)
          .children([
            renderSlider(ctx, {
              id: 'sink-slider-focused',
              label: 'Focused',
              defaultValue: 55,
              focused: true,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-disabled',
              label: 'Disabled',
              value: 35,
              disabled: true,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-readonly',
              label: 'Read-only',
              value: 60,
              readOnly: true,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-pending',
              label: 'Syncing',
              value: 80,
              pending: true,
            }),
            renderSlider(ctx, {
              id: 'sink-slider-compact',
              label: 'Compact (12px thumb)',
              defaultValue: 50,
              density: 'compact',
            }),
            renderSlider(ctx, {
              id: 'sink-slider-regular',
              label: 'Regular (14px thumb)',
              defaultValue: 50,
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};

function formatPercent(value: number): string {
  return `${value}%`;
}
