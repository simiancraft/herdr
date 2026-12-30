import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatBodyStatusBadgeText } from '../model/format/agent.ts';
import { STATUS_PRESENTATION } from '../model/presentation.ts';
import type { AgentStatus } from '../model/types.ts';
import { toneColor, toneFillColor, type UiTokens } from '../ui/tokens.ts';

/** Status badge that always pairs color with a distinct glyph and text label. */
export function statusBadge(
  t: UiTokens,
  status: AgentStatus,
  options?: { compact?: boolean; suffix?: string; tooltip?: string; lastKnown?: boolean },
): NativeElement {
  const meta = STATUS_PRESENTATION[status];
  const color = toneColor(t, meta.tone);
  const fill = toneFillColor(t, meta.fillTone);
  const text = formatBodyStatusBadgeText(meta.label, options);
  return h_flex()
    .flex_none()
    .items_center()
    .gap(5)
    .px(options?.compact ? 5 : 7)
    .py(2)
    .bg(fill)
    .border(1)
    .border_color(color)
    .text_size(11.5)
    .font_semibold()
    .text_color(color)
    .when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? ''))
    .child(meta.glyph)
    .child(
      text.secondary !== null
        ? v_flex()
            .gap(1)
            .child(div().child(text.primary))
            .child(div().text_size(9.5).font_medium().text_color(t.textMuted).child(text.secondary))
        : text.primary,
    );
}
