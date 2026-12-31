/**
 * Headless `empty-state` primitive and GPUI adapter renderer.
 *
 * Displays minimal centered feedback (`role="status"`) that leaves the
 * surrounding scene visible while distinguishing empty, filtered, and
 * unavailable conditions. Centers a short heading and optional soft reason
 * above an optional recovery action rendered via `actionZone` or
 * `renderButton`, delegating all visual styling to the active `KitSkin`.
 */

import { div, type NativeElement } from 'gpui-kit';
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
import { type ButtonVariant, renderButton } from '../button/button.ts';

type EmptyStateKind = 'empty' | 'filtered' | 'unavailable';
type EmptyStateHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

interface EmptyStateOptions extends PrimitiveBaseOptions {
  readonly heading: string;
  readonly reason?: string | undefined;
  readonly kind?: EmptyStateKind | undefined;
  readonly headingLevel?: EmptyStateHeadingLevel | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasAction?: boolean | undefined;
}

interface EmptyStatePartState {
  readonly kind: EmptyStateKind;
  readonly hasReason: boolean;
  readonly hasAction: boolean;
}

interface EmptyStateStoreState {
  readonly heading: string;
  readonly reason: string;
  readonly kind: EmptyStateKind;
  readonly headingLevel: EmptyStateHeadingLevel;
  readonly ariaLabel: string | undefined;
  readonly hasAction: boolean;
}

interface EmptyStateRenderOptions extends Omit<EmptyStateOptions, 'id' | 'hasAction'> {
  readonly id: string;
  readonly actionZone?: NativeElement | null | undefined;
  readonly actionLabel?: string | undefined;
  readonly onAction?: ((details: PressActionDetails) => unknown) | undefined;
  readonly actionVariant?: ButtonVariant | undefined;
  readonly actionTone?: KitTone | undefined;
  readonly actionDisabled?: boolean | undefined;
  readonly actionAriaLabel?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly instance?: EmptyStatePrimitiveInstance | undefined;
}

export const emptyStatePrimitive = definePrimitive({
  name: 'empty-state',
  options: {
    heading: 'string',
    reason: 'string',
    kind: 'string',
    headingLevel: 'number',
    ariaLabel: 'string',
    hasAction: 'boolean',
  },
  state: buildEmptyState,
  sync: buildEmptyState,
  api: (context) => ({
    getKind: (): EmptyStateKind => context.store.get().kind,
    getHeading: (): string => context.store.get().heading,
    getReason: (): string => context.store.get().reason,
    hasAction: (): boolean => context.store.get().hasAction,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, EmptyStatePartState>({
      role: 'status',
      state: projectEmptyStatePartState,
      attrs: (s) => ({
        'data-kind': s.kind,
        ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.reason.length > 0 ? { 'data-has-reason': '' } : {}),
        ...(s.hasAction ? { 'data-has-action': '' } : {}),
      }),
    }),
    heading: slot<BaseSlotProps, EmptyStatePartState>({
      role: 'heading',
      state: projectEmptyStatePartState,
      attrs: (s) => ({ 'aria-level': String(s.headingLevel), 'data-kind': s.kind }),
    }),
    reason: slot<BaseSlotProps, EmptyStatePartState>({
      present: (s) => s.reason.length > 0,
      state: projectEmptyStatePartState,
      attrs: (s) => ({ 'data-kind': s.kind }),
    }),
    action: slot<BaseSlotProps, EmptyStatePartState>({
      present: (s) => s.hasAction,
      state: projectEmptyStatePartState,
      attrs: (s) => ({ 'data-kind': s.kind }),
    }),
  }),
});

type EmptyStatePrimitiveInstance = ReturnType<typeof emptyStatePrimitive.create>;

/** Renders an `empty-state` component into a GPUI `NativeElement` using the active skin. */
export function renderEmptyState(
  context: KitRenderContext | undefined,
  options: EmptyStateRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const trimmedActionLabel = options.actionLabel?.trim() ?? '';
  const hasActionZone = options.actionZone !== undefined && options.actionZone !== null;
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const instance = mountPrimitive(
    emptyStatePrimitive,
    { ...options, hasAction: hasActionZone || trimmedActionLabel.length > 0 },
    env,
    options.instance,
  );
  const snapshot = instance.getState();
  const shared = { instance, context, variant: snapshot.kind, tone: options.tone, density };

  const headingEl = renderPart({
    ...shared,
    part: instance.part('heading'),
    container: 'row',
    children: snapshot.heading ? [snapshot.heading] : [],
  });
  const reasonEl = renderPart({
    ...shared,
    part: instance.part('reason'),
    container: 'row',
    children: snapshot.reason ? [snapshot.reason] : [],
  });
  const actionContent = resolveActionContent(context, options, trimmedActionLabel, density);
  const actionEl = renderPart({
    ...shared,
    part: instance.part('action'),
    container: 'row',
    children: actionContent !== null ? [actionContent] : [],
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [headingEl, reasonEl, actionEl],
    }) ?? div().id(options.id)
  );
}

function buildEmptyState(options: EmptyStateOptions): EmptyStateStoreState {
  return {
    heading: options.heading.trim(),
    reason: options.reason?.trim() ?? '',
    kind: options.kind ?? 'empty',
    headingLevel: options.headingLevel ?? 3,
    ariaLabel: options.ariaLabel?.trim() || undefined,
    hasAction: options.hasAction === true,
  };
}

function projectEmptyStatePartState(s: EmptyStateStoreState): EmptyStatePartState {
  return { kind: s.kind, hasReason: s.reason.length > 0, hasAction: s.hasAction };
}

function resolveActionContent(
  context: KitRenderContext | undefined,
  options: EmptyStateRenderOptions,
  trimmedActionLabel: string,
  density: KitDensity,
): NativeElement | null {
  if (options.actionZone !== undefined && options.actionZone !== null) {
    return options.actionZone;
  }
  if (trimmedActionLabel.length === 0) return null;
  return renderButton(context, {
    id: `${options.id}-action-button`,
    label: trimmedActionLabel,
    ariaLabel: options.actionAriaLabel,
    variant: options.actionVariant ?? 'default',
    tone: options.actionTone,
    density,
    disabled: options.actionDisabled,
    onPress: options.onAction,
  });
}
