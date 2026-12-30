import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatTokens } from '../model/format/agent.ts';
import { contextBand } from '../model/select/scan.ts';
import type { UiTokens } from '../ui/tokens.ts';

/** Segmented context capacity indicator; explicitly renders unknown when capacity is missing. */
export function contextMeter(
  t: UiTokens,
  used: number | null,
  capacity: number | null,
  compact = false,
): NativeElement {
  const band = contextBand(used, capacity);
  const known = band !== 'unknown' && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const barColor: Color =
    band === 'unknown'
      ? t.textDim
      : band === 'full'
        ? t.contextFull
        : band === 'warm'
          ? t.cyan
          : t.working;
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : 'Unknown';

  const segNodes: NativeElement[] = [];
  for (let i = 0; i < segments; i += 1) {
    const active = known && i < filled;
    segNodes.push(
      div()
        .h(compact ? 4 : 5)
        .flex_1()
        .border(1)
        .border_color(active ? barColor : t.hairline)
        .when(active, (el) => el.bg(barColor)),
    );
  }

  return v_flex()
    .w_full()
    .gap(3)
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .text_size(11)
        .child(div().text_color(t.textDim).child('CTX'))
        .child(
          div()
            .font_medium()
            .text_color(known ? t.textMuted : t.textDim)
            .child(label),
        ),
    )
    .child(h_flex().w_full().gap(2).children(segNodes));
}
