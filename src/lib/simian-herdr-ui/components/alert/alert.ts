/**
 * Headless `alert` primitive and GPUI adapter renderer.
 *
 * Inline notice with `role="alert"` for warning, danger, or urgent states and
 * `role="status"` otherwise. Renders a plate surface with a 2px tone left edge
 * rule, a 16px leading tone mark, optional heading and wrapping message,
 * pending spinner, and separate focusable recovery actions via `renderButton`.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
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
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import { renderButton } from '../button/button.ts';

type AlertRole = 'alert' | 'status';

interface AlertOptions extends PrimitiveBaseOptions {
  readonly tone?: KitTone | undefined;
  readonly urgent?: boolean | undefined;
  readonly heading?: string | undefined;
  readonly message?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly pending?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly hasActions?: boolean | undefined;
}

interface AlertPartState {
  readonly tone: KitTone;
  readonly urgent: boolean;
  readonly role: AlertRole;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly hasHeading: boolean;
  readonly hasMessage: boolean;
  readonly hasActions: boolean;
}

interface AlertStoreState extends AlertPartState {
  readonly heading: string;
  readonly message: string;
  readonly ariaLabel: string | undefined;
}

interface AlertRenderOptions extends Omit<AlertOptions, 'id' | 'hasActions'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly toneMarkIcon?: string | undefined;
  readonly toneMarkText?: string | undefined;
  readonly toneMarkZone?: NativeElement | null | undefined;
  readonly retryLabel?: string | undefined;
  readonly dismissLabel?: string | undefined;
  readonly retryDisabled?: boolean | undefined;
  readonly dismissDisabled?: boolean | undefined;
  readonly onRetry?: ((details: PressActionDetails) => unknown) | undefined;
  readonly onDismiss?: ((details: PressActionDetails) => unknown) | undefined;
  readonly actionsZone?:
    | NativeElement
    | readonly (NativeElement | null | undefined)[]
    | null
    | undefined;
  readonly instance?: AlertPrimitiveInstance | undefined;
}

export const alertPrimitive = definePrimitive({
  name: 'alert',
  options: {
    tone: 'string',
    urgent: 'boolean',
    heading: 'string',
    message: 'string',
    ariaLabel: 'string',
    pending: 'boolean',
    disabled: 'boolean',
    hasActions: 'boolean',
  },
  state: buildAlertState,
  sync: buildAlertState,
  api: (context) => ({
    getRole: (): AlertRole => context.store.get().role,
    getTone: (): KitTone => context.store.get().tone,
    isUrgent: (): boolean => context.store.get().urgent,
    isPending: (): boolean => context.store.get().pending,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, AlertPartState>({
      role: 'status',
      state: projectAlertPartState,
      attrs: (s, ctx) => ({
        'aria-live': s.role === 'alert' ? 'assertive' : 'polite',
        ...(s.ariaLabel
          ? { 'aria-label': s.ariaLabel }
          : s.hasHeading
            ? { 'aria-labelledby': `${ctx.id}-heading` }
            : {}),
        ...(s.hasMessage ? { 'aria-describedby': `${ctx.id}-message` } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        'data-tone': s.tone,
        'data-urgent': s.urgent ? 'true' : 'false',
      }),
    }),
    toneMark: slot<BaseSlotProps, AlertPartState>({
      role: 'presentation',
      state: projectAlertPartState,
      attrs: (s) => ({ 'aria-hidden': 'true', 'data-tone': s.tone }),
    }),
    content: slot<BaseSlotProps, AlertPartState>({
      present: (s) => s.hasHeading || s.hasMessage,
      state: projectAlertPartState,
    }),
    heading: slot<BaseSlotProps, AlertPartState>({
      present: (s) => s.hasHeading,
      state: projectAlertPartState,
    }),
    message: slot<BaseSlotProps, AlertPartState>({
      present: (s) => s.hasMessage,
      state: projectAlertPartState,
    }),
    actions: slot<BaseSlotProps, AlertPartState>({
      present: (s) => s.hasActions,
      state: projectAlertPartState,
    }),
    spinner: slot<BaseSlotProps, AlertPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectAlertPartState,
    }),
  }),
});

type AlertPrimitiveInstance = ReturnType<typeof alertPrimitive.create>;

/** Renders an `alert` component into a GPUI `NativeElement` using the active skin. */
export function renderAlert(
  context: KitRenderContext | undefined,
  options: AlertRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const tone: KitTone = options.tone ?? 'info';
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const actionNodes = buildActionNodes(context, options, tone, density);
  const instance = mountPrimitive(
    alertPrimitive,
    { ...options, tone, hasActions: actionNodes.length > 0 },
    env,
    options.instance,
  );
  const s = instance.getState();
  const shared = { instance, context, tone: s.tone, density, reducedMotion: options.reducedMotion };
  const customMark =
    options.toneMarkZone ??
    (options.toneMarkIcon !== undefined
      ? svg(options.toneMarkIcon).size(env.tokens.control.iconMd)
      : options.toneMarkText || undefined);

  const headingEl = renderPart({
    ...shared,
    part: instance.part('heading'),
    children: s.hasHeading ? [s.heading] : [],
  });
  const messageEl = renderPart({
    ...shared,
    part: instance.part('message'),
    children: s.hasMessage ? [s.message] : [],
  });
  messageEl?.whitespace_normal();

  const rootEl = renderPart({
    ...shared,
    part: { ...instance.part('root'), role: s.role },
    container: 'row',
    tooltip: options.tooltip,
    children: [
      renderPart({
        ...shared,
        part: instance.part('toneMark'),
        container: 'row',
        ...(customMark !== undefined ? { children: [customMark] } : { glyphOrientation: 'right' }),
      }),
      renderPart({
        ...shared,
        part: instance.part('content'),
        container: 'column',
        children: [headingEl, messageEl],
      }),
      renderPart({
        ...shared,
        part: instance.part('spinner'),
        container: 'row',
        pendingIndicator: true,
      }),
      renderPart({
        ...shared,
        part: instance.part('actions'),
        container: 'row',
        children: actionNodes,
      }),
    ],
  });
  return rootEl ?? div().id(options.id);
}

function buildAlertState(options: AlertOptions): AlertStoreState {
  const tone: KitTone = options.tone ?? 'info';
  const urgent = tone === 'warning' || tone === 'danger' || options.urgent === true;
  const heading = options.heading?.trim() ?? '';
  const message = options.message?.trim() ?? '';
  return {
    tone,
    urgent,
    role: urgent ? 'alert' : 'status',
    pending: options.pending === true,
    disabled: options.disabled === true,
    hasHeading: heading.length > 0,
    hasMessage: message.length > 0,
    hasActions: options.hasActions === true,
    heading,
    message,
    ariaLabel: options.ariaLabel,
  };
}

function projectAlertPartState(s: AlertStoreState): AlertPartState {
  const { heading: _h, message: _m, ariaLabel: _a, ...partState } = s;
  return partState;
}

function buildActionNodes(
  context: KitRenderContext | undefined,
  options: AlertRenderOptions,
  tone: KitTone,
  density: KitDensity,
): NativeElement[] {
  const zone = options.actionsZone;
  const nodes: NativeElement[] = Array.isArray(zone)
    ? zone.filter((item): item is NativeElement => item !== null && item !== undefined)
    : zone !== undefined && zone !== null
      ? [zone as NativeElement]
      : [];
  if (options.onRetry !== undefined) {
    nodes.push(
      renderButton(context, {
        id: `${options.id}-retry`,
        label: options.retryLabel ?? 'Retry',
        variant: 'outline',
        tone,
        density,
        disabled: options.disabled === true || options.retryDisabled === true,
        onPress: options.onRetry,
      }),
    );
  }
  if (options.onDismiss !== undefined) {
    nodes.push(
      renderButton(context, {
        id: `${options.id}-dismiss`,
        label: options.dismissLabel ?? 'Dismiss',
        variant: 'ghost',
        density,
        disabled: options.disabled === true || options.dismissDisabled === true,
        onPress: options.onDismiss,
      }),
    );
  }
  return nodes;
}
