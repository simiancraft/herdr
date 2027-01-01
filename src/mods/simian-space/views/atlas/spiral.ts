import {
  type Color,
  type Context,
  div,
  type Entity,
  type Path,
  View,
  type ViewClass,
} from 'gpui-kit';
import { PathTrace } from '../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import { MACHINE_HUES } from '../../ui/tokens.ts';
import { type Activity, seedOf } from './positions.ts';

/** Pastel spiral arms share a hue with their host's label and system links. */
export function machineColor(id: string, slot?: number): Color {
  // Match the four galaxy artwork hues used by Cards and Tree.
  const hue = slot === undefined ? undefined : MACHINE_HUES[slot];
  if (hue) return hue;
  const angle = (seedOf(id) * 2.41 + 0.34) * Math.PI * 2;
  const channel = (offset: number) =>
    Math.round(174 + 73 * Math.cos(angle + offset))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel((-Math.PI * 2) / 3)}${channel((Math.PI * 2) / 3)}`;
}

export function alpha(tone: Color, level: string): Color {
  return `#${tone.slice(1, 7)}${level}`;
}

interface Spiral {
  density: number;
  layer?: { color: Color; foreground: Color; entity: Entity };
  pending?: { color: Color; foreground: Color };
  haze: Path;
  filaments: Path;
  stars: Path;
  dust: Path;
}

export class Galaxies {
  private shapes = new Map<string, Spiral>();
  prepare(ids: readonly string[], activity: Map<string, Activity>) {
    const next = new Map<string, Spiral>();
    for (const id of ids) {
      const rate = activity.get(id);
      const density = rate?.reported ? Math.min(5, Math.ceil(Math.log2(1 + rate.sum / 14))) : 0;
      const old = this.shapes.get(id);
      next.set(id, old?.density === density ? old : spiral(id, density));
    }
    for (const [id, shape] of this.shapes) {
      if (next.get(id) !== shape) shape.layer?.entity.release();
    }
    this.shapes = next;
  }
  close() {
    for (const shape of this.shapes.values()) shape.layer?.entity.release();
    this.shapes.clear();
  }
  /** Mount only immutable percentage paths. A size change needs no new view. */
  flush(cx: Context) {
    if (!supportsNestedViews(cx)) return;
    for (const shape of this.shapes.values()) {
      if (!shape.pending) continue;
      const { color, foreground } = shape.pending;
      delete shape.pending;
      shape.layer?.entity.release();
      const entity = cx.new(
        class extends View {
          override render() {
            return spiralLayer(shape, color, foreground);
          }
        },
      );
      shape.layer = { color, foreground, entity };
    }
  }
  draw(id: string, color: Color, size: number, foreground: Color) {
    const shape = this.shapes.get(id);
    const result = div().relative().size(size).flex_none();
    if (shape && size > 18) {
      const layer = shape.layer;
      if (layer && layer.color === color && layer.foreground === foreground) {
        result.child(layer.entity);
      } else {
        shape.pending = { color, foreground };
        result.child(spiralLayer(shape, color, foreground));
      }
    }
    for (const [ratio, tint] of [
      [0.65, alpha(color, '0c')],
      [0.4, alpha(color, '16')],
      [0.25, alpha(color, '2a')],
      [0.17, alpha(color, '55')],
      [0.12, alpha(foreground, '68')],
      [0.085, foreground],
    ] as const) {
      const diameter = Math.max(3, ratio * size);
      const offset = (size - diameter) / 2;
      result.child(
        div().absolute().left(offset).top(offset).size(diameter).rounded_full().bg(tint),
      );
    }
    return result;
  }
}

// The host declares new(Class) as a construct signature, but exposes a method.
function supportsNestedViews(cx: Context): cx is Context & { new: (view: ViewClass) => Entity } {
  return 'new' in cx && typeof cx.new === 'function';
}

function spiralLayer(shape: Spiral, color: Color, foreground: Color) {
  const result = div().absolute().inset_0();
  for (const [path, tint] of [
    [shape.haze, alpha(color, '26')],
    [shape.filaments, alpha(color, '78')],
    [shape.dust, alpha(color, 'b4')],
    [shape.stars, foreground],
  ] as const) {
    result.child(globalThis.window.paint_path(path, tint).absolute().inset_0());
  }
  return result;
}

function pct(value: number): `${number}%` {
  return `${Math.round(value * 1000) / 1000}%`;
}

/** Percentage geometry scales with the bound image and stays cached through wheel zoom. */
function spiral(id: string, density: number): Spiral {
  const seed = seedOf(id);
  const phase = seed * Math.PI * 2;
  const arms = 2 + Math.floor(seed * 2);
  const direction = seed < 0.5 ? 1 : -1;
  const haze = PathTrace.stroke(4.5);
  const filaments = PathTrace.stroke(1.5);
  const stars = PathTrace.stroke(1.1);
  const dust = PathTrace.stroke(1.85);
  let entropy = seed * 4294967296;
  const random = () => {
    entropy = (Math.imul(entropy, 1664525) + 1013904223) >>> 0;
    return entropy / 4294967296;
  };
  const lift = 0.56 + random() * 0.32;
  const tilt = (random() - 0.5) * 1.65;
  const roll = Math.cos(tilt),
    pitch = Math.sin(tilt);
  // Vary the pitch, length, and inclination of the arms independently.
  // Break filaments into short clumps, leaving the space between them visible.
  for (let arm = 0; arm < arms; arm++) {
    const start = phase + (2 * Math.PI * arm) / arms + random() * 0.4;
    const reach = 37 + random() * 8;
    const curl = 3.8 + random() * 1.7;
    const samples = 114 + density * 10;
    for (let i = 0; i < samples; i++) {
      const u = i / samples;
      const radius = 1 + reach * u;
      const theta = start + direction * (curl * u ** 0.78 + 0.09 * Math.sin(19 * u + start));
      const dx = Math.cos(theta),
        dy = Math.sin(theta) * lift;
      const ax = dx * roll - dy * pitch,
        ay = dy * roll + dx * pitch;
      const strength = (1 - u * 0.75) * (1.3 + density * 0.4);
      const spread = (random() + random() + random() - 1.5) * strength * 2.7;
      const x = 50 + ax * (radius + spread) - ay * (random() - 0.5) * strength * 2;
      const y = 50 + ay * (radius + spread) + ax * (random() - 0.5) * strength * 2;
      if (i % 3 === 0) {
        const length = 1.4 + random() * 3.4;
        const layer = i % 9 === 0 ? filaments : haze;
        layer
          .move_to(pct(x), pct(y))
          .line_to(pct(x - length * ay * direction), pct(y + length * ax * direction));
      }
      const dot = random() < 0.19 ? stars : dust;
      dot.move_to(pct(x), pct(y)).line_to(pct(x + 0.58), pct(y + 0.25));
    }
  }
  return {
    density,
    haze: haze.build(),
    filaments: filaments.build(),
    stars: stars.build(),
    dust: dust.build(),
  };
}
