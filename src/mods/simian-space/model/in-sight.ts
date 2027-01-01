/** Asked between renders: whether a planet that was drawn is on screen now. */
export type InSight = () => boolean;

/** What a scroll handle tells of its area. */
interface ScrollPlace {
  offset(): { readonly y: number };
  viewport_size(): { readonly height: number };
}

/** A stretch of a scroll area, from `top` to `bottom` in its content. */
export function stretchInSight(
  area: ScrollPlace | null | undefined,
  top: number,
  bottom: number,
): InSight | undefined {
  if (!area) return undefined;
  return () => {
    const view = area.viewport_size().height;
    // Nothing is known before the first layout.
    if (view <= 0) return true;
    const offset = area.offset().y;
    return bottom > offset && top < offset + view;
  };
}
