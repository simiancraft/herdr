/**
 * Toggle / filter chip pill preserving exact element tree compatibility with
 * scan mode, event filter, and branch tab call sites.
 */

import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { ToggleOptions } from './toggle.ts';
import { toggle } from './toggle.ts';
import type { UiTokens } from './tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from './tokens.ts';

interface ToggleChipBadge {
  id?: string;
  text: string;
  color: Color;
  fill: Color;
  border: Color;
}

export interface ToggleChipOptions {
  id: string;
  label: string;
  active: boolean;
  icon?: string | null;
  tooltip?: string;
  badge?: ToggleChipBadge | null;
  compact?: boolean;
  focused?: boolean;
  onClick: (cx: Context) => void;
}

/**
 * Pressable toggle chip wrapping `toggle` with an optional counter badge slot.
 */
export function toggleChip(t: UiTokens, options: ToggleChipOptions): NativeElement {
  const badge = options.badge ?? null;
  let badgeZone: NativeElement | null = null;
  if (badge !== null) {
    const badgeEl = div()
      .px(SPACE.s5)
      .py(SPACE.s1)
      .bg(badge.fill)
      .border(RULE.hairline)
      .border_color(badge.border)
      .text_size(TEXT_SIZE.tag)
      .font_semibold()
      .text_color(badge.color)
      .child(badge.text);
    if (badge.id !== undefined) {
      badgeEl.id(badge.id);
    }
    badgeZone = badgeEl;
  }

  const toggleOptions: ToggleOptions = {
    id: options.id,
    label: options.label,
    pressed: options.active,
    size: options.compact === true ? 'sm' : 'md',
    tone: 'cyan',
    icon: options.icon ?? null,
    badgeZone,
    focused: options.focused === true,
    onClick: options.onClick,
  };
  if (options.tooltip !== undefined) {
    toggleOptions.tooltip = options.tooltip;
  }
  return toggle(t, toggleOptions);
}
