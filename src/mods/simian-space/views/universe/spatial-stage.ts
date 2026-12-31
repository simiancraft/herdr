import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { drawWorld, type SpatialProps, type WorldPictures } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import type { TreeLayout } from '../../model/tree-layout.ts';
import type { Body } from '../../model/types.ts';
import { button } from '../../ui/button.ts';
import { toggleChip } from '../../ui/toggle.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../ui/tokens.ts';

const choices = [
  ['flat', 'Flat', ICONS.layoutFlat],
  ['staggered', 'Staggered', ICONS.layoutStaggered],
  ['compact', 'Compact', ICONS.layoutCompact],
  ['radial', 'Radial', ICONS.layoutRadial],
  ['fan', 'Fan', ICONS.layoutFan],
] as const;
export type Projection = 'atlas' | 'tree' | 'cards';
interface Controls {
  step: (factor: number, anchor?: { x: number; y: number }) => void;
  reset: (cx: Context) => void;
  down: (x: number, y: number) => void;
  move: (x: number, y: number) => boolean;
  up: () => void;
  wheel: (delta: number, anchor?: { x: number; y: number }) => void;
}
export function makePlanet(
  worlds: WorldPictures,
  t: UiTokens,
  zone: string,
  animated: boolean,
  selectedId?: string,
) {
  return (body: Body, size: number, helpers?: readonly Body[]) =>
    drawWorld(worlds, body, size, t, zone, animated, body.id === selectedId, helpers);
}
export function spatialStage(
  p: SpatialProps,
  controls: Controls,
  mode: Projection,
  change: (next: Projection, cx: Context) => void,
  scene: NativeElement,
  layout?: { current: TreeLayout; choose: (choice: TreeLayout, cx: Context) => void },
) {
  const { t, camera } = p;
  const room = p.canvasWidth - (p.overlayWidth ?? 0);
  const tiny = mode === 'tree' && room < 340;
  const toolbar = h_flex()
    .w_full()
    .flex_none()
    .items_center()
    .gap(tiny ? 1 : SPACE.s3)
    .px(tiny ? 1 : SPACE.s6)
    .h(40)
    .bg(t.scrimSoft);
  // At System scale the cards are already open. Offer both maps in its header.
  if (mode === 'cards' && p.scale === 'system') {
    for (const dest of ['tree', 'atlas'] as const) {
      const tree = dest === 'tree';
      toolbar.child(
        button(t, {
          id: tree ? 'system-tree' : 'system-universe',
          icon: tree ? ICONS.tree : ICONS.universe,
          label: tree ? 'Tree' : 'Universe',
          tooltip: tree ? 'Show in Tree' : 'Show in Universe',
          size: 'sm',
          onClick: (cx) => change(dest, cx),
        }),
      );
    }
  } else if (mode !== 'tree')
    for (const k of ['atlas', 'cards'] as const)
      toolbar.child(
        toggleChip(t, {
          id: `spatial-${k}`,
          label: { atlas: 'Map', cards: 'Cards' }[k],
          active: k === mode,
          size: 'sm',
          onClick: (cx) => change(k, cx),
        }),
      );
  if (mode === 'tree' && layout)
    for (const [id, name, icon] of choices) {
      const active = layout.current === id;
      const wide = room >= 650;
      toolbar.child(
        toggleChip(t, {
          id: `tree-layout-${id}`,
          label: wide ? name : '',
          active,
          icon,
          tooltip: `${name} layout`,
          size: 'sm',
          onClick: (cx) => layout.choose(id, cx),
        })
          .px(tiny ? 3 : SPACE.s8)
          .gap(tiny ? 0 : SPACE.s5)
          .accessibility_label(`${name} layout`),
      );
    }
  if (mode === 'tree' && layout) {
    toolbar.w(room);
    if (room >= 460 && room < 650)
      toolbar.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.cyan)
          .child(choices.find(([id]) => id === layout.current)?.[1] ?? ''),
      );
  }
  toolbar.child(div().flex_1());
  const stage = div().relative().flex_1().min_h(0).w_full().overflow_hidden().child(scene);
  if (mode !== 'cards') {
    if ((mode === 'tree' ? room : p.canvasWidth) > (mode === 'tree' ? 930 : 640))
      toolbar.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textMuted)
          .child('Drag to pan   ·   Scroll to zoom'),
      );
    if ((mode === 'tree' ? room : p.canvasWidth) > 370)
      toolbar.child(
        div()
          .px(SPACE.s6)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.text)
          .child(`${Math.round(camera.zoom * 100)}%`),
      );
    const tool = (id: string, label: string, tip: string, click: (cx: Context) => void) =>
      button(t, { id: `spatial-${id}`, label, tooltip: tip, size: 'xs', onClick: click });
    toolbar
      .child(
        tool('out', '−', 'Zoom out', (cx) => {
          controls.step(0.8);
          cx.notify();
        }),
      )
      .child(
        tool('in', '+', 'Zoom in', (cx) => {
          controls.step(1.25);
          cx.notify();
        }),
      )
      .child(tool('fit', 'Fit', 'Fit visible hierarchy', (cx) => controls.reset(cx)));
    stage
      .id(`spatial-surface-${mode}`)
      .on_scroll_wheel((e, cx) => {
        cx.stop_propagation();
        controls.wheel(e.delta.y, e.local_position);
        cx.notify();
      })
      .on_pinch((e, cx) => {
        controls.step(1 + e.delta, e.local_position);
        cx.notify();
      })
      .on_mouse_down('left', (e) => controls.down(e.position.x, e.position.y))
      .on_window_mouse_move((e, cx) => {
        if (controls.move(e.position.x, e.position.y)) cx.notify();
      })
      .on_window_mouse_up('left', () => controls.up());
  }
  return v_flex().size_full().child(toolbar).child(stage);
}
