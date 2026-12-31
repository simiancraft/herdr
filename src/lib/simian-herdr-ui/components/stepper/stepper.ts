/**
 * Headless `stepper` primitive and GPUI adapter renderer.
 *
 * Displays progress through discrete stages (`complete`, `current`, `upcoming`,
 * and `locked`) in horizontal or vertical orientation with 1px rule connectors.
 * Supports passive display and interactive roving-focus stage navigation via
 * `createRovingFocus`, cancelable `onValueChange`, and a pending stage cue.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type StepperOrientation = 'horizontal' | 'vertical';
export type StepperStepStatus = 'complete' | 'current' | 'upcoming' | 'locked';
export type StepperChangeReason = 'step-press' | 'step-key' | 'imperative';

interface StepperStepSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly index: number;
  readonly total: number;
  readonly status: StepperStepStatus;
  readonly label: string;
  readonly hasDescription: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
}

interface StepperConnectorSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly complete: boolean;
}

interface StepperRootPartState {
  readonly orientation: StepperOrientation;
  readonly interactive: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
}

interface StepperStepPartState {
  readonly status: StepperStepStatus;
  readonly checked: boolean;
  readonly selected: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
}

interface StepperConnectorPartState {
  readonly orientation: StepperOrientation;
  readonly checked: boolean;
  readonly disabled: boolean;
}

interface StepperStoreState {
  readonly value: string | null;
  readonly orientation: StepperOrientation;
  readonly interactive: boolean;
  readonly loop: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly ariaLabel: string;
  readonly focusedKey: string | null;
}

interface StepperApi {
  readonly roving: RovingFocusBehavior<StepperStoreState, StepperStepSlotProps>;
  readonly getValue: () => string | null;
  readonly selectStep: (
    stepId: string,
    details?: ChangeDispatchOptions<StepperChangeReason>,
  ) => boolean;
  readonly next: (source?: ChangeSource) => boolean;
  readonly previous: (source?: ChangeSource) => boolean;
  readonly focus: (stepId?: string) => string | null;
}

export type StepperController = ControllerHandle<StepperApi>;

interface StepperStepInput {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly status?: StepperStepStatus | undefined;
  readonly locked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

interface StepperOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly orientation?: StepperOrientation | undefined;
  readonly interactive?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onValueChange?:
    | ((stepId: string, details: ChangeDetails<StepperChangeReason>) => void)
    | undefined;
  readonly controller?: StepperController | undefined;
}

interface StepperRenderOptions extends Omit<StepperOptions, 'id'> {
  readonly id: string;
  readonly steps: readonly StepperStepInput[];
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: StepperPrimitiveInstance | undefined;
}

const STEP_SLOT_PROPS_SCHEMA = {
  id: 'string',
  index: 'number',
  total: 'number',
  status: 'string',
  label: 'string',
  hasDescription: 'boolean',
  disabled: 'boolean',
  pending: 'boolean',
} as const;

/**
 * Resolves the effective stage status (`complete`, `current`, `upcoming`, or
 * `locked`) for step `step` at `index` relative to the active `currentIndex`.
 */
export function resolveStepStatus(
  step: Pick<StepperStepInput, 'id' | 'status' | 'locked'>,
  index: number,
  currentId: string | null,
  currentIndex: number,
): StepperStepStatus {
  if (step.status !== undefined) return step.status;
  if (step.locked === true) return 'locked';
  if (currentId !== null && step.id === currentId) return 'current';
  if (currentIndex !== -1 && index < currentIndex) return 'complete';
  return 'upcoming';
}

export const stepperPrimitive = definePrimitive({
  name: 'stepper',
  options: {
    value: 'string',
    defaultValue: 'string',
    orientation: 'string',
    interactive: 'boolean',
    loop: 'boolean',
    disabled: 'boolean',
    pending: 'boolean',
    ariaLabel: 'string',
    onValueChange: 'callback',
    controller: 'value',
  },
  state: (options: StepperOptions): StepperStoreState => ({
    ...syncStepperFlags(options),
    value: options.value ?? options.defaultValue ?? null,
    focusedKey: null,
  }),
  controlled: ['value'],
  sync: (options: StepperOptions, prev: StepperStoreState): Partial<StepperStoreState> => ({
    ...syncStepperFlags(options),
    value: options.value !== undefined ? options.value : prev.value,
  }),
  api: (context): StepperApi => {
    const change = createChange(context);
    const roving = createRovingFocus<StepperOptions, StepperStoreState, StepperStepSlotProps>(
      context,
      {
        slot: 'trigger',
        stateKey: 'focusedKey',
        tabStopMode: 'roving',
        orientation: () => context.store.get().orientation,
        loop: () => context.store.get().loop,
        disabled: ({ props }) => isStepUnavailable(context.store.get(), props),
        preferred: ({ key }) => change.latest('value') === key,
      },
    );

    const selectStep = (
      stepId: string,
      details?: ChangeDispatchOptions<StepperChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const stepProps =
        context.partProps<StepperStepSlotProps>('trigger', stepId) ??
        context.partProps<StepperStepSlotProps>('step', stepId);
      if (stepProps !== undefined && isStepUnavailable(s, stepProps)) {
        return false;
      }
      return change('value', stepId, details);
    };

    const stepRelative = (delta: 1 | -1, source: ChangeSource = 'programmatic'): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const slotName = s.interactive ? 'trigger' : 'step';
      const records = context.partsOf(slotName);
      const selectable = records.filter(
        (rec) => !isStepUnavailable(s, rec.props as StepperStepSlotProps),
      );
      if (selectable.length === 0) return false;
      const curId = change.latest('value');
      const curIdx = selectable.findIndex((rec) => rec.key === curId);
      const nextIdx = curIdx === -1 ? (delta === 1 ? 0 : selectable.length - 1) : curIdx + delta;
      const target = selectable[nextIdx];
      if (target === undefined) return false;
      return selectStep(target.key, { reason: 'step-key', source });
    };

    return {
      roving,
      getValue: () => change.latest('value'),
      selectStep,
      next: (source = 'programmatic') => stepRelative(1, source),
      previous: (source = 'programmatic') => stepRelative(-1, source),
      focus: (stepId?: string) => roving.focus(stepId),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, StepperRootPartState>({
      role: 'list',
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.interactive ? { 'data-interactive': '' } : {}),
        'data-orientation': s.orientation,
        ...(s.value !== null ? { 'data-value': s.value } : {}),
      }),
    }),
    step: slot<StepperStepSlotProps, StepperStepPartState>({
      role: 'listitem',
      props: STEP_SLOT_PROPS_SCHEMA,
      state: projectStepState,
      attrs: (s, { props }) => ({
        'aria-posinset': String(props.index + 1),
        'aria-setsize': String(props.total),
        ...(!s.interactive && props.status === 'current' ? { 'aria-current': 'step' } : {}),
        'data-status': props.status,
        ...(isStepUnavailable(s, props) ? { 'data-disabled': '' } : {}),
      }),
    }),
    trigger: slot<StepperStepSlotProps, StepperStepPartState>({
      role: 'button',
      focus: 'roving',
      props: STEP_SLOT_PROPS_SCHEMA,
      present: (s) => s.interactive,
      keys: (s) =>
        s.orientation === 'vertical'
          ? ['ArrowUp', 'ArrowDown', 'Home', 'End']
          : ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
      state: projectStepState,
      attrs: (s, { key, props, api }) => {
        const unavailable = isStepUnavailable(s, props);
        return {
          tabindex: String(api.roving.tabIndexFor(s, key, unavailable)),
          'aria-label': `${props.index + 1}. ${props.label} (${props.status})`,
          ...(props.status === 'current' ? { 'aria-current': 'step', 'data-selected': '' } : {}),
          ...(props.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(unavailable ? { 'data-disabled': '' } : {}),
          'data-status': props.status,
        };
      },
      press: ({ key, api }, event) => {
        api.selectStep(key, { reason: 'step-press', source: event?.source ?? 'pointer' });
      },
      on: {
        keyDown: (event, { key, api }) => api.roving.handleKeyDown(key, event),
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
      },
    }),
    mark: slot<StepperStepSlotProps, StepperStepPartState>({
      role: 'presentation',
      props: STEP_SLOT_PROPS_SCHEMA,
      state: projectStepState,
      attrs: (_s, { props }) => ({ 'data-status': props.status }),
    }),
    label: slot<StepperStepSlotProps, StepperStepPartState>({
      props: STEP_SLOT_PROPS_SCHEMA,
      state: projectStepState,
      attrs: (_s, { props }) => ({ 'data-status': props.status }),
    }),
    description: slot<StepperStepSlotProps, StepperStepPartState>({
      props: STEP_SLOT_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasDescription,
      state: projectStepState,
    }),
    connector: slot<StepperConnectorSlotProps, StepperConnectorPartState>({
      role: 'presentation',
      props: { id: 'string', complete: 'boolean' },
      state: (s, { props }) => ({
        orientation: s.orientation,
        checked: props.complete,
        disabled: s.disabled,
      }),
      attrs: (_s, { props }) => ({ 'data-state': props.complete ? 'complete' : 'upcoming' }),
    }),
    spinner: slot<StepperStepSlotProps, StepperStepPartState>({
      role: 'presentation',
      props: STEP_SLOT_PROPS_SCHEMA,
      present: (_s, { props }) => props.pending,
      state: projectStepState,
    }),
  }),
  agent: { actions: ['selectStep', 'next', 'previous', 'focus'] },
});

type StepperPrimitiveInstance = ReturnType<typeof stepperPrimitive.create>;

/** Creates an external imperative controller for a `stepper` instance. */
export function createStepperController(): StepperController {
  return createController<StepperApi>();
}

/** Renders a `stepper` component into a GPUI `NativeElement` using the active skin. */
export function renderStepper(
  context: KitRenderContext | undefined,
  options: StepperRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { steps, tone, density, size, instance: explicitInstance, ...primOpts } = options;
  const fallbackValue =
    primOpts.value === undefined && primOpts.defaultValue === undefined
      ? (steps.find((st) => st.status === 'current')?.id ?? steps[0]?.id)
      : primOpts.defaultValue;

  const instance = mountPrimitive(
    stepperPrimitive,
    {
      ...primOpts,
      ...(primOpts.value === undefined && fallbackValue !== undefined
        ? { defaultValue: fallbackValue }
        : {}),
    },
    env,
    explicitInstance,
  );

  const s = instance.getState();
  const currentIndex = s.value !== null ? steps.findIndex((st) => st.id === s.value) : -1;
  const slotPropsList: StepperStepSlotProps[] = steps.map((step, index) => {
    const status = resolveStepStatus(step, index, s.value, currentIndex);
    const pending = step.pending === true || (s.pending && status === 'current');
    return {
      id: step.id,
      index,
      total: steps.length,
      status,
      label: step.label,
      hasDescription: step.description !== undefined && step.description.length > 0,
      disabled: step.disabled === true || step.locked === true || status === 'locked',
      pending,
    };
  });

  for (const sp of slotPropsList) {
    instance.part('step', sp);
    if (s.interactive) {
      instance.part('trigger', sp);
    }
  }

  const container = s.orientation === 'vertical' ? 'column' : 'row';
  const shared = {
    instance,
    context,
    variant: s.orientation,
    tone,
    density,
    size,
  };

  const rootChildren: Array<NativeElement | null> = [];
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const sp = slotPropsList[i];
    if (step === undefined || sp === undefined) continue;

    const markText = sp.status === 'complete' ? '✓' : String(i + 1);
    const markEl = renderPart({
      ...shared,
      part: instance.part('mark', sp),
      container: 'row',
      children: [markText],
    });
    const labelEl = renderPart({
      ...shared,
      part: instance.part('label', sp),
      children: [step.label],
    });
    const descEl = renderPart({
      ...shared,
      part: instance.part('description', sp),
      children: step.description !== undefined ? [step.description] : [],
    });
    const spinnerEl = renderPart({
      ...shared,
      part: instance.part('spinner', sp),
      pendingIndicator: true,
    });

    const textBlock =
      descEl !== null
        ? v_flex().gap(env.tokens.space.s2).children([labelEl, descEl].filter(isPresentNode))
        : labelEl;

    const innerContent = s.interactive
      ? [
          renderPart({
            ...shared,
            part: instance.part('trigger', sp),
            container: 'row',
            focused: step.focused,
            tooltip: step.tooltip,
            children: [markEl, textBlock, spinnerEl],
          }),
        ]
      : [markEl, textBlock, spinnerEl];

    rootChildren.push(
      renderPart({
        ...shared,
        part: instance.part('step', sp),
        container: 'row',
        tooltip: s.interactive ? undefined : step.tooltip,
        children: innerContent,
      }),
    );

    if (i < steps.length - 1) {
      rootChildren.push(
        renderPart({
          ...shared,
          part: instance.part('connector', { id: `conn-${i}`, complete: sp.status === 'complete' }),
        }),
      );
    }
  }

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container,
    children: rootChildren,
  });
  return rootEl ?? div().id(options.id);
}

function syncStepperFlags(options: StepperOptions) {
  return {
    orientation: options.orientation ?? ('horizontal' as const),
    interactive: options.interactive === true,
    loop: options.loop ?? true,
    disabled: options.disabled === true,
    pending: options.pending === true,
    ariaLabel: options.ariaLabel ?? 'Progress stages',
  };
}

function isStepUnavailable(s: StepperStoreState, props: StepperStepSlotProps): boolean {
  return s.disabled || props.disabled || props.status === 'locked';
}

function projectRootState(s: StepperStoreState): StepperRootPartState {
  return {
    orientation: s.orientation,
    interactive: s.interactive,
    disabled: s.disabled,
    pending: s.pending,
  };
}

function projectStepState(
  s: StepperStoreState,
  ctx: { readonly key: string; readonly props: StepperStepSlotProps },
): StepperStepPartState {
  return {
    status: ctx.props.status,
    checked: ctx.props.status === 'complete',
    selected: ctx.props.status === 'current',
    focused: s.focusedKey === ctx.key,
    disabled: isStepUnavailable(s, ctx.props),
    pending: ctx.props.pending,
  };
}

function isPresentNode(node: NativeElement | null): node is NativeElement {
  return node !== null;
}
