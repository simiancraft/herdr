import { v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { disclosureToggle } from '../../../../ui/disclosure.ts';
import { sectionEyebrow } from '../../../../ui/section.ts';
import type { UiTokens } from '../../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../../ui/tokens.ts';

interface DockColumnOptions {
  title: string;
  totalCount: number;
  visibleLimit: number;
  expanded: boolean;
  emptyText: string;
  toggleId: string;
  items: readonly NativeElement[];
  onToggleExpand: (cx: Context) => void;
}

/**
 * Shared system dock column shell: uppercase eyebrow, item cards or empty notice,
 * and a disclosure toggle whenever items are truncated or expanded past the default cap.
 */
export function renderDockColumn(t: UiTokens, options: DockColumnOptions): NativeElement {
  const hiddenCount = options.totalCount - options.items.length;
  const showToggle =
    hiddenCount > 0 || (options.expanded && options.totalCount > options.visibleLimit);

  const bodyNodes: NativeElement[] =
    options.totalCount > 0
      ? [
          ...options.items,
          ...(showToggle
            ? [
                disclosureToggle(t, {
                  id: options.toggleId,
                  label:
                    hiddenCount > 0
                      ? `+${hiddenCount} more · Show all ${options.totalCount}`
                      : `Show top ${options.visibleLimit}`,
                  expanded: options.expanded,
                  variant: 'button',
                  tone: 'link',
                  onToggle: options.onToggleExpand,
                }),
              ]
            : []),
        ]
      : [renderDockEmptyCard(t, options.emptyText)];

  return v_flex()
    .flex_1()
    .min_w(SPACE.s0)
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, options.title, String(options.totalCount)))
    .children(bodyNodes);
}

function renderDockEmptyCard(t: UiTokens, message: string): NativeElement {
  return div()
    .p(SPACE.s8)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .text_size(TEXT_SIZE.body)
    .text_color(t.textDim)
    .child(message);
}
