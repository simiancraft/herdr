import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import { formatAttentionBadge } from '../../model/format/fleet.ts';
import { breadcrumb } from '../../ui/breadcrumb.ts';
import { button } from '../../ui/button.ts';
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
} from './branches.ts';
import { tile, title } from './tile.ts';

export class TreeView {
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
        camera.set(camera.x, camera.y + (node.center - moved.y) * z, z);
        this.pinned = { key: node.key, y: camera.y, zoom: z };
      }
      cx.notify();
    };
    const draw = (node: Branch) => {
      const x = camera.x + node.x * z;
      const y = camera.y + (node.center - node.h / 2) * z;
      connectors(canvas, p, node, path);
      if (x + node.w * z > 0 && x < width && y + node.h * z > 0 && y < height) {
        canvas.child(
          tile(p, node, node === selected, {
            hovered: this.hovered === node.key,
            hover: (over, cx) => {
              if (over) this.hovered = node.key;
              else if (this.hovered === node.key) this.hovered = null;
              else return;
              cx.notify();
            },
            fold: (cx) => fold(node, cx),
            view: (cx) => {
              if (camera.dragged) return;
              if (node.kind === 'system') handlers.onZoomSystem(node.value.id, cx);
              if (node.kind === 'body')
                handlers.onZoomSystem(node.value.systemId, cx, node.value.id);
            },
            agent: (count, cx) => {
              if (node.kind === 'body') handlers.onClickPlanet(node.value.id, count, cx);
            },
          }),
        );
      }
      for (const child of node.children) draw(child);
    };
    for (const root of forest.roots) draw(root);
    if (selected) canvas.child(trail(p, forest, path, selected));
    else jumps(canvas, p, forest);
    return canvas;
  }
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
    const warning = formatAttentionBadge(next.value.attentionCount, false, {
      compact: true,
      failed,
    });
    const text = title(next).slice(0, failed ? 9 : 14) + (warning ? ` ${warning}` : '');
    const jump = div().absolute().right(SPACE.s8);
    if (down) jump.bottom(SPACE.s8);
    else jump.top(SPACE.s8);
    canvas.child(
      jump.child(
        button(p.t, {
          id: down ? 'tree-more-down' : 'tree-more-up',
          label: `${text} ${down ? '↓' : '↑'}`,
          size: 'sm',
          tooltip: title(next),
          onClick: (cx) =>
            camera.set(
              camera.x,
              canvasHeight / 2 - jumpCenter(next, height) * camera.zoom,
              camera.zoom,
              p.reducedMotion ? undefined : cx,
            ),
        }),
      ),
    );
  }
}

function frame(p: SpatialProps, forest: Forest, node: Branch, cx?: Context) {
  const { x, y, zoom } = frameFor(forest, node, p.canvasWidth, p.canvasHeight);
  p.camera.set(x, y, zoom, p.reducedMotion ? undefined : cx);
}

/** One vertical rail per family. Clip both axes before creating host elements. */
function connectors(canvas: NativeElement, p: SpatialProps, node: Branch, path: Branch[]) {
  const first = node.children[0],
    last = node.children.at(-1);
  if (!(first && last)) return;
  const { camera, t } = p;
  const screenY = (branch: Branch) => Math.round(camera.y + camera.zoom * branch.center);
  if (screenY(last) < 0 || screenY(first) > p.canvasHeight) return;
  const start = Math.round(camera.x + camera.zoom * (node.x + node.w));
  const rail = Math.round((start + camera.x + camera.zoom * first.x) / 2);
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
  for (const child of node.children) {
    const active = path.includes(child);
    const y = screenY(child);
    if (active) line(rail, origin, rail, y, true);
    line(rail, y, Math.round(camera.x + camera.zoom * child.x), y, active);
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
        label: p.canvasWidth > 520 ? 'Show in Universe' : 'Universe',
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
