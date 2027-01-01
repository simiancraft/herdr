import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';

const LINE_H = 32;
/** What a link needs beside its words: the edges, the icon, and the gap after it. */
const LINK_CHROME_W = 2 * SPACE.s8 + 2 * RULE.hairline + ICON_SIZE.sm + SPACE.s5;

interface HelpersBelow {
  /** Those that need the person, and those that failed. */
  readonly alerts?: readonly Body[] | undefined;
  readonly failed?: readonly Body[] | undefined;
}

/** How many lines the links of a card take: two where its room does not hold both side by side. */
export function helperLinkLines(helpers: HelpersBelow, room: number): number {
  const widths = linksOf(helpers, room).map(({ label }) => linkWidth(label));
  const beside = widths.reduce((sum, width) => sum + width, (widths.length - 1) * SPACE.s6);
  return beside > room ? widths.length : Math.min(1, widths.length);
}

/** Leads from a planet's card to the helpers that need the person, and to those that failed. */
export function renderHelperLinks(
  t: UiTokens,
  parent: Body,
  helpers: HelpersBelow,
  place: { readonly room: number; readonly lines: number },
  handlers: UniverseViewHandlers,
): NativeElement {
  return h_flex()
    .w_full()
    .h(place.lines * LINE_H)
    .flex_wrap()
    .justify_center()
    .items_center()
    .gap_x(SPACE.s6)
    .children(
      linksOf(helpers, place.room).map(({ group, asks, label }) => {
        const first = group[0] as Body;
        return button(t, {
          id: `helper-${parent.id}-${first.id}`,
          icon: asks ? ICONS.attention : ICONS.failed,
          label,
          tone: asks ? 'attention' : 'danger',
          size: 'sm',
          tooltip: group.map((m) => m.label).join(', '),
          onClick: (cx) => {
            cx.stop_propagation();
            handlers.onSelectPlanet(first.id, cx);
          },
        });
      }),
    );
}

function linksOf({ alerts = [], failed = [] }: HelpersBelow, room: number) {
  return [
    { group: alerts, asks: true },
    { group: failed, asks: false },
  ]
    .filter(({ group }) => group.length > 0)
    .map(({ group, asks }) => ({ group, asks, label: linkLabel(group, asks, room) }));
}

// One helper by its name, and where that is too long as a number, like several of them.
function linkLabel(group: readonly Body[], asks: boolean, room: number): string {
  const one = group.length === 1;
  const does = asks ? (one ? 'needs you' : 'need you') : 'failed';
  const named = `${group[0]?.label} ${does}`;
  return one && linkWidth(named) <= room
    ? named
    : `${group.length} ${one ? 'helper' : 'helpers'} ${does}`;
}

function linkWidth(label: string): number {
  return LINK_CHROME_W + textWidth(label, TEXT_SIZE.compact);
}
