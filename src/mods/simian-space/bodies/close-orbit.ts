import { type Context, div, type NativeElement, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { ART } from '../model/assets.ts';
import { modelScale } from '../model/body/orbit-rate.ts';
import { bodyLabel } from '../model/format/agent.ts';
import { usageText } from '../model/format/usage.ts';
import type { Body } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';

export interface SystemPictures {
  planet: (body: Body, size: number) => NativeElement;
  phase: (body: Body) => number;
}
export function closeOrbit(
  t: UiTokens,
  body: Body,
  moons: readonly Body[],
  frame: number,
  worlds: SystemPictures,
  select: (id: string, cx: Context) => void,
  zone: string,
) {
  const center = frame / 2;
  const satellites = moons.slice(0, 6);
  const base = frame * (satellites.length ? 0.228 : 0.55);
  const magnified = zone === 'inspector' || zone === 'zoom';
  const diameter = Math.round(
    magnified ? frame * (satellites.length ? 0.6 : 0.82) : base * modelScale(body),
  );
  const display = div().relative().flex_none().size(frame);
  if (satellites.length)
    display.child(
      svg(ART.orbit)
        .absolute()
        .left(frame * (magnified ? 0.09 : 0.16))
        .top(frame * (magnified ? 0.09 : 0.16))
        .size(frame * (magnified ? 0.82 : 0.68))
        .text_color(t.borderStrong),
    );
  display.child(
    div()
      .absolute()
      .top(center - diameter / 2)
      .left(center - diameter / 2)
      .child(worlds.planet(body, diameter)),
  );
  for (const [i, moon] of satellites.entries()) {
    const angle = (i / satellites.length) * 2 * Math.PI - Math.PI / 4 + worlds.phase(moon);
    const radius = frame * (magnified ? 0.41 : 0.34);
    const size = Math.round((magnified ? frame * 0.12 : base) * modelScale(moon));
    display.child(
      onPressClick(
        div()
          .id(`${zone}-moon-${moon.id}`)
          .absolute()
          .left(center + Math.cos(angle) * radius - size / 2)
          .top(center + Math.sin(angle) * radius - size / 2)
          .size(size)
          .rounded_full()
          .cursor_pointer()
          .tooltip(`${bodyLabel(moon)} · ${usageText(moon).compact}`),
        `${zone}-moon-${moon.id}`,
        (_e, cx) => select(moon.id, cx),
      ).child(worlds.planet(moon, size)),
    );
  }
  return display;
}
