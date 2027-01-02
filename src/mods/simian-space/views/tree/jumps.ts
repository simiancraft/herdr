/**
 * The way to the systems that lie above and below what the tree shows. Both buttons stand in the
 * toolbar, where they cover no card, and each keeps its place while the other one is not needed.
 */
import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { attentionWords } from '../../model/format/fleet.ts';
import { button } from '../../ui/button.ts';
import { chevron } from '../../ui/chevron.ts';
import { CONTROL, SPACE, type UiTokens } from '../../ui/tokens.ts';
import { type Forest, jumpCenter } from './branches.ts';
import { title } from './tile.ts';

interface Jump {
  readonly name: string;
  /** What waits there: its sign, the short words on the button, and the full ones on hover. */
  readonly warning: { readonly icon: string; readonly text: string; readonly told: string } | null;
  /** Where the tree stands after the press. */
  readonly y: number;
}
export interface Jumps {
  readonly up: Jump | null;
  readonly down: Jump | null;
}
/** With the count, only the name, or only the sign and the arrow. */
type JumpForm = 'long' | 'short' | 'signs';

const SLOT_W = { long: 190, short: 108, signs: 38 } as const;
const SLOT_MIN_W = { long: 160, short: 84, signs: 38 } as const;
const SLOT_GAP = { long: SPACE.s8, short: SPACE.s8, signs: SPACE.s3 } as const;

export function jumpsOf(p: SpatialProps, forest: Forest): Jumps {
  const { camera, canvasHeight, index } = p;
  const height = canvasHeight / camera.zoom;
  let up: Jump | null = null;
  let down: Jump | null = null;
  for (const root of forest.roots) {
    for (const system of root.children) {
      if (system.kind !== 'system') continue;
      const center = jumpCenter(system, height) * camera.zoom;
      const half = Math.min(canvasHeight, system.h * camera.zoom) / 2;
      const isAbove = camera.y + center - half < 0;
      const isBelow = camera.y + center + half > canvasHeight;
      if (!(isAbove || (isBelow && down === null))) continue;
      const count = system.value.attentionCount;
      const failed = index.attention.bySystem.get(system.value.id) ?? 0;
      const short = attentionWords(count, false, { compact: true, failed });
      const told = attentionWords(count, false, { failed })?.text ?? '';
      const warning = short && { ...short, told };
      const jump = { name: title(system), warning, y: canvasHeight / 2 - center };
      if (isAbove) up = jump;
      if (isBelow) down ??= jump;
    }
  }
  return { up, down };
}

/** Both ways in the longest form that fits into `free`, or null when not even the signs do. */
export function jumpZone(
  t: UiTokens,
  jumps: Jumps,
  free: number,
  go: (y: number, cx: Context) => void,
  hold: (() => void) | undefined,
): NativeElement | null {
  const form = jumpForm(free);
  if (!form) return null;
  const zone = h_flex().flex_1().min_w(0).justify_end();
  zone.gap(SLOT_GAP[form]).px(SLOT_GAP[form]);
  for (const side of ['up', 'down'] as const) {
    const slot = h_flex().flex_1().min_w(0).max_w(SLOT_W[form]).h(CONTROL.buttonSmH);
    const jump = jumps[side];
    if (jump) slot.child(jumpButton(t, jump, side, form, go, hold));
    zone.child(slot);
  }
  return zone;
}

/** The longest form of which both buttons fit beside each other. */
function jumpForm(free: number): JumpForm | null {
  for (const form of ['long', 'short', 'signs'] as const)
    if (free >= 2 * SLOT_MIN_W[form] + 3 * SLOT_GAP[form]) return form;
  return null;
}

function jumpButton(
  t: UiTokens,
  { name, warning, y }: Jump,
  side: 'up' | 'down',
  form: JumpForm,
  go: (y: number, cx: Context) => void,
  hold: (() => void) | undefined,
): NativeElement {
  const place = side === 'up' ? 'above' : 'below';
  const told = `${name}, ${place}${warning ? ` · ${warning.told}` : ''}`;
  const text = form === 'long' && warning ? `${name} · ${warning.text}` : name;
  const node = button(t, {
    id: `tree-more-${side}`,
    ...(warning ? { icon: warning.icon } : {}),
    leadingZone: form === 'signs' ? null : div().flex_1().min_w(0).truncate().child(text),
    trailingZone: chevron(side, t.text),
    size: 'sm',
    layout: 'fill',
    tooltip: told,
    onClick: (cx) => go(y, cx),
    // On its way the map would change where this leads, or take it away.
    onMouseDown: hold,
  });
  if (form === 'signs') node.px(SPACE.s3).gap(SPACE.s2);
  return node.min_w(0).accessibility_label(told);
}
