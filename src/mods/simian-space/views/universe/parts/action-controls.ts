import type { Context, NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { attentionWords } from '../../../model/format/fleet.ts';
import { breakAtDots } from '../../../model/format/lines.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../../ui/tokens.ts';

/** What the counter badge needs beside its words: the edges, the icon, and the gap after it. */
const MARK_CHROME_W = 2 * SPACE.s7 + ICON_SIZE.sm + SPACE.s5;

/** Attention counter badge of machine and system cards; its words take a second line in a small `room`. */
export function requestMark(
  t: UiTokens,
  count: number,
  unavailable = false,
  options?: { id?: string; tooltip?: string | null; failed?: number; room?: number },
): NativeElement {
  const shown = attentionWords(count, unavailable, options);
  const room = (options?.room ?? Number.POSITIVE_INFINITY) - MARK_CHROME_W;
  return badge(t, {
    variant: 'soft',
    tone: count ? 'warning' : 'danger',
    size: 'lg',
    icon: shown?.icon,
    label: breakAtDots(shown?.text ?? '', (line) => textWidth(line, TEXT_SIZE.body) <= room),
    ...(options?.id !== undefined ? { id: options.id } : {}),
    ...(options?.tooltip !== null && options?.tooltip !== undefined
      ? { tooltip: options.tooltip }
      : {}),
  });
}

/** Room that `drillButton` needs, with the gap before it. */
export function drillButtonRoom(what: string): number {
  return 2 * SPACE.s9 + ICON_SIZE.lg + 2 * SPACE.s6 + textWidth(what, TEXT_SIZE.lead);
}

/** Non-bubbling focus-icon button that drills into a machine or system card. */
export function drillButton(
  t: UiTokens,
  id: string,
  what: string,
  tooltip: string,
  action: (cx: Context) => void,
): NativeElement {
  return button(t, {
    variant: 'inline',
    id,
    icon: ICONS.zoom,
    label: what,
    tooltip,
    onClick: action,
  }).accessibility_label(tooltip);
}
