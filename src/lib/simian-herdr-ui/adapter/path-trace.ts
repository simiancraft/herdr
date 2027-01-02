/**
 * The one place that starts and finishes a path of Herdr. Every method of Herdr's `PathBuilder`
 * holds the builder that holds it, so a builder left alone waits for the clean-up that stops
 * everything. A trace starts one only when something is drawn, and lets go of it when it is built.
 */

import { type Path, PathBuilder } from 'gpui-kit';

/** Pixels, or a share of the box that the path is painted in. */
type Coordinate = number | `${number}%`;

/** Whether this host can trace and paint paths. */
export function hasPathSupport(): boolean {
  const host = (globalThis as { window?: { paint_path?: unknown } }).window;
  return (
    typeof host?.paint_path === 'function' &&
    typeof PathBuilder?.fill === 'function' &&
    typeof PathBuilder?.stroke === 'function'
  );
}

/** A path that is being drawn, with the method names of Herdr's builder. */
export class PathTrace {
  private readonly start: () => PathBuilder;
  private builder: PathBuilder | null = null;

  private constructor(start: () => PathBuilder) {
    this.start = start;
  }

  static fill(): PathTrace {
    return new PathTrace(() => PathBuilder.fill());
  }

  static stroke(width: number, dashes: readonly number[] = []): PathTrace {
    return new PathTrace(() => {
      const builder = PathBuilder.stroke(width);
      return dashes.length > 0 ? builder.dash_array(dashes) : builder;
    });
  }

  /** Nothing drawn yet: there is no path to paint, and no builder was started. */
  get empty(): boolean {
    return this.builder === null;
  }

  move_to(x: Coordinate, y: Coordinate): this {
    this.open().move_to(x, y);
    return this;
  }

  line_to(x: Coordinate, y: Coordinate): this {
    this.open().line_to(x, y);
    return this;
  }

  /**
   * A diameter can lose a pixel when the host snaps its ends. On a half-circle
   * that shifts the arc center by up to sqrt(radius) pixels. Four quarters keep
   * the center stable even when an orbit follows a moving parent.
   */
  circle(x: number, y: number, radius: number): this {
    return this.move_to(x - radius, y)
      .arc_to(radius, radius, 0, false, true, x, y - radius)
      .arc_to(radius, radius, 0, false, true, x + radius, y)
      .arc_to(radius, radius, 0, false, true, x, y + radius)
      .arc_to(radius, radius, 0, false, true, x - radius, y);
  }

  arc_to(...arc: Parameters<PathBuilder['arc_to']>): this {
    this.open().arc_to(...arc);
    return this;
  }

  close(): this {
    this.open().close();
    return this;
  }

  /** One line through all points, closed on request. */
  polyline(points: readonly (readonly [Coordinate, Coordinate])[], closed: boolean): this {
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) this.move_to(x, y);
      else this.line_to(x, y);
    }
    return closed && points.length > 0 ? this.close() : this;
  }

  /** The finished path. What is drawn afterwards begins a new one. */
  build(): Path {
    const builder = this.open();
    this.builder = null;
    const path = builder.build();
    for (const method of Object.keys(builder)) Reflect.deleteProperty(builder, method);
    return path;
  }

  private open(): PathBuilder {
    this.builder ??= this.start();
    return this.builder;
  }
}
