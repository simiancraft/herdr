/**
 * Headless `viewport` 2D pan and zoom spatial canvas primitive and GPUI adapter renderer.
 *
 * Supports pointer drag panning with window-level drag tracking, scroll-wheel
 * zoom-toward-pointer (keeping the world point under the cursor stationary),
 * keyboard pan/zoom/reset/fit navigation (Arrow keys, +, =, -, 0, Home key, f,
 * and Enter), toolbar controls composed with `renderButton`, a monospace HUD
 * readout, optional origin crosshair, and projected spatial items with
 * selection and named `contentZone` overrides.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  clampViewportZoom,
  DEFAULT_VIEWPORT_TRANSFORM,
  fitBoundsToViewport,
  panViewport,
  stepViewportZoom,
  type ViewportBounds,
  type ViewportLimits,
  type ViewportPoint,
  type ViewportTransform,
  worldToScreen,
  zoomViewportAtPoint,
} from '../../behaviors/viewport.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, SkinPartStyle } from '../../skins/contract.ts';
import { READOUT_FONT } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createChangeDetails,
  createController,
} from '../../store.ts';
import { renderButton } from '../button/button.ts';

export type ViewportTransformChangeReason =
  | 'drag'
  | 'wheel'
  | 'keyboard-pan'
  | 'keyboard-zoom'
  | 'toolbar-zoom'
  | 'reset'
  | 'fit'
  | 'imperative';

export type ViewportSelectionChangeReason = 'item-press' | 'clear' | 'imperative';

export interface ViewportItem {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly badge?: string | undefined;
  readonly selected?: boolean | undefined;
  readonly contentZone?: NativeElement | undefined;
}

export interface ViewportApi {
  readonly getTransform: () => ViewportTransform;
  readonly getSelectedItemId: () => string | null;
  readonly setTransform: (
    next: ViewportTransform,
    details?: ChangeDispatchOptions<ViewportTransformChangeReason>,
  ) => boolean;
  readonly panBy: (
    deltaX: number,
    deltaY: number,
    details?: ChangeDispatchOptions<ViewportTransformChangeReason>,
  ) => boolean;
  readonly zoomAt: (
    nextZoom: number,
    anchor: ViewportPoint,
    details?: ChangeDispatchOptions<ViewportTransformChangeReason>,
  ) => boolean;
  readonly stepZoom: (
    factor: number,
    anchor?: ViewportPoint,
    details?: ChangeDispatchOptions<ViewportTransformChangeReason>,
  ) => boolean;
  readonly reset: (details?: ChangeDispatchOptions<ViewportTransformChangeReason>) => boolean;
  readonly fit: (details?: ChangeDispatchOptions<ViewportTransformChangeReason>) => boolean;
  readonly selectItem: (
    id: string | null,
    details?: ChangeDispatchOptions<ViewportSelectionChangeReason>,
  ) => boolean;
}

export type ViewportController = ControllerHandle<ViewportApi>;

export interface ViewportOptions extends PrimitiveBaseOptions {
  readonly items?: readonly ViewportItem[] | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly transform?: ViewportTransform | undefined;
  readonly defaultTransform?: ViewportTransform | undefined;
  readonly minZoom?: number | undefined;
  readonly maxZoom?: number | undefined;
  readonly contentBounds?: ViewportBounds | undefined;
  readonly selectedItemId?: string | null | undefined;
  readonly defaultSelectedItemId?: string | null | undefined;
  readonly showToolbar?: boolean | undefined;
  readonly showHud?: boolean | undefined;
  readonly showOriginCrosshair?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onTransformChange?:
    | ((next: ViewportTransform, details: ChangeDetails<ViewportTransformChangeReason>) => void)
    | undefined;
  readonly onSelectedItemChange?:
    | ((id: string | null, details: ChangeDetails<ViewportSelectionChangeReason>) => void)
    | undefined;
  readonly controller?: ViewportController | undefined;
}

export interface ViewportRenderOptions extends ViewportOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly instance?: ViewportPrimitiveInstance | undefined;
}

interface ViewportDragSession {
  readonly startX: number;
  readonly startY: number;
  readonly startTransform: ViewportTransform;
}

interface ViewportStoreState {
  readonly transform: ViewportTransform;
  readonly selectedItemId: string | null;
  readonly width: number;
  readonly height: number;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly showToolbar: boolean;
  readonly showHud: boolean;
  readonly showOriginCrosshair: boolean;
  readonly ariaLabel: string;
  readonly disabled: boolean;
  readonly drag: ViewportDragSession | null;
}

interface ViewportPartState {
  readonly disabled: boolean;
  readonly dragging: boolean;
  readonly zoom: number;
}

interface ViewportItemSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
}

type StageRoleAttrs = {
  readonly [dataAttr: `data-${string}`]: string | undefined;
  readonly id?: string | undefined;
  readonly tabindex?: string | undefined;
  readonly 'aria-roledescription': '2D pan and zoom viewport';
  readonly 'aria-label': string;
  readonly 'aria-disabled'?: 'true' | undefined;
};

const DEFAULT_WIDTH = 460;
const DEFAULT_HEIGHT = 240;
const DEFAULT_MIN_ZOOM = 0.25;
const DEFAULT_MAX_ZOOM = 4;
const DEFAULT_ITEM_WIDTH = 96;
const DEFAULT_ITEM_HEIGHT = 28;
const KEYBOARD_PAN_STEP = 24;
const KEYBOARD_PAN_SHIFT_STEP = 48;
const ZOOM_IN_FACTOR = 1.25;
const ZOOM_OUT_FACTOR = 0.8;
const STAGE_HANDLED_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  '+',
  '=',
  '-',
  '0',
  'Home',
  'f',
  'F',
  'Enter',
] as const;

const ITEM_SLOT_SCHEMA = {
  id: 'string',
  label: 'string',
  selected: 'boolean',
} as const;

export const viewportPrimitive = definePrimitive({
  name: 'viewport',
  options: {
    items: 'list',
    width: 'number',
    height: 'number',
    transform: 'value',
    defaultTransform: 'value',
    minZoom: 'number',
    maxZoom: 'number',
    contentBounds: 'value',
    selectedItemId: 'value',
    defaultSelectedItemId: 'value',
    showToolbar: 'boolean',
    showHud: 'boolean',
    showOriginCrosshair: 'boolean',
    ariaLabel: 'string',
    disabled: 'boolean',
    onTransformChange: 'callback',
    onSelectedItemChange: 'callback',
    controller: 'value',
  },
  controlled: ['transform', 'selectedItemId'],
  state: (options: ViewportOptions): ViewportStoreState => {
    const base = buildViewportSlice(options);
    const limits: ViewportLimits = { minZoom: base.minZoom, maxZoom: base.maxZoom };
    const initialTransform = sanitizeTransform(
      options.transform ?? options.defaultTransform ?? DEFAULT_VIEWPORT_TRANSFORM,
      limits,
    );
    return {
      ...base,
      transform: initialTransform,
      selectedItemId: options.selectedItemId ?? options.defaultSelectedItemId ?? null,
      drag: null,
    };
  },
  sync: (options: ViewportOptions, current: ViewportStoreState): Partial<ViewportStoreState> => {
    const base = buildViewportSlice(options);
    const limits: ViewportLimits = { minZoom: base.minZoom, maxZoom: base.maxZoom };
    const incomingTransform =
      options.transform !== undefined
        ? sanitizeTransform(options.transform, limits)
        : sanitizeTransform(current.transform, limits);
    const nextTransform = transformsEqual(current.transform, incomingTransform)
      ? current.transform
      : incomingTransform;
    return {
      ...base,
      transform: nextTransform,
      selectedItemId:
        options.selectedItemId !== undefined ? options.selectedItemId : current.selectedItemId,
      drag: base.disabled ? null : current.drag,
    };
  },
  api: (context): ViewportApi => {
    const change = createChange(context);
    let pendingSelectedItemId: string | null | undefined;

    context.store.subscribe((_next, changedKeys) => {
      if (changedKeys.has('selectedItemId')) {
        pendingSelectedItemId = undefined;
      }
    });

    const getLimits = (): ViewportLimits => {
      const s = context.store.get();
      return { minZoom: s.minZoom, maxZoom: s.maxZoom };
    };

    const currentTransform = (): ViewportTransform => change.latest('transform');

    const commitTransform = (
      candidate: ViewportTransform,
      details?: ChangeDispatchOptions<ViewportTransformChangeReason>,
      fallbackReason: ViewportTransformChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const sanitized = sanitizeTransform(candidate, getLimits());
      if (transformsEqual(currentTransform(), sanitized)) {
        return false;
      }
      return change('transform', sanitized, {
        reason: details?.reason ?? fallbackReason,
        source: details?.source,
      });
    };

    const commitSelection = (
      nextId: string | null,
      details?: ChangeDispatchOptions<ViewportSelectionChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const currentId =
        pendingSelectedItemId !== undefined ? pendingSelectedItemId : s.selectedItemId;
      if (Object.is(currentId, nextId)) return false;

      const reason: ViewportSelectionChangeReason =
        details?.reason ?? (nextId === null ? 'clear' : 'imperative');
      const envelope = createChangeDetails(reason, details?.source);
      context.options().onSelectedItemChange?.(nextId, envelope);
      if (envelope.canceled) return false;

      if (!context.isControlled('selectedItemId')) {
        pendingSelectedItemId = nextId;
        context.store.set({ selectedItemId: nextId });
        pendingSelectedItemId = undefined;
      } else {
        pendingSelectedItemId = nextId;
      }
      return true;
    };

    return {
      getTransform: currentTransform,
      getSelectedItemId: () =>
        pendingSelectedItemId !== undefined
          ? pendingSelectedItemId
          : context.store.get().selectedItemId,
      setTransform: (next, details) => commitTransform(next, details, 'imperative'),
      panBy: (deltaX, deltaY, details) =>
        commitTransform(panViewport(currentTransform(), deltaX, deltaY), details, 'imperative'),
      zoomAt: (nextZoom, anchor, details) =>
        commitTransform(
          zoomViewportAtPoint(currentTransform(), nextZoom, anchor, getLimits()),
          details,
          'imperative',
        ),
      stepZoom: (factor, anchor, details) => {
        const s = context.store.get();
        const pivot = anchor ?? { x: s.width / 2, y: s.height / 2 };
        return commitTransform(
          stepViewportZoom(currentTransform(), factor, pivot, getLimits()),
          details,
          'imperative',
        );
      },
      reset: (details) => commitTransform(DEFAULT_VIEWPORT_TRANSFORM, details, 'reset'),
      fit: (details) => {
        const s = context.store.get();
        const bounds = resolveContentBounds(context.options());
        const target =
          bounds !== null
            ? fitBoundsToViewport(bounds, { width: s.width, height: s.height }, getLimits())
            : DEFAULT_VIEWPORT_TRANSFORM;
        return commitTransform(target, details, 'fit');
      },
      selectItem: (id, details) => commitSelection(id, details),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ViewportPartState>({
      state: projectViewportPartState,
      attrs: (s) => ({
        'data-zoom': String(Math.round(s.transform.zoom * 100)),
        'data-pan-x': String(Math.round(s.transform.panX)),
        'data-pan-y': String(Math.round(s.transform.panY)),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    toolbar: slot<BaseSlotProps, ViewportPartState>({
      role: 'toolbar',
      keys: { none: 'Composed renderButton controls manage individual keyboard activation.' },
      present: (s) => s.showToolbar,
      state: projectViewportPartState,
      attrs: (s) => ({
        'aria-label': `${s.ariaLabel} controls`,
        'aria-orientation': 'horizontal',
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    hud: slot<BaseSlotProps, ViewportPartState>({
      role: 'status',
      present: (s) => s.showHud,
      state: projectViewportPartState,
      attrs: (s) => ({
        'aria-live': 'polite',
        'aria-label': 'Viewport coordinates and zoom',
        'data-zoom': String(Math.round(s.transform.zoom * 100)),
      }),
    }),
    stage: slot<BaseSlotProps, ViewportPartState>({
      role: 'region',
      focus: 'tab-stop',
      keys: STAGE_HANDLED_KEYS,
      state: projectViewportPartState,
      attrs: (s): StageRoleAttrs => ({
        'aria-roledescription': '2D pan and zoom viewport',
        'aria-label': s.ariaLabel,
        'data-zoom': String(Math.round(s.transform.zoom * 100)),
        'data-pan-x': String(Math.round(s.transform.panX)),
        'data-pan-y': String(Math.round(s.transform.panY)),
        ...(s.drag !== null ? { 'data-dragging': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleStageKeyDown(event, state, api),
        pointerDown: (event, { state, api, store }) => {
          if (state.disabled) return;
          event.stopPropagation();
          store.set({
            drag: {
              startX: event.x,
              startY: event.y,
              startTransform: api.getTransform(),
            },
          });
        },
        pointerMove: (event, { state, api, store }) => {
          if (state.drag === null) return;
          if (state.disabled || event.button !== 'left') {
            store.set({ drag: null });
            return;
          }
          const dx = event.x - state.drag.startX;
          const dy = event.y - state.drag.startY;
          api.setTransform(panViewport(state.drag.startTransform, dx, dy), {
            reason: 'drag',
            source: 'pointer',
          });
        },
        pointerUp: (_event, { state, store }) => {
          if (state.drag !== null) {
            store.set({ drag: null });
          }
        },
        wheel: (event, { state, api }) => {
          if (state.disabled || !Number.isFinite(event.deltaY) || event.deltaY === 0) return;
          event.stopPropagation();
          const factor = event.deltaY > 0 ? ZOOM_IN_FACTOR : ZOOM_OUT_FACTOR;
          const anchor: ViewportPoint = {
            x: Number.isFinite(event.x) ? event.x : state.width / 2,
            y: Number.isFinite(event.y) ? event.y : state.height / 2,
          };
          api.stepZoom(factor, anchor, { reason: 'wheel', source: 'pointer' });
        },
      },
    }),
    item: slot<ViewportItemSlotProps, { readonly selected: boolean; readonly disabled: boolean }>({
      role: 'button',
      focus: 'roving',
      props: ITEM_SLOT_SCHEMA,
      state: (s, { props }) => ({
        selected: props.selected,
        disabled: s.disabled,
      }),
      attrs: (s, { props }) => ({
        tabindex: props.selected && !s.disabled ? '0' : '-1',
        'aria-label': props.label,
        'aria-pressed': props.selected ? 'true' : 'false',
        ...(props.selected ? { 'data-selected': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
      }),
      press: ({ api, props }, event) => {
        api.selectItem(props.id, {
          reason: 'item-press',
          source: event?.source ?? 'pointer',
        });
      },
      on: {
        pointerDown: (event) => {
          event.stopPropagation();
        },
      },
    }),
  }),
  agent: {
    actions: ['setTransform', 'panBy', 'zoomAt', 'stepZoom', 'reset', 'fit', 'selectItem'],
  },
});

export type ViewportPrimitiveInstance = ReturnType<typeof viewportPrimitive.create>;

/** Creates an external imperative controller handle for a `viewport` instance. */
export function createViewportController(): ViewportController {
  return createController<ViewportApi>();
}

/** Renders a `viewport` 2D pan and zoom canvas into a GPUI `NativeElement`. */
export function renderViewport(
  context: KitRenderContext | undefined,
  options: ViewportRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(viewportPrimitive, primOpts, env, explicitInstance);
  const state = instance.getState();
  const transform = state.transform;
  const items = options.items ?? [];
  const shared = { instance, context, density };

  const hudEl = renderPart({
    ...shared,
    part: instance.part('hud'),
    container: 'row',
    children: [formatViewportHud(transform)],
  });

  const toolbarEl = state.showToolbar
    ? renderPart({
        ...shared,
        part: instance.part('toolbar'),
        container: 'row',
        children: [
          h_flex()
            .id(`${options.id}-toolbar-actions`)
            .gap(env.tokens.space.s4)
            .items_center()
            .children([
              renderButton(context, {
                id: `${options.id}-zoom-out`,
                label: '-',
                ariaLabel: 'Zoom out',
                size: 'xs',
                variant: 'subtle',
                density,
                disabled: state.disabled || transform.zoom <= state.minZoom,
                onPress: () =>
                  instance.api.stepZoom(ZOOM_OUT_FACTOR, undefined, {
                    reason: 'toolbar-zoom',
                    source: 'pointer',
                  }),
              }),
              renderButton(context, {
                id: `${options.id}-zoom-in`,
                label: '+',
                ariaLabel: 'Zoom in',
                size: 'xs',
                variant: 'subtle',
                density,
                disabled: state.disabled || transform.zoom >= state.maxZoom,
                onPress: () =>
                  instance.api.stepZoom(ZOOM_IN_FACTOR, undefined, {
                    reason: 'toolbar-zoom',
                    source: 'pointer',
                  }),
              }),
              renderButton(context, {
                id: `${options.id}-reset`,
                label: '100%',
                ariaLabel: 'Reset viewport',
                size: 'xs',
                variant: 'subtle',
                density,
                disabled: state.disabled,
                onPress: () =>
                  instance.api.reset({
                    reason: 'reset',
                    source: 'pointer',
                  }),
              }),
              renderButton(context, {
                id: `${options.id}-fit`,
                label: 'Fit',
                ariaLabel: 'Fit content to viewport',
                size: 'xs',
                variant: 'subtle',
                density,
                disabled: state.disabled,
                onPress: () =>
                  instance.api.fit({
                    reason: 'fit',
                    source: 'pointer',
                  }),
              }),
            ]),
          hudEl,
        ],
      })
    : null;

  const stageChildren: Array<NativeElement | null> = [];

  if (state.showOriginCrosshair) {
    const origin = worldToScreen({ x: 0, y: 0 }, transform);
    const originX = Math.round(origin.x);
    const originY = Math.round(origin.y);
    const hairline = env.tokens.stroke.hairline;
    const zero = env.tokens.space.s0;
    if (originY >= 0 && originY <= state.height) {
      stageChildren.push(
        div()
          .id(`${options.id}-axis-x`)
          .absolute()
          .left(zero)
          .top(originY)
          .w_full()
          .h(hairline)
          .bg(env.tokens.colors.rule),
      );
    }
    if (originX >= 0 && originX <= state.width) {
      stageChildren.push(
        div()
          .id(`${options.id}-axis-y`)
          .absolute()
          .left(originX)
          .top(zero)
          .w(hairline)
          .h_full()
          .bg(env.tokens.colors.rule),
      );
    }
  }

  if (items.length === 0) {
    stageChildren.push(
      div()
        .id(`${options.id}-empty`)
        .absolute()
        .inset_0()
        .flex()
        .items_center()
        .justify_center()
        .font_family(READOUT_FONT)
        .text_size(env.tokens.fontSize.xs)
        .text_color(env.tokens.colors.dim)
        .child('Empty spatial stage'),
    );
  } else {
    for (const item of items) {
      const projected = worldToScreen({ x: item.x, y: item.y }, transform);
      const isSelected = item.selected === true || state.selectedItemId === item.id;
      const itemOverride: SkinPartStyle = {
        position: 'absolute',
        inset: {
          left: Math.round(projected.x),
          top: Math.round(projected.y),
        },
        ...(item.width !== undefined ? { width: item.width } : {}),
        ...(item.height !== undefined ? { height: item.height } : {}),
      };
      const itemChildren: Array<NativeElement | string> =
        item.contentZone !== undefined
          ? [item.contentZone]
          : item.badge !== undefined && item.badge.length > 0
            ? [
                div().truncate().child(item.label),
                div()
                  .font_family(READOUT_FONT)
                  .text_size(env.tokens.fontSize.nano)
                  .text_color(env.tokens.colors.muted)
                  .child(item.badge),
              ]
            : [item.label];

      stageChildren.push(
        renderPart({
          ...shared,
          part: instance.part('item', {
            id: item.id,
            label: item.label,
            selected: isSelected,
          }),
          container: 'row',
          styleOverride: itemOverride,
          children: itemChildren,
        }),
      );
    }
  }

  const stageEl = renderPart({
    ...shared,
    part: instance.part('stage'),
    focused,
    windowDrag: true,
    styleOverride: {
      width: state.width,
      height: state.height,
    },
    children: stageChildren,
  });

  const standaloneHud = !state.showToolbar ? hudEl : null;

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      styleOverride: { width: state.width },
      children: [toolbarEl, standaloneHud, stageEl],
    }) ?? div().id(options.id)
  );
}

function handleStageKeyDown(event: KitKeyEvent, state: ViewportStoreState, api: ViewportApi): void {
  if (state.disabled) return;
  const panStep = event.modifiers.shift ? KEYBOARD_PAN_SHIFT_STEP : KEYBOARD_PAN_STEP;
  const key = event.key;
  const char = event.keyChar;

  if (key === 'ArrowLeft') {
    event.stopPropagation();
    api.panBy(panStep, 0, { reason: 'keyboard-pan', source: 'keyboard' });
  } else if (key === 'ArrowRight') {
    event.stopPropagation();
    api.panBy(-panStep, 0, { reason: 'keyboard-pan', source: 'keyboard' });
  } else if (key === 'ArrowUp') {
    event.stopPropagation();
    api.panBy(0, panStep, { reason: 'keyboard-pan', source: 'keyboard' });
  } else if (key === 'ArrowDown') {
    event.stopPropagation();
    api.panBy(0, -panStep, { reason: 'keyboard-pan', source: 'keyboard' });
  } else if (key === '+' || key === '=' || char === '+' || char === '=') {
    event.stopPropagation();
    api.stepZoom(ZOOM_IN_FACTOR, undefined, { reason: 'keyboard-zoom', source: 'keyboard' });
  } else if (key === '-' || char === '-') {
    event.stopPropagation();
    api.stepZoom(ZOOM_OUT_FACTOR, undefined, { reason: 'keyboard-zoom', source: 'keyboard' });
  } else if (key === '0' || char === '0' || key === 'Home') {
    event.stopPropagation();
    api.reset({ reason: 'reset', source: 'keyboard' });
  } else if (key === 'f' || key === 'F' || char === 'f' || char === 'F' || key === 'Enter') {
    event.stopPropagation();
    api.fit({ reason: 'fit', source: 'keyboard' });
  }
}

function projectViewportPartState(s: ViewportStoreState): ViewportPartState {
  return {
    disabled: s.disabled,
    dragging: s.drag !== null,
    zoom: s.transform.zoom,
  };
}

function buildViewportSlice(options: ViewportOptions) {
  const minZoom = resolvePositive(options.minZoom, DEFAULT_MIN_ZOOM);
  const maxZoom = Math.max(minZoom, resolvePositive(options.maxZoom, DEFAULT_MAX_ZOOM));
  return {
    width: Math.round(resolvePositive(options.width, DEFAULT_WIDTH)),
    height: Math.round(resolvePositive(options.height, DEFAULT_HEIGHT)),
    minZoom,
    maxZoom,
    showToolbar: options.showToolbar ?? true,
    showHud: options.showHud ?? true,
    showOriginCrosshair: options.showOriginCrosshair ?? true,
    ariaLabel: options.ariaLabel ?? 'Spatial viewport',
    disabled: options.disabled === true,
  };
}

function sanitizeTransform(
  candidate: ViewportTransform,
  limits: ViewportLimits,
): ViewportTransform {
  return {
    panX: Number.isFinite(candidate.panX) ? candidate.panX : 0,
    panY: Number.isFinite(candidate.panY) ? candidate.panY : 0,
    zoom: clampViewportZoom(candidate.zoom, limits),
  };
}

function transformsEqual(left: ViewportTransform, right: ViewportTransform): boolean {
  return (
    Object.is(left.panX, right.panX) &&
    Object.is(left.panY, right.panY) &&
    Object.is(left.zoom, right.zoom)
  );
}

function resolveContentBounds(options: ViewportOptions): ViewportBounds | null {
  const explicit = options.contentBounds;
  if (
    explicit !== undefined &&
    Number.isFinite(explicit.x) &&
    Number.isFinite(explicit.y) &&
    Number.isFinite(explicit.width) &&
    Number.isFinite(explicit.height) &&
    explicit.width > 0 &&
    explicit.height > 0
  ) {
    return explicit;
  }

  const items = options.items;
  if (items === undefined || items.length === 0) {
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const item of items) {
    const w = resolvePositive(item.width, DEFAULT_ITEM_WIDTH);
    const h = resolvePositive(item.height, DEFAULT_ITEM_HEIGHT);
    if (item.x < minX) minX = item.x;
    if (item.y < minY) minY = item.y;
    if (item.x + w > maxX) maxX = item.x + w;
    if (item.y + h > maxY) maxY = item.y + h;
  }

  if (!(Number.isFinite(minX) && Number.isFinite(minY))) {
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function formatViewportHud(transform: ViewportTransform): string {
  const panX = Math.round(transform.panX);
  const panY = Math.round(transform.panY);
  const zoomPct = Math.round(transform.zoom * 100);
  return `pan (${panX}, ${panY}) · ${zoomPct}%`;
}

function resolvePositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
