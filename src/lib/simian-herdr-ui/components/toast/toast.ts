/**
 * Headless `toast` primitive, bounded region stack, and GPUI adapter renderer.
 *
 * Announces transient outcomes without stealing keyboard focus on mount.
 * Routine tones (`neutral`, `info`, `accent`, and `success`) render
 * `role="status"`; urgent tones (`warning` and `danger`) render `role="alert"`.
 * Auto-dismiss schedules exclusively via `KitHost.schedule(cx, durationMs, ...)`
 * and pauses while pointer-hovered or while keyboard focus is inside the toast.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type AsyncContext, type Context, div, type NativeElement, type Task } from 'gpui-kit';
import { applySkinStyle } from '../../adapter/apply-skin.ts';
import type { KitHost } from '../../adapter/host.ts';
import { enterOverlay } from '../../adapter/overlay-motion.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import type { PressActionDetails } from '../../behaviors/press.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import { type KitDensity, type KitTone, resolvePartStyle } from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createChangeDetails,
  createController,
} from '../../store.ts';
import { renderButton } from '../button/button.ts';

export type ToastRole = 'alert' | 'status';
export type ToastChangeReason = 'close-press' | 'timeout' | 'imperative';
export type ToastRegionPlacement = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
type ToastChangeOpts = ChangeDispatchOptions<ToastChangeReason>;

interface ToastApi {
  readonly isOpen: () => boolean;
  readonly isPaused: () => boolean;
  readonly isHovered: () => boolean;
  readonly isFocusWithin: () => boolean;
  readonly getRole: () => ToastRole;
  readonly getTone: () => KitTone;
  readonly setOpen: (open: boolean, details?: ToastChangeOpts) => boolean;
  readonly open: (details?: ToastChangeOpts) => boolean;
  readonly close: (details?: ToastChangeOpts) => boolean;
  readonly dismiss: (details?: ToastChangeOpts) => boolean;
  readonly setHovered: (hovered: boolean) => void;
  readonly setFocusWithin: (focused: boolean) => void;
  readonly scheduleDismiss: (host: KitHost, cx: Context | AsyncContext) => boolean;
  readonly cancelDismiss: () => void;
}

export type ToastController = ControllerHandle<ToastApi>;

interface ToastOptions extends PrimitiveBaseOptions {
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<ToastChangeReason>) => void)
    | undefined;
  readonly onDismiss?: ((details: ChangeDetails<ToastChangeReason>) => void) | undefined;
  readonly tone?: KitTone | undefined;
  readonly urgent?: boolean | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly timestamp?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly dismissible?: boolean | undefined;
  readonly dismissLabel?: string | undefined;
  readonly durationMs?: number | undefined;
  readonly hasAction?: boolean | undefined;
  readonly controller?: ToastController | undefined;
}

interface ToastPartState {
  readonly open: boolean;
  readonly tone: KitTone;
  readonly role: ToastRole;
  readonly dismissible: boolean;
  readonly paused: boolean;
  readonly hovered: boolean;
  readonly focusWithin: boolean;
  readonly hasTitle: boolean;
  readonly hasDescription: boolean;
  readonly hasTimestamp: boolean;
  readonly hasAction: boolean;
}

interface ToastStoreState extends ToastPartState {
  readonly title: string;
  readonly description: string;
  readonly timestamp: string;
  readonly ariaLabel: string | undefined;
  readonly dismissLabel: string;
  readonly durationMs: number | null;
}

export interface ToastRenderOptions extends Omit<ToastOptions, 'id' | 'hasAction'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly symbolText?: string | undefined;
  readonly symbolZone?: NativeElement | null | undefined;
  readonly actionLabel?: string | undefined;
  readonly actionDisabled?: boolean | undefined;
  readonly onAction?: ((details: PressActionDetails) => unknown) | undefined;
  readonly actionZone?: NativeElement | null | undefined;
  readonly focusWithin?: boolean | undefined;
  readonly cx?: Context | AsyncContext | undefined;
  readonly instance?: ToastPrimitiveInstance | undefined;
}

export interface ToastRegionOptions {
  readonly id: string;
  readonly items: readonly ToastRenderOptions[];
  readonly maxVisible?: number | undefined;
  readonly placement?: ToastRegionPlacement | undefined;
  readonly floating?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly ariaLabel?: string | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly cx?: Context | AsyncContext | undefined;
}

export const toastPrimitive = definePrimitive({
  name: 'toast',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    onOpenChange: 'callback',
    onDismiss: 'callback',
    tone: 'string',
    urgent: 'boolean',
    title: 'string',
    description: 'string',
    timestamp: 'string',
    ariaLabel: 'string',
    dismissible: 'boolean',
    dismissLabel: 'string',
    durationMs: 'number',
    hasAction: 'boolean',
    controller: 'value',
  },
  state: (o: ToastOptions): ToastStoreState => ({
    open: o.open ?? o.defaultOpen ?? true,
    paused: false,
    hovered: false,
    focusWithin: false,
    ...extractToastConfig(o),
  }),
  controlled: ['open'],
  sync: (o: ToastOptions): Partial<ToastStoreState> => ({
    ...(o.open !== undefined ? { open: o.open } : {}),
    ...extractToastConfig(o),
  }),
  api: (context): ToastApi => {
    const change = createChange(context);
    let activeTask: Task | null = null;
    let scheduleGen = 0;

    const cancelDismiss = (): void => {
      scheduleGen += 1;
      if (activeTask !== null) {
        activeTask.cancel();
        activeTask = null;
      }
    };

    context.onDestroy(cancelDismiss);
    context.onOptions((next) => {
      if (next.open === false || normalizeDuration(next.durationMs) === null) cancelDismiss();
    });

    const setOpen = (nextOpen: boolean, details?: ToastChangeOpts): boolean => {
      const reason: ToastChangeReason = details?.reason ?? 'imperative';
      const source = details?.source;
      if (!nextOpen && reason === 'close-press' && !context.store.get().dismissible) return false;
      if (change.latest('open') === nextOpen) return false;
      if (!nextOpen) {
        const dismissCb = context.options().onDismiss;
        if (dismissCb !== undefined) {
          const d = createChangeDetails(reason, source);
          dismissCb(d);
          if (d.canceled) return false;
        }
      }
      const changed = change('open', nextOpen, { reason, source });
      if (changed && !nextOpen) cancelDismiss();
      return changed;
    };

    const setPauseFlag = (key: 'hovered' | 'focusWithin', value: boolean): void => {
      const snap = context.store.get();
      const hovered = key === 'hovered' ? value : snap.hovered;
      const focusWithin = key === 'focusWithin' ? value : snap.focusWithin;
      if (value) cancelDismiss();
      context.store.set({ hovered, focusWithin, paused: hovered || focusWithin });
    };

    const scheduleDismiss = (host: KitHost, cx: Context | AsyncContext): boolean => {
      const snap = context.store.get();
      if (!change.latest('open') || snap.paused || snap.durationMs === null) return false;
      if (activeTask !== null && !activeTask.is_done()) return true;
      const gen = scheduleGen + 1;
      scheduleGen = gen;
      activeTask = host.schedule(cx, snap.durationMs, () => {
        if (gen !== scheduleGen) return;
        activeTask = null;
        const latest = context.store.get();
        if (!latest.open || latest.paused) return;
        setOpen(false, { reason: 'timeout', source: 'programmatic' });
      });
      return true;
    };

    return {
      isOpen: () => change.latest('open'),
      isPaused: () => context.store.get().paused,
      isHovered: () => context.store.get().hovered,
      isFocusWithin: () => context.store.get().focusWithin,
      getRole: () => context.store.get().role,
      getTone: () => context.store.get().tone,
      setOpen,
      open: (d) => setOpen(true, d),
      close: (d) => setOpen(false, d),
      dismiss: (d) => setOpen(false, { reason: d?.reason ?? 'close-press', source: d?.source }),
      setHovered: (v) => setPauseFlag('hovered', v),
      setFocusWithin: (v) => setPauseFlag('focusWithin', v),
      scheduleDismiss,
      cancelDismiss,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ToastPartState>({
      role: 'status',
      present: (s) => s.open,
      state: projectToastPartState,
      attrs: (s, ctx) => ({
        'aria-live': s.role === 'alert' ? 'assertive' : 'polite',
        ...(s.ariaLabel
          ? { 'aria-label': s.ariaLabel }
          : s.hasTitle
            ? { 'aria-labelledby': `${ctx.id}-title` }
            : {}),
        ...(s.hasDescription ? { 'aria-describedby': `${ctx.id}-description` } : {}),
        'data-state': s.open ? 'open' : 'closed',
        'data-tone': s.tone,
        'data-paused': s.paused ? 'true' : 'false',
        'data-dismissible': s.dismissible ? 'true' : 'false',
      }),
    }),
    symbol: slot<BaseSlotProps, ToastPartState>({
      role: 'presentation',
      state: projectToastPartState,
      attrs: (s) => ({ 'aria-hidden': 'true', 'data-tone': s.tone }),
    }),
    content: slot<BaseSlotProps, ToastPartState>({
      present: (s) => s.hasTitle || s.hasDescription || s.hasTimestamp,
      state: projectToastPartState,
    }),
    title: slot<BaseSlotProps, ToastPartState>({
      present: (s) => s.hasTitle,
      state: projectToastPartState,
    }),
    description: slot<BaseSlotProps, ToastPartState>({
      present: (s) => s.hasDescription,
      state: projectToastPartState,
    }),
    timestamp: slot<BaseSlotProps, ToastPartState>({
      role: 'time',
      present: (s) => s.hasTimestamp,
      state: projectToastPartState,
    }),
    action: slot<BaseSlotProps, ToastPartState>({
      present: (s) => s.hasAction,
      state: projectToastPartState,
    }),
    dismiss: slot<BaseSlotProps, ToastPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.dismissible,
      state: projectToastPartState,
      attrs: (s) => ({ 'aria-label': s.dismissLabel }),
      press: ({ api }, event) => {
        api.dismiss({ reason: 'close-press', source: event?.source ?? 'pointer' });
      },
      on: {
        focus: ({ api }) => api.setFocusWithin(true),
        blur: ({ api }) => api.setFocusWithin(false),
      },
    }),
  }),
  agent: { actions: ['setOpen', 'open', 'close', 'dismiss'] },
});

type ToastPrimitiveInstance = ReturnType<typeof toastPrimitive.create>;

/** Creates an external imperative controller for a `toast` instance. */
export function createToastController(): ToastController {
  return createController<ToastApi>();
}

/** Renders a single `toast` component into a GPUI `NativeElement` without stealing focus. */
export function renderToast(
  context: KitRenderContext | undefined,
  options: ToastRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const tone: KitTone = options.tone ?? 'neutral';
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const actionChild = buildActionChild(context, options, tone, density);
  const instance = mountPrimitive(
    toastPrimitive,
    { ...options, tone, hasAction: actionChild !== null },
    env,
    options.instance,
  );

  const focusedAddr = env.host?.focusedPartAddress() ?? null;
  const hostFocusWithin =
    options.focusWithin === true ||
    (focusedAddr !== null &&
      (focusedAddr.startsWith(`${instance.id}:`) || focusedAddr.startsWith(`${instance.id}-`)));
  instance.api.setFocusWithin(hostFocusWithin);

  const s = instance.getState();
  if (s.open && !s.paused && s.durationMs !== null && env.host !== undefined && options.cx) {
    instance.api.scheduleDismiss(env.host, options.cx);
  }

  const shared = { instance, context, tone: s.tone, density, reducedMotion: options.reducedMotion };
  const customSymbol = options.symbolZone ?? (options.symbolText || undefined);
  const titleEl = renderPart({
    ...shared,
    part: instance.part('title'),
    children: s.hasTitle ? [s.title] : [],
  });
  const descriptionEl = renderPart({
    ...shared,
    part: instance.part('description'),
    children: s.hasDescription ? [s.description] : [],
  });
  descriptionEl?.whitespace_normal();
  const timestampEl = renderPart({
    ...shared,
    part: instance.part('timestamp'),
    children: s.hasTimestamp ? [s.timestamp] : [],
  });
  const contentChildren: (NativeElement | null)[] =
    titleEl !== null && timestampEl !== null
      ? [
          h_flex()
            .id(`${options.id}-header`)
            .w_full()
            .items_center()
            .justify_between()
            .gap(env.tokens.space.s8)
            .children([titleEl, timestampEl]),
          descriptionEl,
        ]
      : [titleEl, descriptionEl, timestampEl];

  const rootEl = renderPart({
    ...shared,
    part: { ...instance.part('root'), role: s.role },
    container: 'row',
    children: [
      renderPart({
        ...shared,
        part: instance.part('symbol'),
        container: 'row',
        ...(customSymbol !== undefined ? { children: [customSymbol] } : {}),
      }),
      renderPart({
        ...shared,
        part: instance.part('content'),
        container: 'column',
        children: contentChildren,
      }),
      renderPart({
        ...shared,
        part: instance.part('action'),
        container: 'row',
        children: actionChild !== null ? [actionChild] : [],
      }),
      renderPart({ ...shared, part: instance.part('dismiss'), container: 'row', children: ['×'] }),
    ],
  });

  enterOverlay(
    { owner: instance, env: options.reducedMotion ? { ...env, reducedMotion: true } : env },
    instance.id,
    rootEl,
    'toast',
  );
  if (rootEl === null) return div().id(`${options.id}-closed`);

  rootEl.on_hover((hovered: boolean, cx: Context) => {
    const revBefore = instance.store.version();
    instance.api.setHovered(hovered);
    if (!hovered && env.host !== undefined) instance.api.scheduleDismiss(env.host, cx);
    if (instance.store.version() !== revBefore && typeof cx.notify === 'function') cx.notify();
  });
  return rootEl;
}

/**
 * Renders a bounded toast region stacking up to `maxVisible` open toasts
 * without intercepting pointer or keyboard focus on the underlying task.
 */
export function renderToastRegion(
  context: KitRenderContext | undefined,
  options: ToastRegionOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const maxVisible = Math.max(1, Math.floor(options.maxVisible ?? 3));
  const variant = options.floating === true ? (options.placement ?? 'bottom-right') : 'inline';
  const visibleItems: ToastRenderOptions[] = [];
  for (const item of options.items) {
    if (visibleItems.length >= maxVisible) break;
    if (isToastItemOpen(item, env.host)) visibleItems.push(item);
  }

  const regionStyle = resolvePartStyle(
    env.skin,
    env.tokens,
    { component: 'toast', part: 'region', variant, density },
    NEUTRAL_SKIN,
  );
  const container = v_flex()
    .id(options.id)
    .role('region')
    .accessibility_label(options.ariaLabel ?? 'Notifications');
  applySkinStyle(container, regionStyle, options.id, {
    reducedMotion: options.reducedMotion ?? env.reducedMotion,
  });

  return container.children(
    visibleItems.map((item) =>
      renderToast(context, {
        ...item,
        density: item.density ?? density,
        reducedMotion: item.reducedMotion ?? options.reducedMotion,
        cx: item.cx ?? options.cx,
      }),
    ),
  );
}

function extractToastConfig(o: ToastOptions) {
  const tone: KitTone = o.tone ?? 'neutral';
  const isAlertTone = tone === 'warning' || tone === 'danger' || o.urgent === true;
  const title = o.title?.trim() ?? '';
  const description = o.description?.trim() ?? '';
  const timestamp = o.timestamp?.trim() ?? '';
  return {
    tone,
    role: (isAlertTone ? 'alert' : 'status') as ToastRole,
    dismissible: o.dismissible ?? true,
    hasTitle: title.length > 0,
    hasDescription: description.length > 0,
    hasTimestamp: timestamp.length > 0,
    hasAction: o.hasAction === true,
    title,
    description,
    timestamp,
    ariaLabel: o.ariaLabel,
    dismissLabel: o.dismissLabel ?? 'Dismiss notification',
    durationMs: normalizeDuration(o.durationMs),
  };
}

function normalizeDuration(durationMs: number | undefined): number | null {
  return durationMs !== undefined && Number.isFinite(durationMs) && durationMs > 0
    ? durationMs
    : null;
}

function projectToastPartState(s: ToastStoreState): ToastPartState {
  const {
    title: _t,
    description: _d,
    timestamp: _ts,
    ariaLabel: _a,
    dismissLabel: _dl,
    durationMs: _dm,
    ...partState
  } = s;
  return partState;
}

function buildActionChild(
  context: KitRenderContext | undefined,
  options: ToastRenderOptions,
  tone: KitTone,
  density: KitDensity,
): NativeElement | null {
  if (options.actionZone !== undefined && options.actionZone !== null) return options.actionZone;
  const label = options.actionLabel?.trim() ?? '';
  if (label.length === 0) return null;
  return renderButton(context, {
    id: `${options.id}-action-btn`,
    label,
    variant: 'outline',
    tone,
    density,
    size: density === 'compact' ? 'xs' : 'sm',
    disabled: options.actionDisabled,
    onPress: options.onAction,
  });
}

function isToastItemOpen(item: ToastRenderOptions, host: KitHost | undefined): boolean {
  if (item.open !== undefined) return item.open;
  const existing = host?.getInstance('toast', item.id);
  if (existing !== undefined) {
    return (existing.getState() as { open?: unknown }).open === true;
  }
  return item.defaultOpen ?? true;
}
