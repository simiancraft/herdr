import type { Context, MouseMoveEvent, NativeElement } from 'gpui-kit';

/** A box drawn between two pixels may hold the pointer a little outside of itself. */
const EDGE = 1;

/**
 * `on_hover` that always ends. Herdr does not say that the pointer has left when something opened,
 * or a line of hints came, while it was there. So what it is on follows its steps itself.
 */
export function onPointed(
  el: NativeElement,
  isPointed: boolean,
  change: (over: boolean, cx: Context) => void,
): NativeElement {
  el.on_hover(change);
  if (!isPointed) return el;
  return el.on_window_mouse_move(
    ({ local_position: { x, y }, bounds: { width, height } }: MouseMoveEvent, cx) => {
      if (x < -EDGE || y < -EDGE || x > width + EDGE || y > height + EDGE) change(false, cx);
    },
  );
}
