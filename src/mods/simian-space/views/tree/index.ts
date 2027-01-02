import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { PathTrace } from '../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import { attentionWords } from '../../model/format/fleet.ts';

import type { TreeLayout } from '../../model/tree-layout.ts';
import { DOUBLE_WIDTH } from '../../model/tree-layout.ts';
import { breadcrumb } from '../../ui/breadcrumb.ts';
import { button } from '../../ui/button.ts';
import { chevron } from '../../ui/chevron.ts';
import { emptyState } from '../../ui/empty.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import {
  type Branch,
  Branches,
  type Forest,
  frameFor,
  jumpCenter,
  pathFor,
  slideParents,
  TREE_MIN_ZOOM,
} from './branches.ts';
import { type Lens, tile, title } from './tile.ts';
export class TreeView {
  private moveUntil = 0;
  controls(p: SpatialProps) {
    const current = this.branches.style ?? (p.canvasWidth >= DOUBLE_WIDTH ? 'staggered' : 'flat');
    return {
      current,
      choose: (style: TreeLayout, cx: Context) => {
        this.branches.style = style;
        this.pinned = null;
        this.hovered = null;
        const forest = this.branches.layout(p.index, p.canvasWidth);
        const focus = pathFor(forest, p.selection, p.index).at(-1) ?? forest.roots[0];
        if (style === 'radial' && p.selection.kind === 'none') {
          p.camera.fit(0, 0, forest.width, forest.height);
          p.camera.reset?.();
        } else if (focus) frame(p, forest, focus);
        this.moveUntil = p.reducedMotion ? 0 : Date.now() + 240;
        cx.notify();
      },
    };
  }

  get geography(): Pick<Branches, 'layout' | 'reveal' | 'initialFocus'> {
    return this.branches;
  }
  private readonly branches = new Branches();
  private pinned: { key: string; y: number; zoom: number } | null = null;
  private hovered: string | null = null;

  leave() {
    this.hovered = null;
  }

  render(
    p: SpatialProps & { layoutWidth?: number },
    handlers: {
      onZoomSystem: (systemId: string, cx: Context, bodyId?: string) => void;
      onZoomPlanet: (bodyId: string, cx: Context) => void;
      onClickPlanet: (bodyId: string, count: number, cx: Context) => void;
    },
  ): NativeElement {
    const { camera, index, reveal, canvasWidth: width, canvasHeight: height } = p;
    const canvas = div().relative().size_full().overflow_hidden();
    if (!index.machineById.size)
      return canvas.child(emptyState(p.t, { variant: 'box', title: 'No machines reported' }));
    // The inspector clips the canvas without changing the family arrangement.
    const layoutWidth = p.layoutWidth ?? width;
    const initial = this.branches.initialFocus(index, layoutWidth, height);
    if (reveal && reveal.kind !== 'machine') this.branches.reveal(reveal, index);
    const forest = this.branches.layout(index, layoutWidth);
    camera.fit(0, 0, forest.width, forest.height);
    const path = pathFor(forest, reveal ?? p.selection, index);
    const selected = path.at(-1);
    const target = reveal
      ? selected
      : initial && camera.autoFraming
        ? pathFor(forest, initial, index).at(-1)
        : null;
    if (target) frame(p, forest, target);
    const z = camera.zoom;
    const slide = () => {
      if (this.pinned && (camera.y !== this.pinned.y || z !== this.pinned.zoom)) this.pinned = null;
      slideParents(forest, -camera.y / z, (height - camera.y) / z, SPACE.s8 / z, this.pinned?.key);
    };
    slide();
    if (selected && !reveal) {
      const shift = camera.contain?.(
        camera.x + (selected.x + selected.w / 2) * z,
        camera.y + selected.center * z,
        selected.w * z,
        selected.h * z,
      );
      if (shift?.dy) slide();
    }
    const fold = (node: Branch, cx: Context) => {
      if (!node.count || camera.dragged) return;
      this.branches.toggle(node);
      const layout = this.branches.layout(index, layoutWidth);
      const moved = pathFor(layout, node.target, index).at(-1);
      // Anchor the displayed parent, including one pinned to the viewport edge.
      if (moved) {
        camera.set(camera.x + (node.x - moved.x) * z, camera.y + (node.center - moved.y) * z, z);
        this.pinned = { key: node.key, y: camera.y, zoom: z };
      }
      cx.notify();
    };
    const moving = !p.reducedMotion && Date.now() < this.moveUntil;
    const lens = { x: camera.x, y: camera.y, zoom: z };
    if (forest.polar) spokes(canvas, p, forest, path);
    const draw = (node: Branch) => {
      const x = lens.x + node.x * z;
      const y = lens.y + (node.center - node.h / 2) * z;
      if (!forest.polar) connectors(canvas, p, lens, node, path);
      if (x + node.w * z > 0 && x < width && y + node.h * z > 0 && y < height) {
        canvas.child(
          tile(p, lens, node, node === selected, {
            moving,
            radial: this.branches.style === 'radial',
            hovered: this.hovered === node.key,
            hover: (over, cx) => {
              if (over) this.hovered = node.key;
              else if (this.hovered === node.key) this.hovered = null;
              else return;
              cx.notify();
            },
            fold: (cx) => fold(node, cx),
            view: (cx) => {
              if (!camera.click()) return;
              if (node.kind === 'system') handlers.onZoomSystem(node.value.id, cx);
              if (node.kind === 'body')
                handlers.onZoomSystem(node.value.systemId, cx, node.value.id);
            },
            zoom: handlers.onZoomPlanet,
            agent: (count, cx) => {
              if (node.kind === 'body') handlers.onClickPlanet(node.value.id, count, cx);
            },
          }),
        );
      }
    };
    for (const root of forest.roots) for (const node of withAllBelow(root)) draw(node);
    if (selected) canvas.child(trail(p, forest, path, selected));
    else if (!forest.polar) jumps(canvas, p, forest);
    return canvas;
  }
}

// At the top level: a local function that calls itself is freed only in a clean-up of the
// engine, and a clean-up in the middle of a render can pass Herdr's time limit.
function withAllBelow(node: Branch): Branch[] {
  return [node, ...node.children.flatMap(withAllBelow)];
}

function jumps(canvas: NativeElement, p: SpatialProps, forest: Forest) {
  const { camera, canvasHeight, index } = p;
  let above: Branch | undefined;
  let below: Branch | undefined;
  const height = canvasHeight / camera.zoom;
  for (const root of forest.roots) {
    for (const system of root.children) {
      const y = camera.y + jumpCenter(system, height) * camera.zoom;
      const half = Math.min(canvasHeight, system.h * camera.zoom) / 2;
      if (y - half < 0) above = system;
      if (y + half > canvasHeight) below ??= system;
    }
  }
  for (const down of [false, true]) {
    const next = down ? below : above;
    if (next?.kind !== 'system') continue;
    const failed = index.attention.bySystem.get(next.value.id) ?? 0;
    const warning = attentionWords(next.value.attentionCount, false, {
      compact: true,
      failed,
    });
    const text = title(next).slice(0, failed ? 9 : 14) + (warning ? ` · ${warning.text}` : '');
    const jump = div().bg(p.t.canvasBg).absolute().right(SPACE.s8);
    if (down) jump.bottom(SPACE.s8);
    else jump.top(SPACE.s8);
    canvas.child(
      jump.child(
        button(p.t, {
          id: down ? 'tree-more-down' : 'tree-more-up',
          ...(warning ? { icon: warning.icon } : {}),
          label: text,
          trailingZone: chevron(down ? 'down' : 'up', p.t.text),
          size: 'sm',
          tooltip: title(next),
          onClick: (cx) =>
            camera.set(
              camera.x,
              canvasHeight / 2 - jumpCenter(next, height) * camera.zoom,
              camera.zoom,
              p.reducedMotion ? undefined : cx,
            ),
          // On its way the map would change where this leads, or take it away.
          onMouseDown: camera.hold?.(),
        }),
      ),
    );
  }
}

function frame(p: SpatialProps, forest: Forest, node: Branch, cx?: Context) {
  const room = p.canvasWidth - (p.overlayWidth ?? 0);
  // The small map has room beside the tree, or it floats over the sky under it.
  const inset = p.camera.fitInset?.width ?? 0;
  const reserve = room - inset < forest.expandedWidth * TREE_MIN_ZOOM ? 0 : inset;
  const { x, y, zoom } = frameFor(forest, node, Math.max(1, room - reserve), p.canvasHeight);
  p.camera.set(x, y, zoom, p.reducedMotion ? undefined : cx);
}

function spokes(canvas: NativeElement, p: SpatialProps, forest: Forest, path: Branch[]) {
  const { camera } = p;
  const cards = forest.roots.flatMap((r) => [r, ...r.children.flatMap((s) => [s, ...s.children])]);
  for (const active of [false, true]) {
    const lines = PathTrace.stroke(active ? 1.6 : 1);
    const x = (n: Branch) => camera.x + (n.x + n.w / 2) * camera.zoom;
    const y = (n: Branch) => camera.y + n.y * camera.zoom;
    for (const root of forest.roots)
      for (const parent of [root, ...root.children])
        for (const child of parent.children) {
          if (path.includes(child) !== active) continue;
          const ax = x(parent),
            ay = y(parent),
            dx = x(child) - ax,
            dy = y(child) - ay;
          // Remove every portion behind a translucent card, including
          // intermediate rings that lie between a system and a leaf.
          const cuts: { start: number; end: number }[] = [];
          for (const n of cards) {
            const w = (n.w * camera.zoom) / 2 + 1,
              h = (n.h * camera.zoom) / 2 + 1;
            const cx = x(n) - ax,
              cy = y(n) - ay;
            if (
              Math.abs(cx - dx / 2) > w + Math.abs(dx / 2) ||
              Math.abs(cy - dy / 2) > h + Math.abs(dy / 2)
            )
              continue;
            const start = Math.max(
              0,
              dx ? cx / dx - w / Math.abs(dx) : 0,
              dy ? cy / dy - h / Math.abs(dy) : 0,
            );
            const end = Math.min(
              1,
              dx ? cx / dx + w / Math.abs(dx) : 1,
              dy ? cy / dy + h / Math.abs(dy) : 1,
            );
            if (start < end) cuts.push({ start, end });
          }
          let at = 0;
          for (const cut of cuts.sort((a, b) => a.start - b.start)) {
            if (cut.start > at) {
              lines
                .move_to(ax + at * dx, ay + at * dy)
                .line_to(ax + cut.start * dx, ay + cut.start * dy);
            }
            at = Math.max(at, cut.end);
          }
        }
    if (!lines.empty)
      canvas.child(
        globalThis.window
          .paint_path(lines.build(), active ? p.t.cyan : p.t.borderStrong)
          .absolute()
          .inset_0(),
      );
  }
}

/** One vertical rail per family. Clip both axes before creating host elements. */
function connectors(
  canvas: NativeElement,
  p: SpatialProps,
  lens: Lens,
  node: Branch,
  path: Branch[],
) {
  const first = node.children[0],
    last = node.children.at(-1);
  if (!(first && last)) return;
  const { t } = p;
  const { x: left, y: top, zoom } = lens;
  const screenY = (branch: Branch) => Math.round(top + zoom * branch.center);
  if (screenY(last) < 0 || screenY(first) > p.canvasHeight) return;
  const start = Math.round(left + zoom * (node.x + node.w));
  const rail = Math.round((start + left + zoom * first.x) / 2);
  const line = (x1: number, y1: number, x2: number, y2: number, active: boolean) => {
    const x = Math.max(0, x1),
      y = Math.max(0, Math.min(y1, y2));
    const right = Math.min(p.canvasWidth, x2),
      bottom = Math.min(p.canvasHeight, Math.max(y1, y2));
    if (right < x || bottom < y) return;
    canvas.child(
      div()
        .absolute()
        .left(x)
        .top(y)
        .w(right - x + RULE.hairline)
        .h(bottom - y + RULE.hairline)
        .bg(active ? t.cyanMuted : t.borderStrong),
    );
  };
  const origin = screenY(node);
  line(rail, screenY(first), rail, screenY(last), false);
  line(start, origin, rail, origin, path.includes(node));
  let previous: Branch | undefined;
  for (const child of node.children) {
    const active = path.includes(child);
    const y = screenY(child);
    if (active) line(rail, origin, rail, y, true);
    const from =
      previous?.center === child.center
        ? Math.round(left + zoom * (previous.x + previous.w))
        : rail;
    line(from, y, Math.round(left + zoom * child.x), y, active);
    previous = child;
  }
}

function trail(p: SpatialProps, forest: Forest, path: Branch[], selected: Branch): NativeElement {
  const { t } = p;
  const helper = p.selection.kind === 'body' ? p.index.bodyById.get(p.selection.bodyId) : null;
  const moon = helper?.role === 'moon' && selected.value.id === helper.rootPlanetId ? helper : null;
  const items = path.map((node) => ({
    id: `${node.key}-crumb`,
    label: title(node),
    tooltip: title(node),
    shrinkable: true,
    current: node === selected && !moon,
    onClick: (cx: Context) => {
      if (p.camera.dragged) return;
      frame(p, forest, node, cx);
      p.select(node.target, cx);
    },
  }));
  return h_flex()
    .id('tree-trail')
    .absolute()
    .bottom(SPACE.s8)
    .left(SPACE.s10)
    .w(Math.max(1, Math.min(680, p.canvasWidth - SPACE.s20)))
    .items_center()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .px(SPACE.s10)
    .py(SPACE.s4)
    .gap(SPACE.s8)
    .text_size(TEXT_SIZE.body)
    .child(
      breadcrumb(t, {
        items: moon ? [...items, { label: moon.label, current: true }] : items,
      }),
    )
    .child(
      button(t, {
        id: 'tree-in-universe',
        label: 'Universe',
        tooltip: 'Show in Universe',
        icon: ICONS.universe,
        size: 'sm',
        tone: 'ghost',
        onClick: (cx) => {
          if (!p.camera.dragged)
            p.showOther(p.selection.kind === 'body' ? p.selection : selected.target, cx);
        },
      }),
    );
}
