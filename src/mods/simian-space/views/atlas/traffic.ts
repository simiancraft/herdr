import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { PathTrace } from '../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import { onPointed } from '../../../../lib/simian-herdr-ui/adapter/pointed.ts';
import { recentRoutes } from '../../model/traffic.ts';
import { dot } from '../../ui/dot.ts';
import { OPACITY, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { AtlasProps, Mark } from './index.ts';
import { leftEdge } from './projection.ts';
import { alpha } from './spiral.ts';

/** What the words below the map take, with their margins. */
const WORDS_ROOM = 270;
/** Every message takes this long for its way, however long the way is. */
const TRIP_MS = 4800;
/** A third of a line's strength, in its color: Herdr paints a path without the opacity around it. */
const QUIET_LINE = '3a';

/** Between two renders Herdr glides each message on; `sinceMs` is the time since the last one. */
export function traffic(
  p: AtlasProps,
  marks: ReadonlyMap<string, Mark>,
  glideMs: number,
  sinceMs: number,
  /** The words keep to the left of this, where the panel of a chosen place may begin. */
  free: number,
): NativeElement {
  const layer = div().absolute().inset_0();
  const routes = recentRoutes(p.snapshot.exchanges, p.nowMs);
  /** Its two ends stay marked for as long as its column is open. */
  const opened = p.selection.kind === 'exchange' ? p.selection.exchangeId : null;
  let drawn = 0;
  for (const { items, strength } of routes) {
    const latest = items[0];
    if (!latest || drawn >= 12) break;
    const a = marks.get(`world/${latest.fromId}`),
      b = marks.get(`world/${latest.toId}`);
    if (
      !(a && b) ||
      Math.max(a.x, b.x) < leftEdge(p) ||
      Math.min(a.x, b.x) > p.canvasWidth ||
      Math.max(a.y, b.y) < 0 ||
      Math.min(a.y, b.y) > p.canvasHeight
    )
      continue;
    const length = Math.hypot(a.x - b.x, a.y - b.y);
    if (length < a.radius + b.radius + 12) continue;
    drawn++;
    const active = items.some(({ id }) => id === p.hoveredMessage || id === opened);
    a.endpoint = true;
    b.endpoint = true;
    if (active) {
      a.hoveredEndpoint = true;
      b.hoveredEndpoint = true;
    }
    // Under a question messages step back with the planets, but for the one that is pointed at.
    const stepsBack = !!p.lens && !active;
    const opacity = Math.min(1, strength * 5);
    const path = PathTrace.stroke((active ? 3 : 1) + strength * 4)
      .move_to(a.x, a.y)
      .line_to(b.x, b.y);
    layer.child(
      globalThis.window
        .paint_path(path.build(), alpha(p.t.cyan, active ? 'ff' : stepsBack ? QUIET_LINE : 'ab'))
        .absolute()
        .inset_0()
        .opacity(opacity),
    );
    p.animate();
    const dots = items.slice(0, 3);
    for (const [i, msg] of dots.entries()) {
      const u = (p.motionTime / TRIP_MS + (i + 0.5) / dots.length) % 1;
      // The last step goes all the way to the receiver.
      const way = u + glideMs / TRIP_MS < 1 ? u : 1;
      const frac = msg.fromId === latest.fromId ? way : 1 - way;
      // Back to the sender at once. Without any transition, the next step would jump, too.
      const stepMs = u * TRIP_MS < sinceMs ? 1 : glideMs;
      const v = (a.radius + 5 + frac * (length - a.radius - b.radius - 10)) / length;
      const x = a.x + v * (b.x - a.x),
        y = a.y + v * (b.y - a.y);
      if (x < leftEdge(p) || y < 0 || x > p.canvasWidth || y > p.canvasHeight) continue;
      p.visibleMessage?.(msg.id);
      const hold = p.camera.hold?.();
      layer.child(
        onPressClick(
          onPointed(
            div()
              .absolute()
              .id(`traffic-${msg.id}`)
              .left(x - 12)
              .top(y - 12)
              .when(glideMs > 0, (el) =>
                el
                  .transition('left', { duration: stepMs, easing: 'linear' })
                  .transition('top', { duration: stepMs, easing: 'linear' }),
              )
              .size(24)
              .cursor_pointer()
              .flex()
              .items_center()
              .justify_center(),
            msg.id === p.hoveredMessage,
            (over, cx) => {
              if (over && p.overRail) return;
              p.freeze(msg.id, over);
              cx.notify();
            },
          ),
          `traffic-${msg.id}`,
          (_ev, cx) => {
            if (p.camera.click()) p.select({ kind: 'exchange', exchangeId: msg.id }, cx);
          },
          {
            onMouseDown: () => {
              hold?.();
              if (msg.id === p.hoveredMessage) p.messagePress.id = msg.id;
            },
          },
        )
          .tooltip(
            [
              `${a.site.name} and ${b.site.name} · ${items.length} ${items.length === 1 ? 'message' : 'messages'}`,
              `${msg.fromLabel} to ${msg.toLabel}`,
              msg.summary,
              msg.body,
            ]
              .filter(Boolean)
              .join('\n'),
          )
          .child(
            div()
              .rounded_full()
              .size(7)
              .bg(p.t.cyan)
              .opacity(stepsBack ? opacity * OPACITY.emphasisQuiet : opacity),
          ),
      );
    }
  }
  if (drawn && p.canvasWidth > 490 && free > WORDS_ROOM)
    layer.child(
      h_flex()
        .items_center()
        .gap(SPACE.s4)
        .absolute()
        .bottom(SPACE.s12)
        .right(p.canvasWidth - free + SPACE.s12)
        .bg(p.t.scrimPlate)
        .text_color(p.t.cyan)
        .text_size(TEXT_SIZE.caption)
        .p(SPACE.s6)
        .child(dot(p.t, { tone: 'cyan' }))
        .child('Messages · 60 min · thicker = busier'),
    );
  return layer;
}
