/**
 * Headless `tooltip` primitive and GPUI adapter renderer.
 *
 * Reveals a brief, non-interactive explanation on hover or focus without
 * shifting the owner, pairing GPUI's native `.tooltip(text)` on the anchor with
 * a positioned, pointer-passive `role="tooltip"` surface (`whitespace_normal`).
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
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
import type { KitDensity } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';
export type TooltipChangeReason =
  'trigger-hover' | 'trigger-focus' | 'focus-out' | 'escape-key' | 'imperative';

type TooltipChangeOpts = ChangeDispatchOptions<TooltipChangeReason>;
type TooltipController = ControllerHandle<TooltipApi>;

interface TooltipPartState {
  readonly open: boolean;
  readonly placement: TooltipPlacement;
  readonly disabled: boolean;
  readonly focused: boolean;
}

interface TooltipStoreState extends TooltipPartState {
  readonly hovered: boolean;
  readonly text: string;
  readonly ariaLabel: string | undefined;
  readonly interactive: boolean;
}

interface TooltipApi {
  readonly isOpen: () => boolean;
  readonly setOpen: (open: boolean, details?: TooltipChangeOpts) => boolean;
  readonly open: (details?: TooltipChangeOpts) => boolean;
  readonly close: (details?: TooltipChangeOpts) => boolean;
  readonly dismiss: (details?: TooltipChangeOpts) => boolean;
  readonly syncFocus: (focused: boolean) => void;
}

interface TooltipOptions extends PrimitiveBaseOptions {
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<TooltipChangeReason>) => void)
    | undefined;
  readonly text?: string | undefined;
  readonly placement?: TooltipPlacement | undefined;
  readonly disabled?: boolean | undefined;
  readonly interactive?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly controller?: TooltipController | undefined;
}

interface TooltipRenderOptions extends TooltipOptions {
  readonly id: string;
  readonly text: string;
  readonly anchorLabel?: string | undefined;
  readonly anchorZone?: NativeElement | undefined;
  readonly nativeTooltip?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof tooltipPrimitive.create> | undefined;
}

export const tooltipPrimitive = definePrimitive({
  name: 'tooltip',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    onOpenChange: 'callback',
    text: 'string',
    placement: 'string',
    disabled: 'boolean',
    interactive: 'boolean',
    focused: 'boolean',
    ariaLabel: 'string',
    controller: 'value',
  },
  state: (o: TooltipOptions): TooltipStoreState => ({
    open: o.open ?? o.defaultOpen ?? false,
    focused: o.focused === true,
    hovered: false,
    ...extractConfig(o),
  }),
  controlled: ['open'],
  sync: (o: TooltipOptions): Partial<TooltipStoreState> => ({
    ...(o.open !== undefined ? { open: o.open } : {}),
    ...extractConfig(o),
  }),
  api: (context): TooltipApi => {
    const change = createChange(context);
    const setOpen = (nextOpen: boolean, details?: TooltipChangeOpts): boolean => {
      const snap = context.store.get();
      if (nextOpen && (snap.disabled || snap.text.length === 0)) return false;
      return change('open', nextOpen, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
    };
    const syncFocus = (nextFocused: boolean): void => {
      if (context.store.get().focused === nextFocused) return;
      context.store.set({ focused: nextFocused });
      if (nextFocused) setOpen(true, { reason: 'trigger-focus', source: 'keyboard' });
      else if (!context.store.get().hovered)
        setOpen(false, { reason: 'focus-out', source: 'keyboard' });
    };
    return {
      isOpen: () => change.latest('open'),
      setOpen,
      open: (d) => setOpen(true, d),
      close: (d) => setOpen(false, d),
      dismiss: (d) =>
        setOpen(false, { reason: d?.reason ?? 'escape-key', source: d?.source ?? 'keyboard' }),
      syncFocus,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TooltipPartState>({
      state: projectState,
      attrs: (s) => ({
        'data-state': isVisible(s) ? 'open' : 'closed',
        'data-placement': s.placement,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    anchor: slot<BaseSlotProps, TooltipPartState>({
      focus: (s) => (s.interactive && !s.disabled ? 'tab-stop' : { none: 'Passive anchor' }),
      keys: ['Escape'],
      on: {
        hoverChange: (hovered, { store, api }) => {
          store.set({ hovered });
          if (hovered) api.open({ reason: 'trigger-hover', source: 'pointer' });
          else if (!store.get().focused) api.close({ reason: 'trigger-hover', source: 'pointer' });
        },
        focus: ({ api }) => api.syncFocus(true),
        blur: ({ api }) => api.syncFocus(false),
        keyDown: (event, { state, api }) => {
          if (event.key !== 'Escape' || !isVisible(state)) return;
          event.stopPropagation();
          api.dismiss();
        },
      },
      state: projectState,
      attrs: (s, { id }) => ({
        id: `${id}-anchor`,
        ...(isVisible(s) ? { 'aria-describedby': `${id}-surface` } : {}),
        ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        'data-state': isVisible(s) ? 'open' : 'closed',
        'data-placement': s.placement,
      }),
    }),
    surface: slot<BaseSlotProps, TooltipPartState>({
      role: 'tooltip',
      present: isVisible,
      state: projectState,
      attrs: (s, { id }) => ({
        id: `${id}-surface`,
        'data-state': 'open',
        'data-placement': s.placement,
      }),
    }),
  }),
  agent: { actions: ['setOpen', 'open', 'close', 'dismiss'] },
});

/** Creates an external imperative controller for a `tooltip` instance. */
export function createTooltipController(): TooltipController {
  return createController<TooltipApi>();
}

/** Renders a `tooltip` component into a GPUI `NativeElement` using the active skin. */
export function renderTooltip(
  context: KitRenderContext | undefined,
  options: TooltipRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(tooltipPrimitive, options, env, options.instance);
  const hostFocused =
    options.focused === true ||
    (env.host?.isPartFocused(formatPartAddress(instance.id, 'anchor', '')) ?? false);
  instance.api.syncFocus(hostFocused);

  const s = instance.getState();
  const shared = { instance, context, density: options.density };
  const anchorChild = options.anchorZone ?? options.anchorLabel;
  const nativeTip =
    options.nativeTooltip !== false && !s.disabled && s.text.length > 0 ? s.text : undefined;

  const anchorEl = renderPart({
    ...shared,
    part: instance.part('anchor'),
    container: 'row',
    focused: hostFocused,
    tooltip: nativeTip,
    children: anchorChild !== undefined ? [anchorChild] : [],
  });
  const surfaceEl = renderPart({
    ...shared,
    part: instance.part('surface'),
    container: 'column',
    variant: s.placement,
    size: s.text.length <= 5 ? 'xs' : s.text.length <= 16 ? 'sm' : 'md',
    children: buildSurfaceLines(s.text),
  });
  if (surfaceEl !== null) {
    applyPlacementAnchor(surfaceEl, s.placement);
    surfaceEl.whitespace_normal();
    env.host?.registerEscapeLayer({
      id: `tooltip:${instance.id}`,
      onEscape: () => {
        instance.api.dismiss();
        return true;
      },
    });
  } else {
    env.host?.releaseEscapeLayer(`tooltip:${instance.id}`);
  }
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      children: [anchorEl, surfaceEl],
    }) ?? div().id(options.id)
  );
}

function extractConfig(o: TooltipOptions) {
  return {
    placement: o.placement ?? ('top' as const),
    disabled: o.disabled === true,
    text: o.text ?? '',
    ariaLabel: o.ariaLabel,
    interactive: o.interactive ?? true,
  };
}

function isVisible(s: TooltipStoreState): boolean {
  return s.open && !s.disabled && s.text.length > 0;
}

function projectState(s: TooltipStoreState): TooltipPartState {
  return { open: isVisible(s), placement: s.placement, disabled: s.disabled, focused: s.focused };
}

function applyPlacementAnchor(el: NativeElement, placement: TooltipPlacement): void {
  if (placement === 'top') el.bottom('100%');
  else if (placement === 'bottom') el.top('100%');
  else if (placement === 'left') el.right('100%');
  else el.left('100%');
}

function buildSurfaceLines(text: string): readonly (NativeElement | string)[] {
  return text.includes('\n')
    ? text.split('\n').map((l) =>
        div()
          .whitespace_normal()
          .child(l.length > 0 ? l : ' '),
      )
    : [text];
}
