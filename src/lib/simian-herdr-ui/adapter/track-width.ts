import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';

// GPUI interpolates pixel widths. Measure inside the rail to exclude skin borders,
// and use the responsive fallback until the first layout reports its size.
const widths = new WeakMap<object, number>();

export function measuredTrack(
  instance: object,
  id: string,
  renderFill: (width: number | undefined) => Array<NativeElement | null>,
): NativeElement {
  const rail = h_flex().id(`${id}-track-inner`).size_full().overflow_hidden();
  rail.on_size_change(({ width }, cx) => {
    if (!Number.isFinite(width) || width <= 0 || widths.get(instance) === width) return;
    widths.set(instance, width);
    cx.notify();
  });
  for (const child of renderFill(widths.get(instance))) {
    if (child !== null) rail.child(child);
  }
  return rail;
}
