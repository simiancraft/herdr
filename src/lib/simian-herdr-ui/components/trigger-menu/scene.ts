/**
 * Kitchen-sink catalogue scenes for `trigger-menu`, covering an open anchored
 * action menu below an active highlighted trigger button, closed triggers
 * across anchor placements and button variants, and a view options trigger menu
 * with checkable/radio items paired alongside a disabled trigger state.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { PopupAnchor } from '../../behaviors/popup.ts';
import type { ButtonVariant } from '../button/button.ts';
import type { MenuItem } from '../menu/menu.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTriggerMenu } from './trigger-menu.ts';

const WORKSPACE_ACTION_ITEMS: readonly MenuItem[] = [
  { id: 'lbl-session', kind: 'label', label: 'Session' },
  { id: 'reload', label: 'Reload pane', glyph: '↻', shortcutKeys: ['Ctrl', 'R'] },
  { id: 'split', label: 'Split right', glyph: '⧉', shortcutKeys: ['Shift', 'D'] },
  {
    id: 'export',
    label: 'Export trace',
    glyph: '↗',
    shortcutKeys: ['Ctrl', 'E'],
    disabled: true,
    tooltip: 'Unavailable until capture finishes',
  },
  { id: 'sep-danger', kind: 'separator' },
  { id: 'lbl-danger', kind: 'label', label: 'Destructive' },
  { id: 'reset', label: 'Reset layout', glyph: '✕', tone: 'danger' },
];

const PLACEMENT_VARIANTS: ReadonlyArray<{
  readonly anchor: PopupAnchor;
  readonly variant: ButtonVariant;
  readonly label: string;
}> = [
  { anchor: 'bottom_left', variant: 'default', label: 'Bottom left' },
  { anchor: 'bottom_right', variant: 'outline', label: 'Bottom right' },
  { anchor: 'top_left', variant: 'subtle', label: 'Top left' },
  { anchor: 'right_center', variant: 'solid', label: 'Right center' },
];

const QUICK_MENU_ITEMS: readonly MenuItem[] = [
  { id: 'copy', label: 'Copy path', shortcutKeys: ['Ctrl', 'C'] },
  { id: 'rename', label: 'Rename', shortcutKeys: ['F2'] },
  { id: 'archive', label: 'Archive item', tone: 'danger' },
];

const VIEW_OPTION_ITEMS: readonly MenuItem[] = [
  { id: 'lbl-display', kind: 'label', label: 'Display' },
  { id: 'wrap', kind: 'checkbox', label: 'Word wrap', checked: true },
  { id: 'numbers', kind: 'checkbox', label: 'Line numbers', checked: true },
  { id: 'minimap', kind: 'checkbox', label: 'Minimap', checked: false },
  { id: 'sep-sort', kind: 'separator' },
  { id: 'lbl-sort', kind: 'label', label: 'Sort order' },
  { id: 'sort-name', kind: 'radio', groupKey: 'sort', label: 'Name', checked: true },
  { id: 'sort-updated', kind: 'radio', groupKey: 'sort', label: 'Last updated', checked: false },
  { id: 'sort-status', kind: 'radio', groupKey: 'sort', label: 'Status', checked: false },
];

export const TRIGGER_MENU_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'trigger-menu',
  title: 'Trigger Menu',
  category: 'layers-and-collections',
  summary:
    'Pair an invoking control with an anchored action menu, including open and return states.',
  parts: ['root', 'trigger', 'triggerGlyph', 'triggerLabel', 'indicator', 'surface'],
  scenes: [
    {
      id: 'trigger-menu-open-actions',
      title: 'Open anchored action menu',
      description:
        'Open action menu anchored beside an active highlighted trigger button with grouped commands, shortcuts, and unavailable rows.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-trigger-menu-open-actions')
          .w_full()
          .p(tokens.space.s16)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTriggerMenu(ctx, {
              id: 'sink-trigger-menu-actions',
              defaultOpen: true,
              anchor: 'left_center',
              triggerGlyph: '⌘',
              triggerLabel: 'Pane actions',
              items: WORKSPACE_ACTION_ITEMS,
            }),
          ]);
      },
    },
    {
      id: 'trigger-menu-placements-variants',
      title: 'Placements and button variants',
      description:
        'Closed trigger controls across anchor placements and button variants demonstrating open, item selection, and focus return.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-trigger-menu-placements')
          .w_full()
          .gap(tokens.space.s12)
          .p(tokens.space.s16)
          .items_center()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children(
            PLACEMENT_VARIANTS.map((entry) =>
              renderTriggerMenu(ctx, {
                id: `sink-trigger-menu-${entry.anchor}`,
                anchor: entry.anchor,
                triggerVariant: entry.variant,
                triggerLabel: entry.label,
                items: QUICK_MENU_ITEMS,
              }),
            ),
          );
      },
    },
    {
      id: 'trigger-menu-view-options-disabled',
      title: 'View options and disabled trigger',
      description:
        'Checkable display toggles and radio sort options paired with a disabled trigger control.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-trigger-menu-view-options')
          .w_full()
          .gap(tokens.space.s16)
          .p(tokens.space.s16)
          .items_start()
          .bg(tokens.colors.surface)
          .border(tokens.stroke.hairline)
          .border_color(tokens.colors.border)
          .children([
            renderTriggerMenu(ctx, {
              id: 'sink-trigger-menu-view-opts',
              defaultOpen: false,
              anchor: 'bottom_left',
              closeOnCheck: false,
              triggerGlyph: '☰',
              triggerLabel: 'View options',
              triggerVariant: 'outline',
              items: VIEW_OPTION_ITEMS,
            }),
            renderTriggerMenu(ctx, {
              id: 'sink-trigger-menu-disabled',
              disabled: true,
              triggerLabel: 'Offline actions',
              items: QUICK_MENU_ITEMS,
            }),
          ]);
      },
    },
  ],
};
