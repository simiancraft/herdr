/**
 * Kitchen-sink catalogue scenes for `checkbox`, covering an interactive
 * parent-child mixed group, unchecked, mixed, and checked combinations across
 * focused, disabled, read-only, invalid, pending, and compact/regular densities.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import type { KitHost } from '../../adapter/host.ts';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type CheckboxApi, deriveParentCheckboxState, renderCheckbox } from './checkbox.ts';

interface GroupChildSpec {
  readonly id: string;
  readonly label: string;
  readonly defaultChecked: boolean;
}

const PARENT_GROUP_ID = 'sink-cb-group-parent';

const GROUP_CHILDREN: readonly GroupChildSpec[] = [
  { id: 'sink-cb-group-logs', label: 'Structured Logs', defaultChecked: true },
  { id: 'sink-cb-group-metrics', label: 'Latency Metrics', defaultChecked: false },
  { id: 'sink-cb-group-traces', label: 'Span Traces', defaultChecked: true },
];

export const CHECKBOX_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'checkbox',
  title: 'Checkbox',
  category: 'basics',
  summary:
    'Accessible tri-state checkbox supporting unchecked, mixed, and checked states, Space keyboard toggling, parent-child grouping, and compact or regular density.',
  parts: ['root', 'box', 'indicator', 'label', 'description', 'spinner'],
  scenes: [
    {
      id: 'checkbox-parent-child',
      title: 'Interactive Parent & Child Group',
      description:
        'Toggling the parent checks or unchecks every child; toggling a single child updates the parent to mixed.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens, host } = resolveRenderEnvironment(ctx);
        const initialParent = deriveParentCheckboxState(
          GROUP_CHILDREN.map((child) => child.defaultChecked),
        );

        return v_flex()
          .id('scene-checkbox-parent-child')
          .gap(tokens.space.s4)
          .children([
            renderCheckbox(ctx, {
              id: PARENT_GROUP_ID,
              label: 'Telemetry Streams',
              description: 'Controls all diagnostic capture channels',
              defaultChecked: initialParent,
              onCheckedChange: (nextChecked, details) => {
                if (details.reason !== 'press') return;
                const target = nextChecked === true;
                for (const child of GROUP_CHILDREN) {
                  readCheckboxApi(host, child.id)?.setChecked(target);
                }
              },
            }),
            v_flex()
              .id('scene-checkbox-parent-child-list')
              .pl(tokens.space.s20)
              .gap(tokens.space.s2)
              .children(
                GROUP_CHILDREN.map((child) =>
                  renderCheckbox(ctx, {
                    id: child.id,
                    label: child.label,
                    defaultChecked: child.defaultChecked,
                    onCheckedChange: (nextChecked, details) => {
                      if (details.reason !== 'press') return;
                      const values = GROUP_CHILDREN.map((peer) =>
                        peer.id === child.id ? nextChecked === true : readChildChecked(host, peer),
                      );
                      readCheckboxApi(host, PARENT_GROUP_ID)?.setChecked(
                        deriveParentCheckboxState(values),
                      );
                    },
                  }),
                ),
              ),
          ]);
      },
    },
    {
      id: 'checkbox-states',
      title: 'Unchecked, Mixed & Checked States',
      description:
        'Tri-state checkboxes across resting, focused, disabled, read-only, invalid, and pending states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-checkbox-states')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderCheckbox(ctx, {
              id: 'sink-cb-unchecked',
              label: 'Unchecked',
              defaultChecked: false,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-mixed',
              label: 'Mixed',
              defaultChecked: 'indeterminate',
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-checked',
              label: 'Checked',
              description: 'Persists workspace preferences',
              defaultChecked: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-focused-unchecked',
              label: 'Focused (Unchecked)',
              checked: false,
              focused: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-focused-mixed',
              label: 'Focused (Mixed)',
              checked: 'indeterminate',
              focused: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-focused-checked',
              label: 'Focused (Checked)',
              checked: true,
              focused: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-readonly',
              label: 'Read-only (Checked)',
              checked: true,
              readOnly: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-invalid',
              label: 'Invalid (Required)',
              checked: false,
              required: true,
              invalid: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-disabled-unchecked',
              label: 'Disabled (Unchecked)',
              checked: false,
              disabled: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-disabled-mixed',
              label: 'Disabled (Mixed)',
              checked: 'indeterminate',
              disabled: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-disabled-checked',
              label: 'Disabled (Checked)',
              checked: true,
              disabled: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-pending',
              label: 'Pending Sync',
              checked: true,
              pending: true,
            }),
          ]);
      },
    },
    {
      id: 'checkbox-density',
      title: 'Compact & Regular Density',
      description:
        'Square 14 px compact boxes and 16 px regular boxes across unchecked, mixed, checked, and aria-label controls.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-checkbox-density')
          .gap(tokens.space.s16)
          .items_center()
          .flex_wrap()
          .children([
            renderCheckbox(ctx, {
              id: 'sink-cb-compact-unchecked',
              label: 'Compact Unchecked',
              density: 'compact',
              defaultChecked: false,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-compact-mixed',
              label: 'Compact Mixed',
              density: 'compact',
              defaultChecked: 'indeterminate',
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-compact-checked',
              label: 'Compact Checked',
              density: 'compact',
              defaultChecked: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-regular-unchecked',
              label: 'Regular Unchecked',
              density: 'regular',
              defaultChecked: false,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-regular-mixed',
              label: 'Regular Mixed',
              density: 'regular',
              defaultChecked: 'indeterminate',
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-regular-checked',
              label: 'Regular Checked',
              density: 'regular',
              defaultChecked: true,
            }),
            renderCheckbox(ctx, {
              id: 'sink-cb-bare',
              ariaLabel: 'Select row',
              tooltip: 'Select row',
              defaultChecked: false,
            }),
          ]);
      },
    },
  ],
};

function readCheckboxApi(host: KitHost | undefined, id: string): CheckboxApi | undefined {
  return host?.getInstance('checkbox', id)?.api as CheckboxApi | undefined;
}

function readChildChecked(host: KitHost | undefined, child: GroupChildSpec): boolean {
  const api = readCheckboxApi(host, child.id);
  return api !== undefined ? api.isChecked() : child.defaultChecked;
}
