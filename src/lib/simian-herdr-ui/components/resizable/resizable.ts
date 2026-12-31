/**
 * Headless `resizable` primitive and GPUI adapter renderer.
 *
 * Splits two panes horizontally or vertically with a 1px divider in a 10/12px
 * hit strip and a 2x20 (or 20x2 vertical) grip, supporting keyboard stepping
 * (Arrow keys, Home, End, and Enter), pointer drag, nudge, and ratio clamping.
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
  type KitKeyEvent,
  type KitPointerEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, SkinStateKey } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
  type Store,
} from '../../store.ts';

type ResizableOrientation = 'horizontal' | 'vertical';
export type ResizableChangeReason = 'step-key' | 'drag' | 'nudge' | 'reset' | 'imperative';
type RatioDispatch = ChangeDispatchOptions<ResizableChangeReason>;
type DragCtx = { state: ResizableStoreState; api: ResizableApi; store: Store<ResizableStoreState> };
type PaneChild = NativeElement | string | null | undefined;
type ResizablePartState = Pick<ResizableStoreState, 'disabled' | 'pending'> & {
  readonly highlighted: boolean;
  readonly active: boolean;
};

interface ResizableApi {
  readonly getRatio: () => number;
  readonly getPercent: () => number;
  readonly isDragging: () => boolean;
  readonly setRatio: (next: number, details?: RatioDispatch) => boolean;
  readonly stepBy: (steps: number, details?: RatioDispatch) => boolean;
  readonly nudge: (deltaRatio: number, details?: RatioDispatch) => boolean;
  readonly reset: (details?: RatioDispatch) => boolean;
}

interface ResizableOptions extends PrimitiveBaseOptions {
  readonly ratio?: number | undefined;
  readonly defaultRatio?: number | undefined;
  readonly minRatio?: number | undefined;
  readonly maxRatio?: number | undefined;
  readonly step?: number | undefined;
  readonly dragSpan?: number | undefined;
  readonly orientation?: ResizableOrientation | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onRatioChange?:
    | ((ratio: number, details: ChangeDetails<ResizableChangeReason>) => void)
    | undefined;
  readonly controller?: ControllerHandle<ResizableApi> | undefined;
}

interface ResizableStoreState {
  readonly ratio: number;
  readonly initialRatio: number;
  readonly minRatio: number;
  readonly maxRatio: number;
  readonly step: number;
  readonly dragSpan: number;
  readonly orientation: ResizableOrientation;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly hovered: boolean;
  readonly drag: readonly [number, number] | null;
  readonly ariaLabel: string;
}

interface ResizableRenderOptions extends Omit<ResizableOptions, 'id'> {
  readonly id: string;
  readonly firstPane?: PaneChild;
  readonly secondPane?: PaneChild;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: ReturnType<typeof resizablePrimitive.create> | undefined;
}

export const resizablePrimitive = definePrimitive({
  name: 'resizable',
  options: {
    ratio: 'number',
    defaultRatio: 'number',
    minRatio: 'number',
    maxRatio: 'number',
    step: 'number',
    dragSpan: 'number',
    orientation: 'string',
    disabled: 'boolean',
    pending: 'boolean',
    ariaLabel: 'string',
    onRatioChange: 'callback',
    controller: 'value',
  },
  state: (o: ResizableOptions): ResizableStoreState => resolveState(o),
  controlled: ['ratio'],
  sync: (o: ResizableOptions, prev: ResizableStoreState) => resolveState(o, prev),
  api: (ctx): ResizableApi => {
    const change = createChange(ctx);
    const cur = (): number => change.latest('ratio');
    const setRatio = (next: number, d?: RatioDispatch): boolean => {
      const s = ctx.store.get();
      if (s.disabled || !Number.isFinite(next)) return false;
      return change('ratio', clamp(next, s.minRatio, s.minRatio, s.maxRatio), {
        reason: d?.reason ?? 'imperative',
        source: d?.source,
      });
    };
    return {
      getRatio: cur,
      getPercent: () => Math.round(cur() * 100),
      isDragging: () => ctx.store.get().drag !== null,
      setRatio,
      stepBy: (n, d) => setRatio(cur() + n * ctx.store.get().step, { reason: 'step-key', ...d }),
      nudge: (dx, d) => setRatio(cur() + dx, { reason: 'nudge', source: 'pointer', ...d }),
      reset: (d) => setRatio(ctx.store.get().initialRatio, { reason: 'reset', ...d }),
    };
  },
  slots: (slot) => {
    const dragOn = {
      pointerMove: (ev: KitPointerEvent, c: DragCtx) => handleDrag('move', ev, c),
      pointerUp: (ev: KitPointerEvent, c: DragCtx) => handleDrag('up', ev, c),
    };
    const deco = slot<BaseSlotProps, ResizablePartState>({
      role: 'presentation',
      state: projectPartState,
    });
    const paneSlot = (suffix: string) =>
      slot<BaseSlotProps>({
        attrs: (s, { id }) => ({ id: `${id}-${suffix}`, 'data-orientation': s.orientation }),
      });
    return {
      root: slot<BaseSlotProps>({
        attrs: (s) => ({
          'data-orientation': s.orientation,
          'data-ratio': String(Math.round(s.ratio * 100)),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          ...(s.drag !== null ? { 'data-dragging': '' } : {}),
          ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        }),
        on: dragOn,
      }),
      firstPane: paneSlot('first-pane'),
      handle: slot<BaseSlotProps, ResizablePartState>({
        role: 'separator',
        focus: 'tab-stop',
        keys: (s) =>
          s.orientation === 'vertical'
            ? ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter']
            : ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'],
        press: () => {},
        on: {
          ...dragOn,
          keyDown: (ev, c) => handleKey(ev, c.state, c.api),
          pointerDown: (ev, c) => handleDrag('down', ev, c),
          hoverChange: (h, c) => c.store.set({ hovered: !c.state.disabled && h }),
        },
        state: projectPartState,
        attrs: (s, { id }) => ({
          id: `${id}-handle`,
          'aria-label': s.ariaLabel,
          'aria-orientation': s.orientation === 'horizontal' ? 'vertical' : 'horizontal',
          'aria-valuenow': String(Math.round(s.ratio * 100)),
          'aria-valuemin': String(Math.round(s.minRatio * 100)),
          'aria-valuemax': String(Math.round(s.maxRatio * 100)),
          'aria-valuetext': `${Math.round(s.ratio * 100)}%`,
          'aria-controls': `${id}-first-pane`,
          'data-orientation': s.orientation,
          'data-state': s.drag !== null ? 'dragging' : s.hovered ? 'hover' : 'idle',
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        }),
      }),
      line: deco,
      grip: deco,
      secondPane: paneSlot('second-pane'),
    };
  },
  agent: { actions: ['setRatio', 'stepBy', 'nudge', 'reset'] },
});

/** Creates an external imperative controller for a `resizable` instance. */
export function createResizableController(): ControllerHandle<ResizableApi> {
  return createController<ResizableApi>();
}

/** Renders a `resizable` split pane into a GPUI `NativeElement` using the active skin. */
export function renderResizable(
  context: KitRenderContext | undefined,
  options: ResizableRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { firstPane, secondPane, density, focused, pressed, tooltip, instance, ...opts } = options;
  const inst = mountPrimitive(resizablePrimitive, opts, env, instance);
  const s = inst.getState();
  const effDensity: KitDensity = density ?? env.density ?? 'regular';
  const shared = { instance: inst, context, variant: s.orientation, density: effDensity };
  const extra: readonly SkinStateKey[] | undefined =
    !s.disabled && pressed ? ['active', 'pressed'] : undefined;
  const axis = s.orientation === 'horizontal' ? 'row' : 'column';
  const pane = (slot: 'firstPane' | 'secondPane', grow: number, child: PaneChild) =>
    renderPart({
      ...shared,
      part: inst.part(slot),
      container: 'column',
      styleOverride: { flexGrow: grow },
      children: [child],
    });
  return (
    renderPart({
      ...shared,
      part: inst.part('root'),
      container: axis,
      children: [
        pane('firstPane', s.ratio, firstPane),
        renderPart({
          ...shared,
          part: inst.part('handle'),
          variant: `${s.orientation}-${effDensity}`,
          container: axis,
          focused,
          extraStates: extra,
          tooltip,
          children: [
            renderPart({ ...shared, part: inst.part('line') }),
            renderPart({ ...shared, part: inst.part('grip'), extraStates: extra }),
          ],
        }),
        pane('secondPane', clamp(1 - s.ratio, 0.5, 0, 1), secondPane),
      ],
    }) ?? div().id(options.id)
  );
}

function resolveState(o: ResizableOptions, prev?: ResizableStoreState): ResizableStoreState {
  const minRatio = clamp(o.minRatio, 0.2, 0, 1);
  const maxRatio = clamp(o.maxRatio, 0.8, minRatio, 1);
  const initialRatio = clamp(o.defaultRatio, prev?.initialRatio ?? 0.5, minRatio, maxRatio);
  const disabled = o.disabled === true;
  return {
    ratio: clamp(o.ratio ?? prev?.ratio, initialRatio, minRatio, maxRatio),
    initialRatio,
    minRatio,
    maxRatio,
    step: o.step && Number.isFinite(o.step) && o.step > 0 ? o.step : 0.05,
    dragSpan: o.dragSpan && Number.isFinite(o.dragSpan) && o.dragSpan > 0 ? o.dragSpan : 400,
    orientation: o.orientation ?? 'horizontal',
    disabled,
    pending: o.pending === true,
    hovered: disabled ? false : (prev?.hovered ?? false),
    drag: disabled ? null : (prev?.drag ?? null),
    ariaLabel: o.ariaLabel ?? 'Resize panes',
  };
}

function projectPartState(s: ResizableStoreState): ResizablePartState {
  return {
    disabled: s.disabled,
    pending: s.pending,
    highlighted: !s.disabled && s.hovered,
    active: !s.disabled && s.drag !== null,
  };
}

function handleKey(ev: KitKeyEvent, s: ResizableStoreState, api: ResizableApi): void {
  if (s.disabled) return;
  const inc = s.orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
  const dec = s.orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
  const kb = { reason: 'step-key' as const, source: 'keyboard' as const };
  if (ev.key === inc || ev.key === dec) {
    api.stepBy((ev.key === inc ? 1 : -1) * (ev.modifiers.shift ? 2 : 1), kb);
  } else if (ev.key === 'Home' || ev.key === 'End') {
    api.setRatio(ev.key === 'Home' ? s.minRatio : s.maxRatio, kb);
  } else if (ev.key === 'Enter') {
    api.reset({ reason: 'reset', source: 'keyboard' });
  } else return;
  ev.stopPropagation();
}

function handleDrag(phase: 'down' | 'move' | 'up', ev: KitPointerEvent, c: DragCtx): void {
  if (phase === 'up') {
    if (c.state.drag !== null) c.store.set({ drag: null });
    return;
  }
  if (c.state.disabled) return;
  const pos = c.state.orientation === 'vertical' ? ev.y : ev.x;
  if (phase === 'down') {
    ev.stopPropagation();
    if ((ev.clickCount ?? 1) >= 2) c.api.reset({ reason: 'reset', source: 'pointer' });
    else c.store.set({ drag: [pos, c.api.getRatio()] });
  } else if (c.state.drag !== null) {
    c.api.setRatio(c.state.drag[1] + (pos - c.state.drag[0]) / c.state.dragSpan, {
      reason: 'drag',
      source: 'pointer',
    });
  }
}

function clamp(v: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 10000) / 10000;
}
