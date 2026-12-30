/**
 * Kitchen-sink catalogue scenes for `switch`, covering unchecked, checked,
 * focused, disabled, read-only, required, unlabelled `ariaLabel`, tones,
 * sizes, and live interactive toggling.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSwitch } from './switch.ts';

const SWITCH_TONES: readonly KitTone[] = ['accent', 'neutral', 'success', 'warning', 'danger'];

export const SWITCH_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'switch',
  title: 'Switch',
  category: 'basics',
  summary:
    'Accessible two-state switch with sliding thumb transition, Space keyboard activation, read-only and disabled states, and semantic tones.',
  parts: ['root', 'track', 'thumb', 'label', 'description', 'spinner'],
  scenes: [
    {
      id: 'switch-interactive',
      title: 'Interactive & Core States',
      description: 'Live toggleable switches alongside checked, unchecked, and bare controls.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-switch-interactive')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderSwitch(ctx, {
              id: 'sink-switch-live-off',
              label: 'Live Alerts',
              defaultChecked: false,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-live-on',
              label: 'Auto Refresh',
              description: 'Polls active terminals on change',
              defaultChecked: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-compact',
              label: 'Compact Track',
              density: 'compact',
              defaultChecked: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-bare',
              ariaLabel: 'Compact power toggle',
              tooltip: 'Compact power toggle',
              defaultChecked: true,
            }),
          ]);
      },
    },
    {
      id: 'switch-constraints',
      title: 'Focus, Read-Only & Disabled',
      description: 'Keyboard focus frame, read-only invariance, and disabled off/on states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-switch-constraints')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderSwitch(ctx, {
              id: 'sink-switch-focused',
              label: 'Focused',
              checked: true,
              focused: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-readonly',
              label: 'Read-only (On)',
              checked: true,
              readOnly: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-required',
              label: 'Required',
              checked: false,
              required: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-disabled-off',
              label: 'Disabled (Off)',
              checked: false,
              disabled: true,
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-disabled-on',
              label: 'Disabled (On)',
              checked: true,
              disabled: true,
            }),
          ]);
      },
    },
    {
      id: 'switch-tones',
      title: 'Checked Tones & Label Sizes',
      description: 'Checked track accents across tones and small through large label typography.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-switch-tones')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            ...SWITCH_TONES.map((tone) =>
              renderSwitch(ctx, {
                id: `sink-switch-tone-${tone}`,
                label: capitalizeWord(tone),
                defaultChecked: true,
                tone,
              }),
            ),
            renderSwitch(ctx, {
              id: 'sink-switch-size-sm',
              label: 'Small label',
              defaultChecked: false,
              size: 'sm',
            }),
            renderSwitch(ctx, {
              id: 'sink-switch-size-lg',
              label: 'Large label',
              defaultChecked: true,
              size: 'lg',
            }),
          ]);
      },
    },
  ],
};

function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}
