import type { NativeElement } from 'gpui-kit';
import type { resolveRenderEnvironment } from './render-part.ts';

export interface OverlayMotion {
  readonly owner: object;
  readonly env: ReturnType<typeof resolveRenderEnvironment>;
}

type Entrance = 'popup' | 'toast' | 'dialog' | 'left' | 'right' | 'bottom';

// A menu bar shares one primitive across its headings. Only the visible
// heading owns the current entrance, even when siblings render after it.
const entrances = new WeakMap<object, { readonly id: string; settled: boolean }>();

/**
 * Mount a readable surface, then let native GPUI tween it to rest after layout.
 * Keep popup hit targets stationary so hover and outside-press remain reliable.
 * Dismissal unmounts immediately, including during an unfinished entrance.
 */
export function enterOverlay(
  { owner, env }: OverlayMotion,
  id: string,
  surface: NativeElement | null,
  kind: Entrance,
): void {
  if (!env.host) return;
  const previous = entrances.get(owner);
  if (!surface) {
    if (previous?.id === id) entrances.delete(owner);
    return;
  }
  const entry = previous?.id === id ? previous : { id, settled: false };
  entrances.set(owner, entry);
  if (env.reducedMotion) {
    entry.settled = true;
    return;
  }
  const { motion, opacity, space } = env.tokens;
  if (!entry.settled) {
    surface.on_size_change(({ width, height }, cx) => {
      if (width <= 0 || height <= 0 || entry.settled || entrances.get(owner) !== entry) return;
      entry.settled = true;
      cx.notify();
    });
  }
  surface
    .opacity(entry.settled ? opacity.full : opacity.muted)
    .transition('opacity', { duration: motion.fastMs, easing: 'ease-out' });
  if (kind === 'popup') return;
  const slide = { duration: motion.layerMs, easing: 'ease-out' } as const;
  const distance = kind === 'dialog' || kind === 'toast' ? space.s8 : space.s24;
  const offset = entry.settled ? space.s0 : distance;
  if (kind === 'left' || kind === 'right') {
    surface
      .relative()
      .left(kind === 'left' ? space.s0 - offset : offset)
      .transition('left', slide);
  } else {
    surface.relative().top(offset).transition('top', slide);
  }
}
