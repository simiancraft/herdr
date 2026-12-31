/**
 * Kitchen-sink catalogue scenes for `avatar`, covering aligned loaded, broken,
 * and unavailable subjects with zero row reflow, status marks across tones,
 * compact versus regular density, sizes, and square versus circle shapes.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitSize, KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderAvatar } from './avatar.ts';

const AVATAR_TONES: readonly KitTone[] = [
  'neutral',
  'accent',
  'info',
  'success',
  'warning',
  'danger',
];

const AVATAR_SIZES: readonly KitSize[] = ['xs', 'sm', 'md', 'lg'];

export const AVATAR_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'avatar',
  title: 'Avatar',
  category: 'basics',
  summary:
    'Subject portrait with deterministic single-initial or glyph fallback in fixed square bounds, optional bottom-end status mark, and zero row reflow.',
  parts: ['root', 'image', 'fallback', 'mark'],
  scenes: [
    {
      id: 'avatar-alignment',
      title: 'Loaded, Broken & Unavailable Alignment',
      description:
        'Loaded image beside a broken-image initial fallback, missing-image initial, and unavailable subject in one aligned row with zero reflow.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-avatar-alignment')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderLabeledSample(
              ctx,
              'sink-avatar-row-loaded',
              'Loaded',
              renderAvatar(ctx, {
                id: 'sink-avatar-loaded',
                name: 'Ada Lovelace',
                src: 'thumb-0.png',
                statusTone: 'success',
                tooltip: 'Ada Lovelace (online)',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-row-broken',
              'Broken',
              renderAvatar(ctx, {
                id: 'sink-avatar-broken',
                name: 'Grace Hopper',
                src: 'avatars/missing.png',
                imageFailed: true,
                statusTone: 'warning',
                tooltip: 'Grace Hopper (image failed)',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-row-initial',
              'Initial',
              renderAvatar(ctx, {
                id: 'sink-avatar-initial',
                name: 'Katherine Johnson',
                statusTone: 'info',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-row-unavailable',
              'Unavailable',
              renderAvatar(ctx, {
                id: 'sink-avatar-unavailable',
                ariaLabel: 'Unavailable subject',
                unavailable: true,
                statusTone: 'neutral',
              }),
            ),
          ]);
      },
    },
    {
      id: 'avatar-status-marks',
      title: 'Status Marks & Tones',
      description:
        'Bottom-end 10/12 status marks with 1px well keyline across semantic tones and glyph marks.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-avatar-status-marks')
          .gap(tokens.space.s12)
          .items_center()
          .flex_wrap()
          .children([
            ...AVATAR_TONES.map((tone) =>
              renderLabeledSample(
                ctx,
                `sink-avatar-tone-row-${tone}`,
                capitalizeWord(tone),
                renderAvatar(ctx, {
                  id: `sink-avatar-tone-${tone}`,
                  name: capitalizeWord(tone),
                  statusTone: tone,
                }),
              ),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-mark-glyph-row',
              'Glyph',
              renderAvatar(ctx, {
                id: 'sink-avatar-mark-glyph',
                name: 'Alert Unit',
                statusTone: 'danger',
                statusMark: '!',
              }),
            ),
          ]);
      },
    },
    {
      id: 'avatar-density-shapes',
      title: 'Density, Sizes & Shapes',
      description:
        'Compact 20x20 versus regular 24x24 density, xs through lg sizes, and square versus circle shapes.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-avatar-density-shapes')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderLabeledSample(
              ctx,
              'sink-avatar-density-compact-row',
              'Compact',
              renderAvatar(ctx, {
                id: 'sink-avatar-density-compact',
                name: 'Compact Node',
                density: 'compact',
                statusTone: 'success',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-density-regular-row',
              'Regular',
              renderAvatar(ctx, {
                id: 'sink-avatar-density-regular',
                name: 'Regular Node',
                density: 'regular',
                statusTone: 'accent',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-shape-square-row',
              'Square',
              renderAvatar(ctx, {
                id: 'sink-avatar-shape-square',
                name: 'Square Frame',
                shape: 'square',
                statusTone: 'info',
              }),
            ),
            renderLabeledSample(
              ctx,
              'sink-avatar-shape-circle-row',
              'Circle',
              renderAvatar(ctx, {
                id: 'sink-avatar-shape-circle',
                name: 'Circle Frame',
                shape: 'circle',
                statusTone: 'success',
              }),
            ),
            ...AVATAR_SIZES.map((size) =>
              renderLabeledSample(
                ctx,
                `sink-avatar-size-row-${size}`,
                size.toUpperCase(),
                renderAvatar(ctx, {
                  id: `sink-avatar-size-${size}`,
                  name: size.toUpperCase(),
                  size,
                  statusTone: 'accent',
                }),
              ),
            ),
          ]);
      },
    },
  ],
};

function renderLabeledSample(
  ctx: KitRenderContext,
  id: string,
  caption: string,
  avatarEl: NativeElement,
): NativeElement {
  const { tokens } = resolveRenderEnvironment(ctx);
  return h_flex()
    .id(id)
    .gap(tokens.space.s6)
    .items_center()
    .children([
      avatarEl,
      div().text_size(tokens.fontSize.xs).text_color(tokens.colors.soft).child(caption),
    ]);
}

function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}
