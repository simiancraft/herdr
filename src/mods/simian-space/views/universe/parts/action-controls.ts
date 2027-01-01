import type { Context, NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { attentionWords } from '../../../model/format/fleet.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

/** Compact attention counter badge used on machine and system cards. */
export function requestMark(
  t: UiTokens,
  count: number,
  unavailable = false,
  options?: { id?: string; tooltip?: string | null; failed?: number },
): NativeElement {
  const shown = attentionWords(count, unavailable, options);
  return badge(t, {
    variant: 'soft',
    tone: count ? 'warning' : 'danger',
    size: 'lg',
    icon: shown?.icon,
    label: shown?.text ?? '',
    ...(options?.id !== undefined ? { id: options.id } : {}),
    ...(options?.tooltip !== null && options?.tooltip !== undefined
      ? { tooltip: options.tooltip }
      : {}),
  });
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
