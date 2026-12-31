import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import { formatAttentionBadge } from '../../model/format/fleet.ts';
import { breadcrumb } from '../../ui/breadcrumb.ts';
import { button } from '../../ui/button.ts';
import { emptyState } from '../../ui/empty.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { type Branch, Branches, frameFor, jumpCenter, pathFor, waitingFrame } from './branches.ts';
import { tile, title } from './tile.ts';

export class TreeView {
  private readonly branches = new Branches();

  render(p: SpatialProps): NativeElement {
    const { camera, index, reveal } = p;
    const canvas = div().relative().size_full().overflow_hidden();
    if (!index.machineById.size)
      return canvas.child(emptyState(p.t, { variant: 'box', title: 'No machines reported' }));
    const initial = this.branches.initialFocus(index);
    if (reveal && reveal.kind !== 'machine') this.branches.reveal(reveal, index);
    const forest = this.branches.layout(index);
    camera.fit(0, 0, forest.width, forest.height);
    const path = pathFor(forest, reveal ?? p.selection, index);
    const selected = path.at(-1);
    if (reveal && selected) frame(p, selected);
    else if (initial && camera.autoFraming) {
      const node = pathFor(forest, initial, index).at(-1);
      const group = waitingFrame(forest, index, p.canvasWidth, p.canvasHeight);
      if (group) camera.set(group.x, group.y, group.zoom);
      else if (node && (node.kind === 'body' || camera.zoom < 0.8)) {
        const pose = frameFor(node, p.canvasWidth, p.canvasHeight);
        const zoom = p.canvasWidth > 800 ? Math.min(0.9, pose.zoom) : pose.zoom;
        const offset = p.canvasWidth > 800 ? Math.min(160, p.canvasWidth * 0.14) : 0;
        camera.set(p.canvasWidth / 2 - offset - node.x * zoom, pose.y, zoom);
      }
    }

    if (selected && !reveal) {
      const z = camera.zoom;
      camera.contain?.(
        camera.x + selected.x * z,
        camera.y + (selected.y + selected.h / 2) * z,
        selected.w * z,
        selected.h * z,
      );
    }
    const activate = (node: Branch, cx: Context) => {
      if (node.count) {
        this.branches.toggle(node);
        const layout = this.branches.layout(index);
        const moved = pathFor(layout, node.target, index).at(-1);
        if (moved) {
          // Compensate for siblings spreading apart before the camera moves.
          camera.set(camera.x + (node.x - moved.x) * camera.zoom, camera.y, camera.zoom);
          frame(p, moved, cx);
        }
      }

      p.select(node.target, cx);
    };

    const draw = (node: Branch) => {
      const x = camera.x + node.x * camera.zoom;
      const y = camera.y + node.y * camera.zoom;
      const half = (node.w * camera.zoom) / 2;
      connectors(canvas, p, node, path);
      if (
        x + half >= 0 &&
        x - half <= p.canvasWidth &&
        y + node.h * camera.zoom >= 0 &&
        y <= p.canvasHeight
      ) {
        canvas.child(tile(p, node, node === selected, (cx) => activate(node, cx)));
      }
      for (const child of node.children) draw(child);
    };
    for (const root of forest.roots) draw(root);
    if (!selected) {
      // Test the same point that a click will center. An offscreen title can
      // otherwise keep offering a jump to the planet already in front of us.
      let left: Branch | undefined;
      let rightward: Branch | undefined;
      const width = p.canvasWidth / camera.zoom;
      for (const root of forest.roots) {
        for (const system of root.children) {
          const x = camera.x + jumpCenter(system, width) * camera.zoom;
          const half = (system.w * camera.zoom) / 2;
          if (x - half < 0) left = system;
          if (x + half > p.canvasWidth) rightward ??= system;
        }
      }
      for (const right of [false, true]) {
        const next = right ? rightward : left;
        if (!next) continue;
        const count = next.kind === 'system' ? next.value.attentionCount : 0;
        const failed = index.attention.bySystem.get(next.value.id) ?? 0;
        const warning = formatAttentionBadge(count, false, { compact: true, failed });
        const text = title(next).slice(0, failed ? 9 : 14) + (warning ? ` ${warning}` : '');
        const jump = div().absolute().top(SPACE.s8);
        if (right) jump.right(SPACE.s8);
        else jump.left(SPACE.s8);
        canvas.child(
          jump.child(
            button(p.t, {
              id: right ? 'tree-more-right' : 'tree-more-left',
              label: right ? `${text} →` : `← ${text}`,
              size: 'sm',
              tooltip: title(next),
              onClick: (cx) =>
                camera.set(
                  p.canvasWidth / 2 - jumpCenter(next, width) * camera.zoom,
                  camera.y,
                  camera.zoom,
                  p.reducedMotion ? undefined : cx,
                ),
            }),
          ),
        );
      }
    }
    if (selected) canvas.child(trail(p, path, selected));
    return canvas;
  }
}

function frame(p: SpatialProps, node: Branch, cx?: Context) {
  const { x, y, zoom } = frameFor(node, p.canvasWidth, p.canvasHeight);
  p.camera.set(x, y, zoom, p.reducedMotion ? undefined : cx);
}

/** Draw a single shared horizontal rail for each family. Clip before creating host elements. */
function connectors(canvas: NativeElement, p: SpatialProps, node: Branch, path: Branch[]) {
  const first = node.children[0],
    last = node.children.at(-1);
  if (!(first && last)) return;
  const { camera, t } = p;
  const screenX = (branch: Branch) => Math.round(camera.x + camera.zoom * branch.x);
  const start = Math.round(camera.y + camera.zoom * (node.y + node.h));
  const end = Math.round(camera.y + camera.zoom * first.y);
  if (end < 0 || start > p.canvasHeight || screenX(last) < 0 || screenX(first) > p.canvasWidth)
    return;
  const y = Math.round((start + end) / 2);
  const line = (x1: number, y1: number, x2: number, y2: number, active: boolean) => {
    const x = Math.max(0, Math.min(x1, x2));
    const finish = Math.min(p.canvasWidth, Math.max(x1, x2));
    if (finish < x) return;
    canvas.child(
      div()
        .absolute()
        .left(x)
        .top(y1)
        .w(finish - x + RULE.hairline)
        .h(y2 - y1 + RULE.hairline)
        .bg(active ? t.cyanMuted : t.borderStrong),
    );
  };
  const origin = screenX(node);
  line(origin, start, origin, y, path.includes(node));
  line(screenX(first), y, screenX(last), y, false);
  for (const child of node.children) {
    const active = path.includes(child);
    const x = screenX(child);
    if (active) line(origin, y, x, y, true);
    line(x, y, x, end, active);
  }
}

function trail(p: SpatialProps, path: Branch[], selected: Branch): NativeElement {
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
      frame(p, node, cx);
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
