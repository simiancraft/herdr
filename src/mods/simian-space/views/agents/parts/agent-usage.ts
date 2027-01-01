import { v_flex } from 'gpui-base';
import { type Color, div } from 'gpui-kit';
import { charsPerLine } from '../../../model/format/lines.ts';
import {
  contextShare,
  rateLine,
  totalRate,
  type usageSummary,
  usageText,
} from '../../../model/format/usage.ts';
import type { Body } from '../../../model/types.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** What the narrowest card and the narrowest tile leave for one line, at 360 px. */
const CARD_ROOM_W = 230;

/** Context and tokens, each with its bar. The rates are written so that `room` holds them whole. */
export function agentUsage(
  t: UiTokens,
  body: Body,
  scale: ReturnType<typeof usageSummary> | undefined,
  room: number = CARD_ROOM_W,
) {
  const share = contextShare(body);
  const total = totalRate(body);
  const copy = usageText(body);
  const ink = share !== null && share >= 0.8 ? t.contextFull : t.text;
  const line = (text: string, color: Color) =>
    div().text_size(TEXT_SIZE.caption).text_color(color).truncate().child(text);
  // An empty bar would read as zero, so an unknown share leaves its place empty.
  const bar = (fraction: number | null, color: Color) => {
    const place = div().w(152).h(SPACE.s3);
    if (fraction === null) return place;
    return place.bg(t.borderStrong).child(
      div()
        .h_full()
        .w(fraction > 0 ? Math.max(1, 152 * Math.min(1, fraction)) : 0)
        .bg(color),
    );
  };
  const comparison = scale?.highest
    ? `Compared with the busiest agent, ${scale.highest.label}`
    : 'Read and Written compared with the busiest agent';
  const block = v_flex().min_w(SPACE.s0).gap(SPACE.s2).tooltip(`${copy.tip}\n${comparison}`);
  block.child(line(copy.context, ink));
  block.child(bar(share, share !== null && share >= 0.8 ? t.contextFull : t.cyan));
  block.child(line(rateLine(body, charsPerLine(room, TEXT_SIZE.caption)), t.text));
  block.child(bar(total === null ? null : scale?.peak ? total / scale.peak : 0, t.discrepancy));
  return block;
}
