/**
 * Headless `badge` primitive and GPUI adapter renderer: flat caption plate,
 * optional 12px tone-tinted symbol, reserved live-update count width, optional
 * pending spinner, and `role="status"` when `live` is enabled.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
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
import type { KitDensity, KitTone } from '../../skins/contract.ts';

type BadgeCount = number | string | null;

interface BadgeOptions extends PrimitiveBaseOptions {
  readonly count?: BadgeCount | undefined;
  readonly unavailable?: boolean | undefined;
  readonly unknownLabel?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly live?: boolean | undefined;
  readonly hasSymbol?: boolean | undefined;
  readonly reserveCountWidth?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

type BadgePartState = Pick<BadgeStoreState, 'unknown' | 'live' | 'pending' | 'disabled'>;

interface BadgeStoreState {
  readonly count: BadgeCount | undefined;
  readonly displayCount: string;
  readonly ariaLabel: string | undefined;
  readonly unknown: boolean;
  readonly live: boolean;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly hasSymbol: boolean;
  readonly hasCount: boolean;
  readonly reserveCountWidth: boolean;
}

interface BadgeRenderOptions extends Omit<BadgeOptions, 'id' | 'hasSymbol'> {
  readonly id: string;
  readonly symbolText?: string | undefined;
  readonly symbolIcon?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: BadgePrimitiveInstance | undefined;
}

export const badgePrimitive = definePrimitive({
  name: 'badge',
  options: {
    count: 'value',
    unavailable: 'boolean',
    unknownLabel: 'string',
    ariaLabel: 'string',
    live: 'boolean',
    hasSymbol: 'boolean',
    reserveCountWidth: 'boolean',
    pending: 'boolean',
    disabled: 'boolean',
  },
  state: buildBadgeState,
  sync: buildBadgeState,
  api: (context) => ({
    getCount: () => context.store.get().count,
    getDisplayCount: () => context.store.get().displayCount,
    isUnknown: () => context.store.get().unknown,
    isLive: () => context.store.get().live,
    isPending: () => context.store.get().pending,
    isDisabled: () => context.store.get().disabled,
    setCount: (next: BadgeCount) =>
      context.store.set(
        buildBadgeState({ ...context.options(), count: next, unavailable: next === null }),
      ),
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, BadgePartState>({
      state: projectBadgePartState,
      attrs: (s) => ({
        ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.live ? { 'aria-live': 'polite', 'data-live': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.unknown ? { 'data-unknown': '' } : {}),
      }),
    }),
    symbol: slot<BaseSlotProps, BadgePartState>({
      role: 'presentation',
      present: (s) => s.hasSymbol,
      state: projectBadgePartState,
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
    count: slot<BaseSlotProps, BadgePartState>({
      present: (s) => s.hasCount,
      state: projectBadgePartState,
      attrs: (s) => ({
        ...(s.unknown ? { 'data-unknown': '' } : {}),
        ...(s.reserveCountWidth ? { 'data-reserve-width': '' } : {}),
      }),
    }),
    spinner: slot<BaseSlotProps, BadgePartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectBadgePartState,
      attrs: () => ({ 'aria-hidden': 'true' }),
    }),
  }),
});

type BadgePrimitiveInstance = ReturnType<typeof badgePrimitive.create>;

/** Renders a `badge` component into a GPUI `NativeElement` using the active skin. */
export function renderBadge(
  context: KitRenderContext | undefined,
  options: BadgeRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    badgePrimitive,
    { ...options, hasSymbol: Boolean(options.symbolIcon || options.symbolText) },
    env,
    options.instance,
  );
  const s = instance.getState();
  const shared = {
    instance,
    context,
    container: 'row' as const,
    density: options.density,
    reducedMotion: options.reducedMotion,
  };
  const symbolChild = options.symbolIcon
    ? svg(options.symbolIcon).size(env.tokens.control.iconXs)
    : options.symbolText;
  const rootPart = instance.part('root');
  return (
    renderPart({
      ...shared,
      part: s.live ? { ...rootPart, role: 'status' as const } : rootPart,
      tooltip: options.tooltip,
      children: [
        renderPart({
          ...shared,
          part: instance.part('symbol'),
          variant: s.unknown ? 'unknown' : 'default',
          tone: options.tone,
          children: symbolChild !== undefined ? [symbolChild] : [],
        }),
        renderPart({
          ...shared,
          part: instance.part('count'),
          variant: `${s.unknown ? 'unknown-' : ''}${s.reserveCountWidth ? 'reserved' : 'unreserved'}`,
          children: s.hasCount ? [s.displayCount] : [],
        }),
        renderPart({ ...shared, part: instance.part('spinner'), pendingIndicator: true }),
      ],
    }) ?? div().id(options.id)
  );
}

function buildBadgeState(options: BadgeOptions): BadgeStoreState {
  const raw = options.count;
  const unknown =
    options.unavailable === true ||
    raw === null ||
    (typeof raw === 'number' && !Number.isFinite(raw));
  const displayCount = unknown
    ? (options.unknownLabel ?? 'Unknown')
    : typeof raw === 'number'
      ? String(raw)
      : (raw ?? '');
  return {
    count: raw,
    displayCount,
    ariaLabel: options.ariaLabel,
    unknown,
    live: options.live === true,
    pending: options.pending === true,
    disabled: options.disabled === true,
    hasSymbol: options.hasSymbol === true,
    hasCount: displayCount.length > 0,
    reserveCountWidth: options.reserveCountWidth !== false,
  };
}
function projectBadgePartState(s: BadgeStoreState): BadgePartState {
  return { unknown: s.unknown, live: s.live, pending: s.pending, disabled: s.disabled };
}
