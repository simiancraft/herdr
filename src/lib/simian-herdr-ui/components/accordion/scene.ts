/**
 * Kitchen-sink catalogue scenes for `accordion`, covering single collapsible,
 * single locked (`collapsible: false`), multiple simultaneously open panels,
 * disabled items and roots, keyboard focus state, and separated/ghost variants.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type AccordionItemInput, renderAccordion } from './accordion.ts';

const SAMPLE_ITEMS: readonly AccordionItemInput[] = [
  {
    value: 'keyboard',
    title: 'Keyboard Navigation',
    content: 'ArrowUp, ArrowDown, Home, and End move focus across enabled section headers.',
  },
  {
    value: 'skins',
    title: 'Declarative Skins',
    content: 'Skins map component parts, states, and variants to tokens outside behavior code.',
  },
  {
    value: 'testing',
    title: 'Pattern Verification',
    content: 'Automated WAI-ARIA pattern checks verify roles, references, and key cycles.',
  },
];

export const ACCORDION_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'accordion',
  title: 'Accordion',
  category: 'basics',
  summary:
    'Vertically stacked disclosure sections with single or multiple expansion, locked active mode, and roving arrow-key navigation across header triggers.',
  parts: [
    'root',
    'item',
    'header',
    'trigger',
    'indicator',
    'identity',
    'title',
    'count',
    'status',
    'spinner',
    'panel',
  ],
  scenes: [
    {
      id: 'accordion-single-collapsible',
      title: 'Single Collapsible (Interactive)',
      description: 'At most one panel open at a time; pressing the open header collapses it.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderAccordion(ctx, {
          id: 'sink-acc-single',
          defaultValue: ['keyboard'],
          items: SAMPLE_ITEMS,
        }),
    },
    {
      id: 'accordion-single-locked',
      title: 'Single Non-Collapsible (Locked Active)',
      description:
        'With collapsible=false, one panel remains open and its trigger announces aria-disabled="true".',
      render: (ctx: KitRenderContext): NativeElement =>
        renderAccordion(ctx, {
          id: 'sink-acc-locked',
          collapsible: false,
          defaultValue: ['skins'],
          items: SAMPLE_ITEMS,
        }),
    },
    {
      id: 'accordion-multiple',
      title: 'Compound States, Counts & Long Titles',
      description:
        'Two expanded headers, one collapsed, independent selected row, separate focused header, and three-digit count + warning surviving a long title.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderAccordion(ctx, {
          id: 'sink-acc-multiple',
          multiple: true,
          defaultValue: ['keyboard', 'testing'],
          items: [
            {
              value: 'keyboard',
              identityText: '◈',
              title: 'Expanded Branch With Active Selection',
              count: 14,
              selected: true,
              content: 'Open and selected states apply independently without overriding focus.',
            },
            {
              value: 'skins',
              identityText: '◇',
              title:
                'Collapsed Telemetry Subsystem With Extended Diagnostic Title Requiring Clean Truncation',
              count: 128,
              statusMark: '!',
              statusTone: 'warning',
              focused: true,
              content: 'Collapsed section whose warning mark and three-digit count remain intact.',
            },
            {
              value: 'testing',
              identityText: '▣',
              title: 'Second Simultaneously Expanded Branch',
              count: 6,
              statusMark: '✓',
              statusTone: 'success',
              content: 'Sibling heading stays in view while multiple sections expand.',
            },
          ],
        }),
    },
    {
      id: 'accordion-states',
      title: 'Focused Trigger, Disabled Item & Ghost Variant',
      description:
        'Shows keyboard focus framing on a header trigger, a disabled item skipped by arrow keys, and a disabled ghost accordion.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-accordion-states')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderAccordion(ctx, {
              id: 'sink-acc-item-states',
              defaultValue: ['alpha'],
              size: 'sm',
              items: [
                {
                  value: 'alpha',
                  title: 'Focused Open Section',
                  content: 'Active section with keyboard focus ring.',
                  focused: true,
                },
                {
                  value: 'beta',
                  title: 'Disabled Section (Skipped by Arrows)',
                  content: 'Hidden while collapsed and disabled.',
                  disabled: true,
                },
                {
                  value: 'gamma',
                  title: 'Available Section',
                  content: 'ArrowDown from Alpha jumps directly here.',
                },
              ],
            }),
            renderAccordion(ctx, {
              id: 'sink-acc-disabled-ghost',
              disabled: true,
              variant: 'ghost',
              value: ['readonly-note'],
              items: [
                {
                  value: 'readonly-note',
                  title: 'Disabled Accordion Root (Ghost Variant)',
                  content: 'All triggers remain readable while opening and closing are disabled.',
                },
              ],
            }),
          ]);
      },
    },
  ],
};
