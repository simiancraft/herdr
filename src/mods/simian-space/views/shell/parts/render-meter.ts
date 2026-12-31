/**
 * Fixed-width render-time meter pill shown in the shell HUD overlay whenever
 * the FPS HUD is active (on every screen, not only Debug).
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatRenderMeterLabel, type RenderMeterSnapshot } from '../../../model/render-meter.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { TOP_BAR_H } from '../layout.ts';

const METER_WIDTH_PX = 296;
const FPS_HUD_TOP_PX = TOP_BAR_H + 8;
const METER_TOP_BELOW_FPS_PX = TOP_BAR_H + 148;

export interface RenderMeterHudProps {
  readonly t: UiTokens;
  readonly snapshot: RenderMeterSnapshot;
  /** Native FPS monitor element when the active tab does not already mount its own (non-Debug). */
  readonly fpsMonitor?: NativeElement;
}

/**
 * Renders the fixed-width render-time meter pill directly beneath the native FPS monitor
 * (and mounts the supplied native FPS monitor on non-Debug screens so the HUD is consistent
 * across every tab with zero overlap).
 */
export function renderHudMeterOverlay(props: RenderMeterHudProps): NativeElement {
  const { t, snapshot, fpsMonitor } = props;
  const pill = div()
    .absolute()
    .top(METER_TOP_BELOW_FPS_PX)
    .right(SPACE.s12)
    .child(renderMeterPill(t, snapshot));

  if (fpsMonitor === undefined) {
    return div().id('shell-render-hud').absolute().inset_0().child(pill);
  }

  return v_flex()
    .id('shell-render-hud')
    .absolute()
    .inset_0()
    .child(div().absolute().top(FPS_HUD_TOP_PX).right(SPACE.s12).child(fpsMonitor))
    .child(pill);
}

/** Renders the standalone fixed-width render-time pill with ok / amber (>16 ms) / red (>35 ms) styling. */
function renderMeterPill(t: UiTokens, snapshot: RenderMeterSnapshot): NativeElement {
  const borderColor =
    snapshot.tone === 'red' ? t.error : snapshot.tone === 'amber' ? t.blocked : t.hairline;
  const textColor =
    snapshot.tone === 'red' ? t.error : snapshot.tone === 'amber' ? t.blocked : t.textMuted;

  return div()
    .id('shell-render-meter')
    .w(METER_WIDTH_PX)
    .px(SPACE.s8)
    .py(SPACE.s4)
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(borderColor)
    .text_size(TEXT_SIZE.tag)
    .text_color(textColor)
    .whitespace_nowrap()
    .tooltip(
      'Script render time: last render, worst in last 5 s, and slowest zone (amber >16 ms, red >35 ms; host limit 50 ms)',
    )
    .child(formatRenderMeterLabel(snapshot));
}
