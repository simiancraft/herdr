import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import {
  type RenderPartOptions,
  renderPart,
  type resolveRenderEnvironment,
} from '../adapter/render-part.ts';

interface PanelLayout {
  readonly open: boolean;
  height: number | undefined;
  closing: boolean;
}

const layouts = new WeakMap<object, Map<string, PanelLayout>>();

/**
 * Keep a stable clipping frame per panel. Its non-shrinking child reports its
 * natural height even when the frame is closed. GPUI animates only the frame,
 * so a resize or a reversal can retarget the slide without a frame timer.
 */
export function createDisclosureRenderer(
  owner: object | undefined,
  env: ReturnType<typeof resolveRenderEnvironment>,
): (options: RenderPartOptions) => NativeElement | null {
  // A one-shot render has no retained state for a layout callback to update.
  if (owner === undefined) return renderPart;
  if (env.reducedMotion) {
    layouts.delete(owner);
    return renderPart;
  }
  const previous = layouts.get(owner);
  const current = new Map<string, PanelLayout>();
  layouts.set(owner, current);
  const { space, motion } = env.tokens;
  return (options) => {
    const { part } = options;
    const id = part.attrs.id;
    if (id === undefined) return renderPart(options);

    const open = part.attrs['data-state'] === 'open';
    const prior = previous?.get(id);
    // An initially open section lays out naturally, without an entrance effect.
    // Keep the last measured height across closes so reopening starts immediately.
    const layout =
      prior?.open === open
        ? prior
        : {
            open,
            height: prior?.height ?? (open && !prior ? undefined : space.s0),
            closing: !open && (prior?.height ?? 0) > 0,
          };
    current.set(id, layout);
    const frame = v_flex().id(`${id}-slide`).w_full().flex_none().overflow_hidden();
    if (!open || layout.height !== undefined) {
      frame.h(open ? (layout.height ?? space.s0) : space.s0).transition('height', {
        duration: motion.disclosureMs,
        easing: 'ease-out',
      });
    }

    // Preserve the fully padded surface while it slides out. The trigger and
    // ARIA attributes already report closed, and the exit surface is disabled.
    const panel = renderPart({
      ...options,
      part: layout.closing
        ? {
            ...part,
            present: true,
            role: 'presentation',
            attrs: { ...part.attrs, 'aria-disabled': 'true' },
            state: { ...part.state, open: true },
          }
        : part,
    });
    if (panel !== null) {
      panel.flex_none();
      if (open) {
        panel.on_size_change(({ height }, cx) => {
          if (layouts.get(owner)?.get(id) !== layout || height === layout.height) return;
          layout.height = height;
          cx.notify();
        });
      }
      frame.child(panel);
    }
    if (layout.closing) {
      frame.on_size_change(({ height }, cx) => {
        if (height !== 0 || layouts.get(owner)?.get(id) !== layout || !layout.closing) return;
        layout.closing = false;
        cx.notify();
      });
    }
    return frame;
  };
}
