/**
 * Kitchen-sink catalogue scenes for `autocomplete`, covering ranked suggestions
 * while typing a partial prefix, unmatched custom free text accepted without
 * error, and disabled, read-only, and compact density free-text inputs.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type AutocompleteSuggestion, renderAutocomplete } from './autocomplete.ts';

const RELAY_SUGGESTIONS: readonly AutocompleteSuggestion[] = [
  { id: 'orbital-relay', value: 'orbital-relay', label: 'orbital-relay', meta: '12 ms' },
  { id: 'orbit-sync', value: 'orbit-sync', label: 'orbit-sync', meta: '18 ms' },
  { id: 'orbital-beacon', value: 'orbital-beacon', label: 'orbital-beacon', meta: '24 ms' },
  {
    id: 'suborbital-link',
    value: 'suborbital-link',
    label: 'suborbital-link',
    meta: '41 ms',
  },
  { id: 'telemetry-hub', value: 'telemetry-hub', label: 'telemetry-hub', meta: '9 ms' },
];

export const AUTOCOMPLETE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'autocomplete',
  title: 'Autocomplete',
  category: 'layers-and-collections',
  summary: 'Offer suggestions while typing and accept free text even when none matches.',
  parts: [
    'root',
    'control',
    'leading',
    'editor',
    'clearButton',
    'surface',
    'list',
    'suggestion',
    'suggestionLabel',
    'suggestionMeta',
    'freeTextNotice',
  ],
  scenes: [
    {
      id: 'autocomplete-ranked-suggestions',
      title: 'Ranked suggestions while typing',
      description:
        'Open suggestion list while typing partial prefix ("orb") showing ranked suggestions alongside live free-text editing.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-autocomplete-ranked')
          .w_full()
          .p(tokens.space.s12)
          .gap(tokens.space.s8)
          .children([
            renderAutocomplete(ctx, {
              id: 'sink-autocomplete-ranked',
              ariaLabel: 'Target relay endpoint',
              listAriaLabel: 'Matching relay endpoints',
              leadingText: '>',
              defaultValue: 'orb',
              defaultOpen: true,
              anchor: 'left_center',
              defaultHighlightedId: 'orbital-relay',
              focused: true,
              clearable: true,
              placeholder: 'Type any endpoint or pick a suggestion...',
              suggestions: RELAY_SUGGESTIONS,
            }),
          ]);
      },
    },
    {
      id: 'autocomplete-custom-free-text',
      title: 'Unmatched custom free text',
      description:
        'Custom unmatched free text ("custom-probe-09") with zero matching suggestions explicitly accepted and submittable without error.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-autocomplete-custom-free-text')
          .w_full()
          .p(tokens.space.s12)
          .gap(tokens.space.s8)
          .children([
            renderAutocomplete(ctx, {
              id: 'sink-autocomplete-custom',
              ariaLabel: 'Custom probe destination',
              listAriaLabel: 'Matching probe destinations',
              leadingText: '#',
              defaultValue: 'custom-probe-09',
              defaultOpen: false,
              focused: false,
              clearable: true,
              placeholder: 'Enter any custom probe ID...',
              suggestions: RELAY_SUGGESTIONS,
            }),
          ]);
      },
    },
    {
      id: 'autocomplete-states-and-density',
      title: 'Disabled, read-only, and compact density',
      description:
        'Compare disabled, read-only, and compact density free-text autocomplete inputs.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-autocomplete-states')
          .w_full()
          .p(tokens.space.s12)
          .gap(tokens.space.s8)
          .children([
            renderAutocomplete(ctx, {
              id: 'sink-autocomplete-disabled',
              ariaLabel: 'Archived relay target',
              defaultValue: 'orbital-relay',
              disabled: true,
              clearable: true,
              suggestions: RELAY_SUGGESTIONS,
            }),
            renderAutocomplete(ctx, {
              id: 'sink-autocomplete-readonly',
              ariaLabel: 'Pinned channel target',
              defaultValue: 'locked-channel-02',
              readOnly: true,
              clearable: true,
              suggestions: RELAY_SUGGESTIONS,
            }),
            renderAutocomplete(ctx, {
              id: 'sink-autocomplete-compact',
              ariaLabel: 'Compact target filter',
              leadingText: '/',
              defaultValue: 'orb',
              density: 'compact',
              clearable: true,
              placeholder: 'Compact free-text filter...',
              suggestions: RELAY_SUGGESTIONS,
            }),
          ]);
      },
    },
  ],
};
