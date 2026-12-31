/**
 * Headless `hover-card` primitive and GPUI adapter renderer.
 *
 * Previews a subject on pointer hover or keyboard focus using `createPopup` and
 * `renderAnchoredPopup` (never `gpui-base` `HoverCard`), schedules open and
 * close delays exclusively through `KitHost.schedule`, and preserves a
 * keyboard-reachable route to full inspection inside the card footer.
 */

import { v_flex } from 'gpui-base';
import { type Context, div, type NativeElement, svg } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { getPartMeta } from '../../adapter/meta.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPopup,
  initialPopupState,
  type PopupBehaviorOptions,
  type PopupChangeReason,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type KitPressEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import { type ChangeSource, type ControllerHandle, createController } from '../../store.ts';
import { renderButton } from '../button/button.ts';

export type HoverCardTriggerRole = 'button' | 'link';
type BodyZoneInput =
  NativeElement | readonly (NativeElement | null | undefined)[] | null | undefined;
type DelayScheduler = (
  delayMs: number,
  work: () => void,
) => { readonly cancel: () => void } | undefined;
type PresenceKey = 'glyph' | 'eyebrow' | 'title' | 'subtitle' | 'body' | 'footer';
type HoverCardPresence = Readonly<Record<PresenceKey, boolean>>;
type HoverCardPartState = Pick<
  HoverCardStoreState,
  'open' | 'disabled' | 'anchor' | 'triggerFocused' | 'surfaceFocused'
>;

interface HoverCardStoreState extends PopupStateSlice {
  readonly triggerHovered: boolean;
  readonly surfaceHovered: boolean;
  readonly triggerFocused: boolean;
  readonly surfaceFocused: boolean;
  readonly openDelayMs: number;
  readonly closeDelayMs: number;
  readonly triggerRole: HoverCardTriggerRole;
  readonly ariaLabel: string | undefined;
  readonly triggerAriaLabel: string | undefined;
  readonly presence: HoverCardPresence;
}

interface HoverCardApi {
  readonly isOpen: () => boolean;
  readonly open: (reason?: PopupChangeReason, source?: ChangeSource) => boolean;
  readonly close: (reason?: PopupChangeReason, source?: ChangeSource) => boolean;
  readonly handleHover: (
    slot: 'trigger' | 'surface',
    hovered: boolean,
    scheduler?: DelayScheduler,
  ) => boolean;
  readonly handleTriggerPress: (event?: KitPressEvent) => boolean;
  readonly handleKeyDown: (slot: 'trigger' | 'surface', event: KitKeyEvent) => boolean;
  readonly handleOutsidePress: () => boolean;
  readonly syncFocus: (triggerFocused: boolean, surfaceFocused: boolean) => void;
  readonly bindReturnFocus: (handler: (targetAddress: string) => void) => void;
}

export type HoverCardController = ControllerHandle<HoverCardApi>;

interface HoverCardOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly openDelayMs?: number | undefined;
  readonly closeDelayMs?: number | undefined;
  readonly triggerRole?: HoverCardTriggerRole | undefined;
  readonly ariaLabel?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
  readonly presence?: HoverCardPresence | undefined;
  readonly onTriggerPress?: (() => void) | undefined;
  readonly controller?: HoverCardController | undefined;
}

export interface HoverCardRenderOptions extends Omit<HoverCardOptions, 'presence'> {
  readonly id: string;
  readonly triggerLabel?: string | undefined;
  readonly triggerZone?: NativeElement | null | undefined;
  readonly glyphText?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly eyebrow?: string | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly description?: string | undefined;
  readonly bodyZone?: BodyZoneInput;
  readonly inspectLabel?: string | undefined;
  readonly onInspect?: (() => unknown) | undefined;
  readonly closeOnInspect?: boolean | undefined;
  readonly actionZone?: NativeElement | null | undefined;
  readonly focused?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof hoverCardPrimitive.create> | undefined;
}

const DEFAULT_OPEN_DELAY_MS = 180;
const DEFAULT_CLOSE_DELAY_MS = 140;
const EMPTY_PRESENCE: HoverCardPresence = {
  glyph: false,
  eyebrow: false,
  title: false,
  subtitle: false,
  body: false,
  footer: false,
};

export const hoverCardPrimitive = definePrimitive({
  name: 'hover-card',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    disabled: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    onOpenChange: 'callback',
    openDelayMs: 'number',
    closeDelayMs: 'number',
    triggerRole: 'string',
    ariaLabel: 'string',
    triggerAriaLabel: 'string',
    presence: 'value',
    onTriggerPress: 'action',
    controller: 'value',
  },
  controlled: ['open'],
  state: (o: HoverCardOptions): HoverCardStoreState => ({
    ...initialPopupState(o, 'bottom_left'),
    returnFocusTarget: o.id ? formatPartAddress(o.id, 'trigger', '') : null,
    triggerHovered: false,
    surfaceHovered: false,
    triggerFocused: false,
    surfaceFocused: false,
    ...extractConfig(o),
  }),
  sync: (o: HoverCardOptions): Partial<HoverCardStoreState> => ({
    ...syncPopupState(o, 'bottom_left'),
    ...extractConfig(o),
  }),
  api: (context): HoverCardApi => {
    const triggerAddr = formatPartAddress(context.id, 'trigger', '');
    let returnFocus: ((addr: string) => void) | null = null;
    let pending: { readonly kind: 'open' | 'close'; readonly cancel: () => void } | null = null;
    const cancel = (kind?: 'open' | 'close'): void => {
      if (pending === null || (kind !== undefined && pending.kind !== kind)) return;
      const active = pending;
      pending = null;
      active.cancel();
    };
    const popup = createPopup(context, {
      onReturnFocus: (target) => {
        context.store.set({ triggerFocused: true, surfaceFocused: false });
        returnFocus?.(target);
      },
    });
    context.onDestroy(() => {
      cancel();
      returnFocus = null;
    });
    const engaged = (): boolean => {
      const s = context.store.get();
      return s.triggerHovered || s.surfaceHovered || s.triggerFocused || s.surfaceFocused;
    };
    const schedule = (
      kind: 'open' | 'close',
      ms: number,
      sched: DelayScheduler | undefined,
      commit: () => boolean,
    ): boolean => {
      cancel();
      if (ms <= 0 || sched === undefined) return commit();
      let aborted = false;
      let done = false;
      const task = sched(ms, () => {
        done = true;
        if (!aborted) {
          pending = null;
          commit();
        }
      });
      if (!done && task !== undefined) {
        pending = {
          kind,
          cancel: () => {
            aborted = true;
            task.cancel();
          },
        };
      }
      return false;
    };
    const open = (
      reason: PopupChangeReason = 'imperative',
      source: ChangeSource = 'programmatic',
    ) => {
      cancel();
      return popup.openPopup(reason, source, triggerAddr);
    };
    const close = (
      reason: PopupChangeReason = 'imperative',
      source: ChangeSource = 'programmatic',
    ) => {
      cancel();
      return popup.closePopup(reason, source);
    };
    const syncFocus = (triggerFocused: boolean, surfaceFocused: boolean): void => {
      const prev = context.store.get();
      if (prev.triggerFocused === triggerFocused && prev.surfaceFocused === surfaceFocused) return;
      context.store.set({ triggerFocused, surfaceFocused });
      if (prev.disabled) return;
      if (triggerFocused || surfaceFocused) {
        cancel('close');
        if (triggerFocused && !prev.triggerFocused && !popup.isOpen()) {
          popup.openPopup('trigger-key', 'keyboard', triggerAddr);
        }
      } else if (!(prev.triggerHovered || prev.surfaceHovered)) {
        cancel('open');
        if (popup.isOpen()) popup.closePopup('hover-close', 'keyboard');
      }
    };
    return {
      isOpen: popup.isOpen,
      open,
      close,
      handleHover: (slot, hovered, sched) => {
        const snap = context.store.get();
        context.store.set(
          slot === 'trigger' ? { triggerHovered: hovered } : { surfaceHovered: hovered },
        );
        if (snap.disabled) return false;
        if (hovered) {
          cancel('close');
          if (popup.isOpen() || pending?.kind === 'open') return false;
          return schedule('open', snap.openDelayMs, sched, () =>
            engaged() && !context.store.get().disabled && !popup.isOpen()
              ? popup.openPopup('hover-open', 'pointer', triggerAddr)
              : false,
          );
        }
        if (engaged()) return false;
        cancel('open');
        return popup.isOpen()
          ? schedule('close', snap.closeDelayMs, sched, () =>
              !engaged() && popup.isOpen() ? popup.closePopup('hover-close', 'pointer') : false,
            )
          : false;
      },
      handleTriggerPress: (event) => {
        if (context.store.get().disabled) return false;
        const source: ChangeSource = event?.source ?? 'pointer';
        const opened = popup.isOpen()
          ? false
          : open(source === 'keyboard' ? 'trigger-key' : 'trigger-press', source);
        context.options().onTriggerPress?.();
        return opened;
      },
      handleKeyDown: (slot, event) => {
        if (event.key === 'Escape') cancel();
        return slot === 'trigger'
          ? popup.handleTriggerKeyDown(event, triggerAddr)
          : popup.handleSurfaceKeyDown(event);
      },
      handleOutsidePress: () => {
        cancel();
        context.store.set({ triggerHovered: false, surfaceHovered: false, surfaceFocused: false });
        return popup.handleOutsidePress();
      },
      syncFocus,
      bindReturnFocus: (handler) => {
        returnFocus = handler;
      },
    };
  },
  slots: (slot) => {
    const mk = (present: (s: HoverCardStoreState) => boolean) =>
      slot<BaseSlotProps, HoverCardPartState>({ present, state: projectState });
    return {
      root: slot<BaseSlotProps, HoverCardPartState>({
        state: projectState,
        attrs: (s) => ({
          'data-state': isVisible(s) ? 'open' : 'closed',
          'data-anchor': s.anchor,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      trigger: slot<BaseSlotProps, HoverCardPartState>({
        role: 'button',
        focus: 'tab-stop',
        keys: ['Escape'],
        press: ({ api }, event) => {
          api.handleTriggerPress(event);
        },
        on: {
          keyDown: (event, { api }) => {
            api.handleKeyDown('trigger', event);
          },
          focus: ({ api, state }) => api.syncFocus(true, state.surfaceFocused),
          blur: ({ api, state }) => api.syncFocus(false, state.surfaceFocused),
        },
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-trigger`,
          'aria-expanded': isVisible(s) ? 'true' : 'false',
          'aria-haspopup': 'dialog',
          ...(isVisible(s) ? { 'aria-controls': `${id}-surface` } : {}),
          ...(s.triggerAriaLabel ? { 'aria-label': s.triggerAriaLabel } : {}),
          'data-state': isVisible(s) ? 'open' : 'closed',
          'data-anchor': s.anchor,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      surface: slot<BaseSlotProps, HoverCardPartState>({
        role: 'dialog',
        present: isVisible,
        keys: ['Escape'],
        on: {
          keyDown: (event, { api }) => {
            api.handleKeyDown('surface', event);
          },
          focus: ({ api, state }) => api.syncFocus(state.triggerFocused, true),
          blur: ({ api, state }) => api.syncFocus(state.triggerFocused, false),
        },
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'aria-modal': 'false',
          ...(s.ariaLabel
            ? { 'aria-label': s.ariaLabel }
            : s.presence.title
              ? { 'aria-labelledby': `${id}-title` }
              : { 'aria-label': 'Preview' }),
          'data-state': 'open',
          'data-anchor': s.anchor,
          'data-dismissible': s.dismissOnEscape ? 'true' : 'false',
        }),
      }),
      header: mk(
        (s) => s.presence.glyph || s.presence.eyebrow || s.presence.title || s.presence.subtitle,
      ),
      glyph: slot<BaseSlotProps, HoverCardPartState>({
        role: 'presentation',
        present: (s) => s.presence.glyph,
        state: projectState,
        attrs: () => ({ 'aria-hidden': 'true' }),
      }),
      eyebrow: mk((s) => s.presence.eyebrow),
      title: slot<BaseSlotProps, HoverCardPartState>({
        present: (s) => s.presence.title,
        state: projectState,
        attrs: (_s, { id }) => ({ id: `${id}-title` }),
      }),
      subtitle: mk((s) => s.presence.subtitle),
      body: mk((s) => s.presence.body),
      footer: mk((s) => s.presence.footer),
    };
  },
  agent: { actions: ['open', 'close'] },
});

/** Creates an external imperative controller for a `hover-card` instance. */
export function createHoverCardController(): HoverCardController {
  return createController<HoverCardApi>();
}

/** Renders a `hover-card` component into a GPUI `NativeElement` using the active skin. */
export function renderHoverCard(
  context: KitRenderContext | undefined,
  options: HoverCardRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const eyebrow = options.eyebrow?.trim() ?? '';
  const title = options.title?.trim() ?? '';
  const subtitle = options.subtitle?.trim() ?? '';
  const description = options.description?.trim() ?? '';
  const inspectLabel = options.inspectLabel?.trim() ?? '';
  const bodyItems = toNodeList(options.bodyZone);
  const hasActionZone = options.actionZone !== undefined && options.actionZone !== null;
  const hasInspect = !hasActionZone && (inspectLabel.length > 0 || options.onInspect !== undefined);
  const presence: HoverCardPresence = {
    glyph: Boolean(options.glyphZone || options.glyphIcon || options.glyphText),
    eyebrow: eyebrow.length > 0,
    title: title.length > 0,
    subtitle: subtitle.length > 0,
    body: description.length > 0 || bodyItems.length > 0,
    footer: hasActionZone || hasInspect,
  };
  const instance = mountPrimitive(
    hoverCardPrimitive,
    { ...options, presence },
    env,
    options.instance,
  );
  instance.api.bindReturnFocus((addr) => restoreTriggerFocus(env.host, addr));

  const focusedAddr = env.host?.focusedPartAddress() ?? null;
  const triggerFocused =
    options.focused === true || focusedAddr === formatPartAddress(instance.id, 'trigger', '');
  const surfaceFocused =
    focusedAddr !== null &&
    (focusedAddr === formatPartAddress(instance.id, 'surface', '') ||
      focusedAddr === formatPartAddress(`${instance.id}-inspect`, 'root', '') ||
      hasFocusedAddress(options.actionZone, focusedAddr) ||
      hasFocusedAddress(options.bodyZone, focusedAddr));
  instance.api.syncFocus(triggerFocused, surfaceFocused);

  const s = instance.getState();
  const visible = isVisible(s);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const put = (
    name: Parameters<typeof instance.part>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) =>
    renderPart({
      instance,
      context,
      tone: options.tone,
      density,
      part: instance.part(name),
      ...extra,
    });
  const wireHover = (el: NativeElement, slot: 'trigger' | 'surface') => {
    el.on_hover((hovered: boolean, cx: Context) => {
      const sched = env.host
        ? (ms: number, work: () => void) => env.host?.schedule(cx, ms, work)
        : undefined;
      if (instance.api.handleHover(slot, hovered, sched)) cx.notify();
    });
  };

  const triggerPart = instance.part('trigger');
  const triggerChild = options.triggerZone ?? options.triggerLabel;
  const triggerEl =
    renderPart({
      instance,
      context,
      tone: options.tone,
      density,
      part: s.triggerRole === 'link' ? { ...triggerPart, role: 'link' as const } : triggerPart,
      container: 'row',
      focused: triggerFocused,
      notifyOnActivation: true,
      children: triggerChild !== undefined && triggerChild !== null ? [triggerChild] : [],
    }) ?? div().id(`${options.id}-trigger`);
  wireHover(triggerEl, 'trigger');

  let surfaceEl: NativeElement | null = null;
  if (visible) {
    const glyphChild =
      options.glyphZone ??
      (options.glyphIcon !== undefined
        ? svg(options.glyphIcon).size(env.tokens.density[density].glyph)
        : options.glyphText);
    const headings = [
      put('eyebrow', { children: [eyebrow] }),
      put('title', { children: [title] }),
      put('subtitle', { children: [subtitle] }),
    ].filter((el): el is NativeElement => el !== null);
    const footerNode = hasActionZone
      ? options.actionZone
      : hasInspect
        ? renderButton(context, {
            id: `${options.id}-inspect`,
            label: inspectLabel || 'Inspect',
            variant: 'outline',
            tone: options.tone,
            size: 'sm',
            density,
            onPress: (details) => {
              const res = options.onInspect?.();
              if (options.closeOnInspect === true)
                instance.api.close('close-press', details.source);
              return res;
            },
          })
        : null;
    surfaceEl = put('surface', {
      container: 'column',
      notifyOnActivation: true,
      children: [
        put('header', {
          container: 'row',
          children: [
            put('glyph', {
              container: 'row',
              children: glyphChild !== undefined && glyphChild !== null ? [glyphChild] : [],
            }),
            headings.length > 0
              ? v_flex()
                  .flex_1()
                  .min_w(env.tokens.space.s0)
                  .gap(env.tokens.space.s2)
                  .children(headings)
              : null,
          ],
        }),
        put('body', {
          container: 'column',
          children: [
            description.length > 0 ? div().whitespace_normal().child(description) : null,
            ...bodyItems,
          ],
        }),
        put('footer', {
          container: 'row',
          children: footerNode !== null && footerNode !== undefined ? [footerNode] : [],
        }),
      ],
    });
    if (surfaceEl !== null) wireHover(surfaceEl, 'surface');
  }

  const anchored = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${options.id}-popup`,
    trigger: triggerEl,
    open: visible,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  return put('root', { container: 'row', children: [anchored] }) ?? div().id(options.id);
}

function extractConfig(o: HoverCardOptions) {
  return {
    openDelayMs: Math.max(0, o.openDelayMs ?? DEFAULT_OPEN_DELAY_MS),
    closeDelayMs: Math.max(0, o.closeDelayMs ?? DEFAULT_CLOSE_DELAY_MS),
    triggerRole: o.triggerRole ?? ('button' as const),
    ariaLabel: o.ariaLabel?.trim() || undefined,
    triggerAriaLabel: o.triggerAriaLabel?.trim() || undefined,
    presence: o.presence ?? EMPTY_PRESENCE,
  };
}

function isVisible(s: HoverCardStoreState): boolean {
  return s.open && !s.disabled;
}

function projectState(s: HoverCardStoreState): HoverCardPartState {
  return {
    open: isVisible(s),
    disabled: s.disabled,
    anchor: s.anchor,
    triggerFocused: s.triggerFocused,
    surfaceFocused: s.surfaceFocused,
  };
}

function toNodeList(input: BodyZoneInput): NativeElement[] {
  if (input === undefined || input === null) return [];
  return Array.isArray(input)
    ? input.filter((item): item is NativeElement => Boolean(item))
    : [input as NativeElement];
}

function hasFocusedAddress(element: unknown, targetAddr: string): boolean {
  if (element === undefined || element === null) return false;
  if (Array.isArray(element)) return element.some((i) => hasFocusedAddress(i, targetAddr));
  if (typeof element !== 'object') return false;
  const meta = getPartMeta(element);
  if (
    meta !== undefined &&
    formatPartAddress(meta.instanceId, meta.slot, meta.key) === targetAddr
  ) {
    return true;
  }
  const children = (element as { readonly childNodes?: readonly unknown[] }).childNodes;
  return Array.isArray(children) ? children.some((c) => hasFocusedAddress(c, targetAddr)) : false;
}
