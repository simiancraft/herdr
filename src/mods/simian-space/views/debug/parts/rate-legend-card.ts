import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
/**
 * Miniature token-rate comparison legend card (`Active`, `Idle`, or `Not reported`)
 * built on `ui/card.ts` for the Debug orbital stage.
 */

import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { card } from '../../../ui/card.ts';
import { CONTROL, OPACITY, RULE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { buildEllipseArc } from './orbit-arc.ts';

const LEGEND_STAGE_W = 96;
const LEGEND_STAGE_H = 44;
const LEGEND_RX = 38;
const LEGEND_RY = 14;
const LEGEND_DOT_SIZE = 10;
const LEGEND_DOT_HALF = 5;
const LEGEND_BADGE_HALF = 7;
const LEGEND_PLANET_HALF = 8;
const LEGEND_SPIN_SIZE = 36;
const LEGEND_SPIN_HALF = 18;
const LEGEND_SPIN_PERIOD_MS = 2400;

type RateLegendKind = 'active' | 'idle' | 'not-reported';

export interface RateLegendCardOptions {
  readonly title: string;
  readonly subtitle: string;
  readonly kind: RateLegendKind;
  readonly orbitSpinSvg: string | null;
  readonly reducedMotion: boolean;
}

/** Renders one token-rate legend comparison card using `card`. */
export function renderRateLegendCard(t: UiTokens, options: RateLegendCardOptions): NativeElement {
  const { title, subtitle, kind, orbitSpinSvg, reducedMotion } = options;

  return card(t, {
    surface: 'panel',
    tone: kind === 'not-reported' ? 'warning' : 'neutral',
    fullWidth: false,
    padding: 'sm',
    gap: 'tiny',
    headerZone: div().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.text).child(title),
    contentZone: renderLegendStage(t, kind, orbitSpinSvg, reducedMotion),
    footerZone: div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.mini)
      .text_color(t.textDim)
      .child(subtitle),
  });
}

function renderLegendStage(
  t: UiTokens,
  kind: RateLegendKind,
  orbitSpinSvg: string | null,
  reducedMotion: boolean,
): NativeElement {
  const paint = globalThis.window.paint_path.bind(globalThis.window);
  const cx = LEGEND_STAGE_W * 0.5;
  const cy = LEGEND_STAGE_H * 0.5;
  const dashed = kind === 'not-reported';
  const trackColor = kind === 'active' ? t.cyan : kind === 'idle' ? t.idle : t.blocked;

  return div()
    .relative()
    .w(LEGEND_STAGE_W)
    .h(LEGEND_STAGE_H)
    .bg(t.canvasBg)
    .child(
      paint(buildEllipseArc(cx, cy, LEGEND_RX, LEGEND_RY, 'back', dashed), trackColor)
        .absolute()
        .inset_0()
        .opacity(OPACITY.ringSubtle),
    )
    .child(
      div()
        .w(CONTROL.glyphSlotW)
        .h(CONTROL.glyphSlotW)
        .rounded_full()
        .bg(t.working)
        .border(RULE.hairline)
        .border_color(t.cyan)
        .absolute()
        .left(cx - LEGEND_PLANET_HALF)
        .top(cy - LEGEND_PLANET_HALF),
    )
    .child(
      paint(buildEllipseArc(cx, cy, LEGEND_RX, LEGEND_RY, 'front', dashed), trackColor)
        .absolute()
        .inset_0()
        .opacity(OPACITY.ringLegendFront),
    )
    .when(kind === 'active' && orbitSpinSvg !== null && !reducedMotion, (el) =>
      el.child(
        svg(orbitSpinSvg ?? '')
          .w(LEGEND_SPIN_SIZE)
          .h(LEGEND_SPIN_SIZE)
          .absolute()
          .left(cx - LEGEND_SPIN_HALF)
          .top(cy - LEGEND_SPIN_HALF)
          .text_color(t.cyan)
          .spin(LEGEND_SPIN_PERIOD_MS),
      ),
    )
    .child(renderLegendMarker(t, kind, cx, cy));
}

function renderLegendMarker(
  t: UiTokens,
  kind: RateLegendKind,
  cx: number,
  cy: number,
): NativeElement {
  if (kind === 'active') {
    return div()
      .w(LEGEND_DOT_SIZE)
      .h(LEGEND_DOT_SIZE)
      .rounded_full()
      .bg(t.cyan)
      .absolute()
      .left(cx + LEGEND_RX - LEGEND_DOT_HALF)
      .top(cy - LEGEND_DOT_HALF);
  }
  if (kind === 'idle') {
    return div()
      .w(LEGEND_DOT_SIZE)
      .h(LEGEND_DOT_SIZE)
      .rounded_full()
      .bg(t.idle)
      .border(RULE.hairline)
      .border_color(t.textMuted)
      .absolute()
      .left(cx + LEGEND_RX - LEGEND_DOT_HALF)
      .top(cy - LEGEND_DOT_HALF);
  }
  return div()
    .w(CONTROL.alertBadgeSmSize)
    .h(CONTROL.alertBadgeSmSize)
    .rounded_full()
    .bg(t.canvasBg)
    .border(RULE.medium)
    .border_color(t.blocked)
    .flex()
    .items_center()
    .justify_center()
    .text_size(TEXT_SIZE.tiny)
    .font_semibold()
    .text_color(t.blocked)
    .absolute()
    .left(cx + LEGEND_RX - LEGEND_BADGE_HALF)
    .top(cy - LEGEND_BADGE_HALF)
    .child('?');
}
