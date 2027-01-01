import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { orderedMoons } from '../model/body/moon-rings.ts';
import { STATUS_PRESENTATION } from '../model/presentation.ts';
import type { Body } from '../model/types.ts';
import { MOON_LINE_W, RULE, toneColor, type UiTokens } from '../ui/tokens.ts';

export function moonLine(
  t: UiTokens,
  parent: Body,
  moons: readonly Body[],
  height: number,
  zone: string,
  selected: string | null,
  picture: (body: Body, size: number) => NativeElement,
  choose: (id: string, cx: Context) => void,
  zoom: (id: string, cx: Context) => void,
) {
  const slots = Math.max(1, Math.floor(height / 24));
  const count = moons.length > slots ? slots - 1 : moons.length;
  const line = v_flex().w(MOON_LINE_W).flex_none().items_center();
  for (const moon of orderedMoons(moons).slice(0, count)) {
    const id = zone === 'tree' ? `tree-moon-${moon.id}` : `${zone}-moon-link-${moon.id}`;
    const status = STATUS_PRESENTATION[moon.status];
    const label = `${moon.label} · ${status.label}`;
    line.child(
      onPressClick(
        h_flex()
          .id(id)
          .size(24)
          .flex_none()
          .items_center()
          .justify_center()
          .cursor_pointer()
          .accessibility_label(label)
          .tooltip(label)
          .border(RULE.hairline)
          .border_l(3)
          .border_color(selected === moon.id ? t.cyan : toneColor(t, status.tone))
          .hover((el) => el.bg(t.hoverBg).border_color(t.cyanMuted))
          .child(picture(moon, 17)),
        id,
        (e, cx) => ((e.click_count ?? 1) >= 2 ? zoom(moon.id, cx) : choose(moon.id, cx)),
      ),
    );
  }
  if (moons.length > count) {
    const id = `${zone}-more-${parent.id}`;
    line.child(
      onPressClick(
        h_flex()
          .id(id)
          .size(24)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_color(t.text)
          .text_size(11)
          .tooltip('View all moons')
          .hover((el) => el.bg(t.hoverBg))
          .child(`+${moons.length - count}`),
        id,
        (_, cx) => zoom(parent.id, cx),
        { stopMouseDown: true },
      ),
    );
  }
  return line;
}
