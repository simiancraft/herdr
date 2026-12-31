/**
 * Hollow `galactic-backdrop` primitive and GPUI adapter scaffold.
 *
 * Provisioned intentionally without assets, behavior, visual decisions, or
 * custom skin rules until its rendering specification is defined.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';

interface GalacticBackdropOptions extends PrimitiveBaseOptions {}

interface GalacticBackdropRenderOptions extends GalacticBackdropOptions {
  readonly id: string;
  readonly instance?: ReturnType<typeof galacticBackdropPrimitive.create> | undefined;
}

export const galacticBackdropPrimitive = definePrimitive({
  name: 'galactic-backdrop',
  options: {},
  state: () => ({}),
  api: () => ({}),
  slots: (slot) => ({
    root: slot<BaseSlotProps>({}),
  }),
});

/** Renders the hollow `galactic-backdrop` container element. */
export function renderGalacticBackdrop(
  context: KitRenderContext | undefined,
  options: GalacticBackdropRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(galacticBackdropPrimitive, options, env, options.instance);
  return (
    renderPart({
      instance,
      context,
      part: instance.part('root'),
    }) ?? div().id(options.id)
  );
}
