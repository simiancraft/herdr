/**
 * Narrow-viewport branch switcher tabs (`Delivery`, `Carving`, and `Decisions`).
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { summarizeNarrowBranches } from '../../../model/factory/totals.ts';
import type { FamilySummary } from '../../../model/family.ts';
import type { Factory, FactoryColumn } from '../../../model/types.ts';
import { toggleChip } from '../../../ui/toggle-chip.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../layout.ts';

/** Renders the narrow-width branch selector bar using toggle chips. */
export function renderBranchTabs(
  t: UiTokens,
  factory: Factory,
  family: FamilySummary | null,
  narrowBranch: FactoryColumn,
  onSelectBranch: FactoryViewHandlers['onSelectBranch'],
): NativeElement {
  const branchSummary = summarizeNarrowBranches(factory, family);
  const branchBadge = (id: string, text: string | null) =>
    text !== null
      ? {
          id,
          text,
          color: t.familyHighlight,
          fill: t.familyFill,
          border: t.familyHighlight,
        }
      : null;

  return h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .gap(SPACE.s8)
    .child(
      toggleChip(t, {
        id: 'branch-tab-delivery',
        label: branchSummary.delivery.label,
        tooltip: branchSummary.delivery.tooltip,
        badge: branchBadge('branch-tab-delivery-family', branchSummary.delivery.familyBadge),
        active: narrowBranch === 'delivery',
        compact: true,
        onClick: (cx) => onSelectBranch('delivery', cx),
      }),
    )
    .child(
      toggleChip(t, {
        id: 'branch-tab-carving',
        label: branchSummary.carving.label,
        badge: branchBadge('branch-tab-carving-family', branchSummary.carving.familyBadge),
        active: narrowBranch === 'carving',
        compact: true,
        onClick: (cx) => onSelectBranch('carving', cx),
      }),
    )
    .child(
      toggleChip(t, {
        id: 'branch-tab-decisions',
        label: branchSummary.decisions.label,
        tooltip: branchSummary.decisions.tooltip,
        badge: branchBadge('branch-tab-decisions-family', branchSummary.decisions.familyBadge),
        active: narrowBranch === 'decisions',
        compact: true,
        onClick: (cx) => onSelectBranch('decisions', cx),
      }),
    );
}
