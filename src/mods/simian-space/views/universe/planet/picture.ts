import { type Context, div, type NativeElement, type Path } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { PathTrace } from '../../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import type { SystemPictures } from '../../../bodies/close-orbit.ts';
import { ICONS } from '../../../model/assets.ts';
import { mapTokensPerMinute } from '../../../model/body/orbit-rate.ts';
import { bodyWords, formatMoonSatelliteTooltip } from '../../../model/format/agent.ts';
import { callSign, STATUS_PRESENTATION } from '../../../model/presentation.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { summarizeHelpersBelow } from '../../../model/select/subtree.ts';
import type { Body } from '../../../model/types.ts';
import { iconDisc } from '../../../ui/icon-disc.ts';
import { CONTROL, RULE, SPACE, type UiTokens } from '../../../ui/tokens.ts';

const HIT_MIN = 32;
/** How far the sign of a moon stands out of its ring. */
const SIGN_OUT = SPACE.s4;

/** The planet at its largest, with its moons on rings of their own. It says nothing in words. */
export function renderPlanetPicture(props: {
  readonly t: UiTokens;
  readonly planet: Body;
  readonly moons: readonly Body[];
  readonly index: SnapshotIndex;
  readonly frame: number;
  readonly pictures: SystemPictures;
  readonly inspectedId: string | undefined;
  readonly onClick: (bodyId: string, count: number, cx: Context) => void;
}): NativeElement {
  const { t, planet, moons, index, frame, pictures, onClick } = props;
  const center = frame / 2;
  const { diameter, rings } = pictures.rings.around(planet, moons, frame);
  const display = div().id('planet-picture').relative().flex_none().size(frame);
  const solid = rings.filter(({ moon }) => mapTokensPerMinute(moon) !== null);
  const dashed = rings.filter(({ moon }) => mapTokensPerMinute(moon) === null);
  for (const path of [ringPath(solid, center, false), ringPath(dashed, center, true)]) {
    if (path === null) continue;
    display.child(globalThis.window.paint_path(path, t.borderStrong).absolute().inset_0());
  }
  display.child(
    div()
      .absolute()
      .left(center - diameter / 2)
      .top(center - diameter / 2)
      .child(pictures.planet(planet, diameter)),
  );
  const satellites = rings.map((ring) => {
    const waiting = summarizeHelpersBelow(ring.moon.id, index).blocked.length;
    const own = callSign(ring.moon);
    // A moon whose own helpers wait calls for them, unless it has failed itself.
    const sign =
      waiting > 0 && ring.moon.status !== 'error' ? { icon: ICONS.attention, quiet: false } : own;
    return { ...ring, waiting, sign, asks: sign !== undefined && !sign.quiet };
  });
  // Where two pass each other, the one that needs a person is on top.
  satellites.sort((a, b) => Number(a.asks) - Number(b.asks));
  for (const { moon, radius, size, angle: start, waiting, sign, asks } of satellites) {
    const id = `planet-moon-${moon.id}`;
    const angle = start + pictures.phase(moon, radius);
    const selected = props.inspectedId === moon.id;
    const hit = Math.max(HIT_MIN, size + 6);
    const status = STATUS_PRESENTATION[moon.status];
    const tone = moon.status === 'error' ? t.error : sign?.quiet === true ? t.done : t.blocked;
    display.child(
      onPressClick(
        div()
          .id(id)
          .absolute()
          .left(center + Math.cos(angle) * radius - hit / 2)
          .top(center + Math.sin(angle) * radius - hit / 2)
          .when(Boolean(pictures.glideMs) && moon.status === 'working', (el) =>
            el
              .transition('left', { duration: pictures.glideMs ?? 0, easing: 'linear' })
              .transition('top', { duration: pictures.glideMs ?? 0, easing: 'linear' }),
          )
          .flex()
          .items_center()
          .justify_center()
          .size(hit)
          .rounded_full()
          .border(selected || asks ? RULE.strong : RULE.hairline)
          .border_color(selected ? t.cyan : asks ? tone : t.transparent)
          .cursor_pointer()
          .hover((s) => s.border_color(t.cyan))
          .accessibility_label(`Inspect ${bodyWords(moon)}`)
          .tooltip(formatMoonSatelliteTooltip(moon.label, status.label, waiting)),
        id,
        (event, cx) => onClick(moon.id, event.click_count ?? 1, cx),
      )
        .child(pictures.planet(moon, size))
        .children(
          selected && asks
            ? [div().absolute().size(size).rounded_full().border(RULE.strong).border_color(tone)]
            : [],
        )
        .children(
          sign === undefined
            ? []
            : [
                iconDisc({
                  icon: sign.icon,
                  side: CONTROL.alertBadgeSmSize,
                  fill: tone,
                  ink: t.canvasBg,
                })
                  .absolute()
                  .top(-SIGN_OUT)
                  .right(-SIGN_OUT),
              ],
        ),
    );
  }
  return display;
}

/** Keeps the picture's place while no pictures are there. */
export function renderPictureSlot(frame: number): NativeElement {
  return div().id('planet-picture').flex_none().size(frame);
}

function ringPath(
  rings: readonly { readonly radius: number }[],
  center: number,
  dashed: boolean,
): Path | null {
  if (rings.length === 0) return null;
  const stroke = PathTrace.stroke(1, dashed ? [3, 6] : []);
  for (const { radius: r } of rings) {
    stroke.circle(center, center, r);
  }
  return stroke.build();
}
