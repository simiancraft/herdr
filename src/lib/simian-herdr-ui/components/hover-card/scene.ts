/**
 * Kitchen-sink catalogue scenes for `hover-card`, demonstrating an open
 * planetary and node subject preview from a row trigger with telemetry rows
 * and an inspect route, glyph badge triggers across anchor placements, and
 * disabled trigger behavior alongside keyboard Escape dismissal.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { PopupAnchor } from '../../behaviors/popup.ts';
import { renderBadge } from '../badge/badge.ts';
import { renderLabelValue } from '../label-value/label-value.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderHoverCard } from './hover-card.ts';

const ANCHOR_PLACEMENTS: ReadonlyArray<{
  readonly id: string;
  readonly anchor: PopupAnchor;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
}> = [
  {
    id: 'bottom-left',
    anchor: 'bottom_left',
    badge: 'R-01',
    title: 'North Relay',
    subtitle: 'Bottom left anchor',
  },
  {
    id: 'bottom-right',
    anchor: 'bottom_right',
    badge: 'R-02',
    title: 'East Beacon',
    subtitle: 'Bottom right anchor',
  },
  {
    id: 'top-left',
    anchor: 'top_left',
    badge: 'R-03',
    title: 'Outer Station',
    subtitle: 'Top left anchor',
  },
  {
    id: 'right-center',
    anchor: 'right_center',
    badge: 'R-04',
    title: 'Core Hub',
    subtitle: 'Right center anchor',
  },
];

export const HOVER_CARD_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'hover-card',
  title: 'Hover Card',
  category: 'layers-and-collections',
  summary:
    'Preview the same subject from a row or glyph on hover or focus. Keep a route to full inspection.',
  parts: [
    'root',
    'trigger',
    'surface',
    'header',
    'glyph',
    'eyebrow',
    'title',
    'subtitle',
    'body',
    'footer',
  ],
  scenes: [
    {
      id: 'hover-card-subject-preview',
      title: 'Subject row preview',
      description:
        'Open preview anchored to a row trigger with identity, telemetry rows, and an Inspect subject route.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-hover-card-subject-preview')
          .w_full()
          .p(tokens.space.s16)
          .gap(tokens.space.s12)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderHoverCard(ctx, {
              id: 'sink-hover-card-subject',
              defaultOpen: true,
              anchor: 'bottom_left',
              tone: 'accent',
              triggerAriaLabel: 'Preview Kepler-442b relay node',
              triggerZone: h_flex()
                .id('sink-hover-card-subject-row')
                .gap(tokens.space.s8)
                .items_center()
                .children([
                  div()
                    .text_size(tokens.fontSize.sm)
                    .font_weight(tokens.fontWeight.semibold)
                    .text_color(tokens.colors.accent)
                    .child('◉'),
                  div()
                    .text_size(tokens.fontSize.sm)
                    .font_weight(tokens.fontWeight.medium)
                    .text_color(tokens.colors.foreground)
                    .child('Kepler-442b'),
                  div()
                    .text_size(tokens.fontSize.xs)
                    .text_color(tokens.colors.muted)
                    .child('Sector 04 · Nominal'),
                ]),
              glyphText: '◉',
              eyebrow: 'PLANETARY NODE',
              title: 'Kepler-442b',
              subtitle: 'Sector 04 · Orbital relay active',
              bodyZone: [
                renderLabelValue(ctx, {
                  id: 'sink-hover-card-metric-orbit',
                  glyphText: '◌',
                  label: 'Orbit',
                  value: '112.3',
                  unit: 'days',
                }),
                renderLabelValue(ctx, {
                  id: 'sink-hover-card-metric-signal',
                  glyphText: '◈',
                  label: 'Signal',
                  value: '99.4',
                  unit: '%',
                  tone: 'success',
                }),
                renderLabelValue(ctx, {
                  id: 'sink-hover-card-metric-thermal',
                  glyphText: '△',
                  label: 'Thermal',
                  value: '233',
                  unit: 'K',
                }),
              ],
              inspectLabel: 'Inspect subject',
            }),
          ]);
      },
    },
    {
      id: 'hover-card-glyph-anchors',
      title: 'Glyph badges and placements',
      description:
        'Hover or focus compact glyph badge triggers to preview the subject across anchor placements.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-hover-card-glyph-anchors')
          .w_full()
          .p(tokens.space.s16)
          .gap(tokens.space.s12)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children(
            ANCHOR_PLACEMENTS.map((item) =>
              renderHoverCard(ctx, {
                id: `sink-hover-card-anchor-${item.id}`,
                anchor: item.anchor,
                triggerRole: 'link',
                triggerAriaLabel: `Preview ${item.title}`,
                triggerZone: renderBadge(ctx, {
                  id: `sink-hover-card-badge-${item.id}`,
                  symbolText: '◆',
                  count: item.badge,
                  tone: 'info',
                }),
                glyphText: '◆',
                eyebrow: 'RELAY GLYPH',
                title: item.title,
                subtitle: item.subtitle,
                description: 'Hover the card surface or Tab into the action to inspect.',
                inspectLabel: 'Open full dossier',
              }),
            ),
          );
      },
    },
    {
      id: 'hover-card-disabled-and-escape',
      title: 'Disabled trigger and Escape dismissal',
      description:
        'Disabled triggers stay closed, and pressing Escape closes an open preview while restoring trigger focus.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-hover-card-disabled-escape')
          .w_full()
          .p(tokens.space.s16)
          .gap(tokens.space.s20)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderHoverCard(ctx, {
              id: 'sink-hover-card-disabled',
              disabled: true,
              defaultOpen: true,
              triggerLabel: 'Offline relay (disabled)',
              eyebrow: 'UNAVAILABLE',
              title: 'Offline relay',
              description: 'Suppressed while disabled.',
              inspectLabel: 'Inspect subject',
            }),
            renderHoverCard(ctx, {
              id: 'sink-hover-card-escape',
              defaultOpen: true,
              dismissOnEscape: true,
              anchor: 'bottom_left',
              triggerLabel: 'Active beacon',
              glyphText: '◎',
              eyebrow: 'KEYBOARD DISMISS',
              title: 'Press Escape to close',
              subtitle: 'Focus returns to the trigger button',
              description: 'Tab reaches the inspect action, and Escape restores trigger focus.',
              inspectLabel: 'Inspect subject',
            }),
          ]);
      },
    },
  ],
};
