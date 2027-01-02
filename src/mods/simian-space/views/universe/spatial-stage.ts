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
/** From here the arrangements of the tree show their names, and later the hint stands beside
 * them. Both leave the ways up and down the form that a narrower toolbar gives them. */
const NAMES_W = 730;
const HINT_W = 1090;
export type Projection = 'atlas' | 'tree' | 'cards';
interface Controls {
  step: (factor: number, anchor?: { x: number; y: number }) => void;
  reset: (cx: Context) => void;
  down: (x: number, y: number) => void;
  move: (x: number, y: number) => boolean;
  /** True when this was a click on the sky. */
  up: (cx: Context) => boolean;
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
  layout?: {
    current: TreeLayout;
    choose: (choice: TreeLayout, cx: Context) => void;
    /** The ways up and down for this much room, or null when not even their signs fit. */
    jumpZone: (free: number) => NativeElement | null;
  },
) {
  const { t, camera } = p;
  // One system and one planet are always shown as such and have buttons of their own.
  if (mode === 'cards' && (p.scale === 'system' || p.scale === 'planet'))
    return scene.relative().overflow_hidden();
  const room = p.canvasWidth - (p.overlayWidth ?? 0);
  const tiny = mode === 'tree' && room < 390;
  const hasPercent = mode === 'tree' ? room >= 430 : p.canvasWidth > 370;
  const hasHint = mode === 'tree' ? room >= HINT_W : p.canvasWidth > 640;
  const toolbar = h_flex()
    .w_full()
    .flex_none()
    .items_center()
    .gap(tiny ? 1 : SPACE.s3)
    .px(SPACE.s6)
    .h(40)
    .bg(t.scrimSoft);
  if (mode !== 'tree')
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
      const wide = room >= NAMES_W;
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
    if (room >= 500 && room < NAMES_W)
      toolbar.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.cyan)
          .child(choices.find(([id]) => id === layout.current)?.[1] ?? ''),
      );
  }
  const jumps = layout?.jumpZone(treeBarRoom(room, { tiny, hasPercent, hasHint }));
  toolbar.child(jumps ?? div().flex_1());
  // Fit, labels, and the minimap stay relative to the clear area beside the rail.
  // Only the drawing surface and its input region extend into the side margin.
  const inset = mode === 'atlas' ? (p.railWidth ?? 0) : 0;
  const stage = div().relative().flex_1().min_h(0).overflow_hidden();
  if (inset) {
    // Up to the edge of the window, which may be a little further than the map counts on.
    stage.ml(-inset).child(div().absolute().inset_0().left(inset).child(scene));
  } else stage.w_full().child(scene);
  const anchor = (point?: { x: number; y: number }) => point && { x: point.x - inset, y: point.y };
  if (mode !== 'cards') {
    if (hasHint)
      toolbar.child(
        div()
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textMuted)
          .child('Drag to pan   ·   Scroll to zoom'),
      );
    if (hasPercent)
      toolbar.child(
        div()
          .px(SPACE.s6)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.text)
          .child(`${Math.round(camera.zoom * 100)}%`),
      );
    const tool = (
      id: string,
      face: { readonly label: string } | { readonly icon: string },
      tip: string,
      click: (cx: Context) => void,
    ) => button(t, { id: `spatial-${id}`, ...face, tooltip: tip, size: 'xs', onClick: click });
    toolbar
      .child(
        tool('out', { icon: ICONS.minus }, 'Zoom out', (cx) => {
          controls.step(0.8);
          cx.notify();
        }),
      )
      .child(
        tool('in', { icon: ICONS.plus }, 'Zoom in', (cx) => {
          controls.step(1.25);
          cx.notify();
        }),
      )
      .child(tool('fit', { label: 'Fit' }, 'Fit visible hierarchy', (cx) => controls.reset(cx)));
    stage
      .id(`spatial-surface-${mode}`)
      .on_scroll_wheel((e, cx) => {
        cx.stop_propagation();
        controls.wheel(e.delta.y, anchor(e.local_position));
        cx.notify();
      })
      .on_pinch((e, cx) => {
        controls.step(1 + e.delta, anchor(e.local_position));
        cx.notify();
      })
      .on_mouse_down('left', (e) => controls.down(e.position.x, e.position.y))
      .on_window_mouse_move((e, cx) => {
        if (controls.move(e.position.x, e.position.y)) cx.notify();
      })
      .on_window_mouse_up('left', (e, cx) => {
        // The second press of a double click can land here because the first one moved a button.
        if (controls.up(cx) && e.click_count === 1) p.clickSky?.(cx);
        if (p.endPress?.()) cx.notify();
      });
  }
  return v_flex().size_full().child(toolbar).child(stage);
}

/** What the toolbar of the tree has left between the arrangements and the zoom. */
function treeBarRoom(
  room: number,
  has: { readonly tiny: boolean; readonly hasPercent: boolean; readonly hasHint: boolean },
): number {
  const arrangements = has.tiny ? 116 : room >= NAMES_W ? 392 : room >= 500 ? 246 : 176;
  const zoom = 90 + (has.hasPercent ? 44 : 0) + (has.hasHint ? 205 : 0);
  return room - 2 * SPACE.s6 - arrangements - zoom;
}
