/** Top left-rail card: primary navigation tabs and live fleet totals. */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { WORKING_TOTAL_TOOLTIP } from '../../../model/format/fleet.ts';
import { railNavLayout } from '../../../model/geometry.ts';
import type { TopTab } from '../../../model/types.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { panel } from '../../../ui/panel.ts';
import { separator } from '../../../ui/separator.ts';
import { type TabItem, tabs } from '../../../ui/tabs.ts';
import { SPACE } from '../../../ui/tokens.ts';
import type { ShellProps } from '../types.ts';

export interface RailNavItem {
  readonly id: TopTab;
  readonly icon: string;
  readonly label: string;
  readonly tip: string;
}

/** Renders the primary navigation tab grid and live machine/agent summary metrics. */
export function renderFleetSummaryCard(
  props: ShellProps,
  navItems: readonly RailNavItem[],
  railWidth: number,
  focusedId: string | null,
): NativeElement {
  const { t, snapshot, narrowWindow } = props;
  const connectedMachines = snapshot.machines.filter((m) => m.connection === 'connected');
  const unknownMachines = snapshot.machines.filter((m) => m.connection === 'unknown');
  const loadingMachines = snapshot.machines.filter((m) => m.connection === 'loading');
  // Sum live working counts across machines (unavailable machines report liveWorkingCount === 0)
  const workingTotal = snapshot.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0);
  const { questions: attentionTotal, failed, hint } = props.index.attention;
  const machineCountLabel =
    unknownMachines.length > 0
      ? `online · ${unknownMachines.length} unknown`
      : loadingMachines.length > 0
        ? `online · ${loadingMachines.length} loading`
        : connectedMachines.length === 1
          ? 'online machine'
          : 'online machines';

  const navGrid = railNavLayout(railWidth);
  const tabItems = navItems.map((item) => toNavTabItem(props, item, focusedId));

  const metricsStack = v_flex()
    .gap(narrowWindow ? SPACE.s6 : SPACE.s8)
    .child(
      labelValue(t, {
        variant: 'metric',
        alignMetric: true,
        icon: ICONS.machine,
        value: String(connectedMachines.length),
        label: machineCountLabel,
        accent: connectedMachines.length > 0 ? t.text : t.textMuted,
      }),
    )
    .child(
      labelValue(t, {
        variant: 'metric',
        alignMetric: true,
        icon: ICONS.working,
        value: String(workingTotal),
        label: workingTotal === 1 ? 'working agent' : 'working agents',
        accent: t.working,
        id: 'rail-working-total',
        tooltip: WORKING_TOTAL_TOOLTIP,
      }),
    )
    .child(
      labelValue(t, {
        variant: 'metric',
        alignMetric: true,
        icon: ICONS.attention,
        value: String(attentionTotal),
        label: `${attentionTotal === 1 ? 'needs' : 'need'} you${failed.length && !narrowWindow ? ` · ${failed.length} failed` : ''}`,
        ...(failed.length ? { id: 'rail-attention', tooltip: hint } : {}),
        accent: attentionTotal > 0 ? t.blocked : t.textDim,
      }),
    );
  // The narrow rail has no room for both counts in one line.
  if (failed.length > 0 && narrowWindow)
    metricsStack.child(
      labelValue(t, {
        variant: 'metric',
        alignMetric: true,
        icon: ICONS.failed,
        value: String(failed.length),
        label: 'failed',
        accent: t.error,
      }),
    );

  return panel(t, {
    surface: 'dense',
    padding: narrowWindow ? 'compact' : 'md',
    gap: narrowWindow ? 'compact' : 'md',
    headerZone: tabs(t, {
      items: tabItems,
      gap: SPACE.s4,
      columns: navGrid.columns === 2 ? 2 : 'auto',
      alignCenter: false,
      role: null,
    }),
    contentZone: separator(t),
    footerZone: metricsStack,
  });
}

function toNavTabItem(props: ShellProps, item: RailNavItem, focusedId: string | null): TabItem {
  const { tab, narrowWindow, handlers } = props;
  return {
    id: `nav-${item.id}`,
    label: item.label,
    icon: item.icon,
    selected: tab === item.id,
    size: narrowWindow ? 'sm' : 'md',
    orientation: 'stacked',
    role: 'button',
    focused: focusedId === `nav-${item.id}`,
    tooltip: item.tip,
    onSelect: (cx) => handlers.onSelectTab(item.id, cx),
  };
}
