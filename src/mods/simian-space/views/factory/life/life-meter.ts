/** One count on a bar, in This week and in Flow. */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderMeter } from '../../../../../lib/simian-herdr-ui/components/meter/meter.ts';

/** From this width the longest name and value stand beside the bar; below it they stand above. */
const BESIDE_W = 300;

interface LifeMeterOptions {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly valueLabel: string;
  readonly reference?: { readonly value: number; readonly label: string };
}

/** Renders the bar in `width` pixels without ever shortening its name or its value. */
export function renderLifeMeter(
  kit: KitRenderContext,
  width: number,
  options: LifeMeterOptions,
): NativeElement {
  return renderMeter(kit, {
    ...options,
    density: 'compact',
    ...(width < BESIDE_W ? { variant: 'standalone' as const } : {}),
  });
}
