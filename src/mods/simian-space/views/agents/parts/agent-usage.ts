import { v_flex } from 'gpui-base';
import { type Color, div } from 'gpui-kit';
import {
  contextShare,
  totalRate,
  type usageSummary,
  usageText,
} from '../../../model/format/usage.ts';
import type { Body } from '../../../model/types.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

export function agentUsage(
  t: UiTokens,
  body: Body,
  scale: ReturnType<typeof usageSummary> | undefined,
) {
  const share = contextShare(body);
  const total = totalRate(body);
  const copy = usageText(body);
  const ink = share !== null && share >= 0.8 ? t.contextFull : t.text;
  const line = (text: string, color: Color) =>
    div().text_size(TEXT_SIZE.caption).text_color(color).truncate().child(text);
  const bar = (fraction: number, color: Color) =>
    div()
      .w(152)
      .h(SPACE.s3)
      .bg(t.borderStrong)
      .child(
        div()
          .h_full()
          .w(fraction > 0 ? Math.max(1, 152 * Math.min(1, fraction)) : 0)
          .bg(color),
      );
  const comparison = scale?.highest
    ? `Compared with the busiest agent, ${scale.highest.label}`
    : 'Read and Written compared with the busiest agent';
  const block = v_flex().min_w(SPACE.s0).gap(SPACE.s2).tooltip(`${copy.tip}\n${comparison}`);
  block.child(line(copy.context, ink));
  block.child(bar(share ?? 0, share !== null && share >= 0.8 ? t.contextFull : t.cyan));
  block.child(
    line(
      total === null && !body.rateLabel
        ? 'Read · Written not reported'
        : body.rates
          ? `${copy.compact} / min`
          : copy.compact,
      t.text,
    ),
  );
  block.child(bar(scale?.peak ? (total ?? 0) / scale.peak : 0, t.discrepancy));
  return block;
}
