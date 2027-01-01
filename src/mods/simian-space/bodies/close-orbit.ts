import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { PathTrace } from '../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import { ART } from '../model/assets.ts';
import type { MoonRings } from '../model/body/moon-rings.ts';
import { mapTokensPerMinute, modelScale } from '../model/body/orbit-rate.ts';
import { bodyWords } from '../model/format/agent.ts';
import { usageText } from '../model/format/usage.ts';
import type { InSight } from '../model/in-sight.ts';
import type { Body } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { moonLine } from './moon-line.ts';

export interface SystemPictures {
  rings: MoonRings;
  still: (body: Body, size: number) => NativeElement;
  planet: (body: Body, size: number) => NativeElement;
  glideMs?: number;
  /** The same pictures for a place that can be scrolled out of view: they turn only while seen. */
  within?: (inSight: InSight | undefined) => SystemPictures;
  phase: (body: Body, radius: number) => number;
}
export function closeOrbit(
  t: UiTokens,
  body: Body,
  moons: readonly Body[],
  frame: number,
  worlds: SystemPictures,
  select: (id: string, cx: Context) => void,
  zone: string,
  zoom: (id: string, cx: Context) => void,
  selected: string | null = null,
) {
  const width = frame - 28;
  const center = width / 2;
  const { diameter, rings } = worlds.rings.layout(body, moons, width);
  const display = div().relative().flex_none().size(width);
  const unknown = PathTrace.stroke(1, [3, 6]);
  for (const ring of rings) {
    if (mapTokensPerMinute(ring.moon) === null) {
      const r = ring.radius;
      unknown
        .move_to(center - r, center)
        .arc_to(r, r, 0, false, true, center + r, center)
        .arc_to(r, r, 0, false, true, center - r, center);
      continue;
    }
    const side = (ring.radius * 256) / 113;
    display.child(
      svg(ART.orbit)
        .absolute()
        .left(center - side / 2)
        .top(center - side / 2)
        .size(side)
        .text_color(t.textMuted),
    );
  }
  if (!unknown.empty)
    display.child(
      globalThis.window.paint_path(unknown.build(), t.textMuted).absolute().inset_0().opacity(0.38),
    );
  const planetSize = rings.length
    ? diameter
    : Math.round(width * (zone === 'system' ? 0.55 * modelScale(body) : 0.82));
  display.child(
    div()
      .absolute()
      .top(center - planetSize / 2)
      .left(center - planetSize / 2)
      .child(worlds.planet(body, planetSize)),
  );
  for (const ring of rings) {
    const { moon, radius, size } = ring;
    const angle = ring.angle + worlds.phase(moon, radius);
    display.child(
      onPressClick(
        div()
          .id(`${zone}-moon-${moon.id}`)
          .absolute()
          .left(center + Math.cos(angle) * radius - size / 2)
          .top(center + Math.sin(angle) * radius - size / 2)
          .when(Boolean(worlds.glideMs) && moon.status === 'working', (el) =>
            el
              .transition('left', { duration: worlds.glideMs ?? 0, easing: 'linear' })
              .transition('top', { duration: worlds.glideMs ?? 0, easing: 'linear' }),
          )
          .size(size)
          .rounded_full()
          .cursor_pointer()
          .tooltip(`${bodyWords(moon)} · ${usageText(moon).compact}`),
        `${zone}-moon-${moon.id}`,
        (e, cx) => ((e.click_count ?? 1) >= 2 ? zoom(moon.id, cx) : select(moon.id, cx)),
      ).child(worlds.planet(moon, size)),
    );
  }
  const row = h_flex().h(frame).w(frame).items_center().flex_none().child(display);
  if (moons.length)
    row.child(moonLine(t, body, moons, frame, zone, selected, worlds.still, select, zoom));
  return row;
}
