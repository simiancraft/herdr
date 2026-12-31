/**
 * Headless `tabs` primitive and GPUI adapter renderer.
 *
 * Composes `createChange` (`store.ts`) for controlled and uncontrolled active
 * tab selection with `createRovingFocus` (`behaviors/roving-focus.ts`) for
 * single-stop roving navigation across ArrowLeft, ArrowRight, ArrowUp,
 * ArrowDown, Home, and End in automatic or manual activation mode. Renders all
 * parts via `renderPart` so every tab receives native focus tracking and skin
 * styling.
 */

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
import type { KitDensity } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type TabsOrientation = 'horizontal' | 'vertical';
type TabsActivationMode = 'automatic' | 'manual';

export type TabsChangeReason = 'tab-press' | 'tab-navigation' | 'imperative';

interface TabsTriggerSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}

interface TabsPanelSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly keepMounted?: boolean | undefined;
}

interface TabsRootState {
  readonly value: string;
  readonly orientation: TabsOrientation;
  readonly activationMode: TabsActivationMode;
  readonly disabled: boolean;
}

interface TabsItemPartState {
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly focused: boolean;
}

interface TabsStoreState extends TabsRootState {
  readonly loop: boolean;
  readonly keepMounted: boolean;
  readonly label: string | undefined;
  readonly focusedKey: string | null;
}

interface TabsApi {
  readonly value: () => string;
  readonly isSelected: (tabValue: string) => boolean;
  readonly isTabDisabled: (tabValue: string, ownDisabled?: boolean) => boolean;
  readonly select: (tabValue: string, details?: ChangeDispatchOptions<TabsChangeReason>) => boolean;
  readonly focus: (tabValue?: string) => string | null;
  readonly roving: RovingFocusBehavior<TabsStoreState, TabsTriggerSlotProps>;
}

type TabsController = ControllerHandle<TabsApi>;

interface TabsOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<TabsChangeReason>) => void)
    | undefined;
  readonly orientation?: TabsOrientation | undefined;
  readonly activationMode?: TabsActivationMode | undefined;
  readonly loop?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly label?: string | undefined;
  readonly controller?: TabsController | undefined;
}

export interface TabsItemInput {
  readonly value: string;
  readonly label?: string | undefined;
  readonly labelZone?: NativeElement | undefined;
  readonly ariaLabel?: string | undefined;
  readonly content?: string | undefined;
  readonly contentZone?: NativeElement | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

interface TabsRenderOptions extends TabsOptions {
  readonly id: string;
  readonly items: readonly TabsItemInput[];
  readonly density?: KitDensity | undefined;
  readonly instance?: TabsPrimitiveInstance | undefined;
}

const TRIGGER_PROPS_SCHEMA = {
  value: 'string',
  disabled: 'boolean',
  pending: 'boolean',
  keepMounted: 'boolean',
  ariaLabel: 'string',
} as const;

export const tabsPrimitive = definePrimitive({
  name: 'tabs',
  options: {
    value: 'string',
    defaultValue: 'string',
    onValueChange: 'callback',
    orientation: 'string',
    activationMode: 'string',
    loop: 'boolean',
    keepMounted: 'boolean',
    disabled: 'boolean',
    label: 'string',
    controller: 'value',
  },
  state: (options: TabsOptions): TabsStoreState => ({
    value: options.value ?? options.defaultValue ?? '',
    orientation: options.orientation ?? 'horizontal',
    activationMode: options.activationMode ?? 'automatic',
    loop: options.loop ?? true,
    keepMounted: options.keepMounted === true,
    disabled: options.disabled === true,
    label: options.label,
    focusedKey: null,
  }),
  controlled: ['value'],
  sync: (options: TabsOptions): Partial<TabsStoreState> => ({
    ...(options.value !== undefined ? { value: options.value } : {}),
    orientation: options.orientation ?? 'horizontal',
    activationMode: options.activationMode ?? 'automatic',
    loop: options.loop ?? true,
    keepMounted: options.keepMounted === true,
    disabled: options.disabled === true,
    label: options.label,
  }),
  api: (context): TabsApi => {
    const change = createChange(context);
    const isTabDisabled = (tabValue: string, ownDisabled?: boolean): boolean => {
      if (context.store.get().disabled) return true;
      if (ownDisabled !== undefined) return ownDisabled;
      return context.partProps<TabsTriggerSlotProps>('trigger', tabValue)?.disabled === true;
    };
    const roving = createRovingFocus<TabsOptions, TabsStoreState, TabsTriggerSlotProps>(context, {
      slot: 'trigger',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => context.store.get().orientation,
      loop: () => context.store.get().loop,
      disabled: ({ key, props }) => isTabDisabled(key, props.disabled),
      preferred: ({ key }) => context.store.get().value === key,
    });
    const select = (
      tabValue: string,
      details?: ChangeDispatchOptions<TabsChangeReason>,
    ): boolean => {
      if (isTabDisabled(tabValue)) return false;
      return change('value', tabValue, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
    };
    return {
      value: () => change.latest('value'),
      isSelected: (tabValue: string) => change.latest('value') === tabValue,
      isTabDisabled,
      select,
      focus: (tabValue?: string) => roving.focus(tabValue),
      roving,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TabsRootState>({
      state: projectRootState,
      attrs: (s) => ({
        'data-orientation': s.orientation,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    list: slot<BaseSlotProps, TabsRootState>({
      role: 'tablist',
      keys: { none: 'Handled on focused roving tab triggers' },
      state: projectRootState,
      attrs: (s) => ({
        'aria-orientation': s.orientation,
        ...(s.label !== undefined && s.label.length > 0 ? { 'aria-label': s.label } : {}),
        'data-orientation': s.orientation,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    trigger: slot<TabsTriggerSlotProps, TabsItemPartState>({
      role: 'tab',
      focus: 'roving',
      props: TRIGGER_PROPS_SCHEMA,
      keys: (s) =>
        s.orientation === 'vertical'
          ? ['ArrowDown', 'ArrowUp', 'Home', 'End']
          : ['ArrowRight', 'ArrowLeft', 'Home', 'End'],
      on: {
        keyDown: (event, { key, props, state, api }) => {
          if (api.isTabDisabled(key, props.disabled)) return;
          const moved = api.roving.handleKeyDown(key, event);
          if (moved !== undefined && state.activationMode === 'automatic') {
            api.select(moved.key, { reason: 'tab-navigation', source: 'keyboard' });
          }
        },
        focus: ({ key, api }) => {
          api.roving.handleItemFocus(key);
        },
      },
      state: projectTriggerState,
      attrs: (s, { id, key, props, api }) => {
        const selected = s.value === key;
        const disabled = api.isTabDisabled(key, props.disabled);
        const panelMounted = selected || (props.keepMounted ?? s.keepMounted);
        const safeKey = sanitizeKey(key);
        return {
          id: `${id}-tab-${safeKey}`,
          tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
          'aria-selected': selected ? 'true' : 'false',
          ...(panelMounted ? { 'aria-controls': `${id}-panel-${safeKey}` } : {}),
          ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(props.pending === true ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(props.ariaLabel !== undefined && props.ariaLabel.length > 0
            ? { 'aria-label': props.ariaLabel }
            : {}),
          'data-state': selected ? 'active' : 'inactive',
          'data-orientation': s.orientation,
        };
      },
      press: ({ key, props, api }, event) => {
        if (api.isTabDisabled(key, props.disabled)) return;
        api.roving.handleItemFocus(key);
        api.select(key, { reason: 'tab-press', source: event?.source });
      },
    }),
    indicator: slot<TabsTriggerSlotProps, TabsItemPartState>({
      role: 'presentation',
      props: TRIGGER_PROPS_SCHEMA,
      // Keep both markers mounted so a quick selection reversal can retarget the fade.
      state: projectTriggerState,
    }),
    panel: slot<TabsPanelSlotProps, TabsItemPartState>({
      role: 'tabpanel',
      props: { value: 'string', keepMounted: 'boolean' },
      present: (s, { key, props }) => s.value === key || (props.keepMounted ?? s.keepMounted),
      state: (s, { key }) => ({
        selected: s.value === key,
        disabled: s.disabled,
        pending: false,
        focused: false,
      }),
      attrs: (s, { id, key }) => {
        const selected = s.value === key;
        const safeKey = sanitizeKey(key);
        return {
          id: `${id}-panel-${safeKey}`,
          'aria-labelledby': `${id}-tab-${safeKey}`,
          ...(!selected ? { 'aria-hidden': 'true' } : {}),
          'data-state': selected ? 'active' : 'inactive',
          'data-orientation': s.orientation,
        };
      },
    }),
  }),
  agent: {
    actions: ['select', 'focus'],
  },
});

type TabsPrimitiveInstance = ReturnType<typeof tabsPrimitive.create>;

/** Creates an external imperative controller for a `tabs` instance. */
export function createTabsController(): TabsController {
  return createController<TabsApi>();
}

/** Renders a `tabs` component into a GPUI `NativeElement` using the active skin. */
export function renderTabs(
  context: KitRenderContext | undefined,
  options: TabsRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    tabsPrimitive,
    {
      id: options.id,
      ...(options.value !== undefined
        ? { value: options.value }
        : { defaultValue: options.defaultValue ?? resolveInitialTabValue(options.items) }),
      onValueChange: options.onValueChange,
      orientation: options.orientation,
      activationMode: options.activationMode,
      loop: options.loop,
      keepMounted: options.keepMounted,
      disabled: options.disabled,
      label: options.label,
      controller: options.controller,
    },
    env,
    options.instance,
  );

  for (const item of options.items) {
    instance.part('trigger', toTriggerSlotProps(item));
  }

  const orientation = instance.getState().orientation;
  const shared = { instance, context, variant: orientation, density: options.density };

  const triggers = options.items.map((item) => {
    const triggerProps = toTriggerSlotProps(item);
    const indicatorEl = renderPart({
      ...shared,
      container: 'row',
      part: instance.part('indicator', triggerProps),
      styleOverride: {
        opacity:
          instance.getState().value === item.value
            ? env.tokens.opacity.full
            : env.tokens.opacity.transparent,
      },
    });
    return renderPart({
      ...shared,
      part: instance.part('trigger', triggerProps),
      container: 'row',
      focused: item.focused,
      tooltip: item.tooltip,
      children: [item.labelZone ?? item.label, indicatorEl],
    });
  });

  const listEl = renderPart({
    ...shared,
    part: instance.part('list'),
    container: orientation === 'vertical' ? 'column' : 'row',
    children: triggers,
  });

  const panels = options.items.map((item) => {
    const bodyNode =
      item.contentZone ?? (item.content !== undefined ? div().child(item.content) : null);
    return renderPart({
      ...shared,
      part: instance.part('panel', { value: item.value, keepMounted: item.keepMounted }),
      container: 'column',
      children: [bodyNode],
    });
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: orientation === 'vertical' ? 'row' : 'column',
    children: [listEl, ...panels],
  });

  return rootEl ?? div().id(options.id);
}

function toTriggerSlotProps(item: TabsItemInput): TabsTriggerSlotProps {
  return {
    value: item.value,
    disabled: item.disabled,
    pending: item.pending,
    keepMounted: item.keepMounted,
    ariaLabel: item.ariaLabel,
  };
}

function projectRootState(s: TabsStoreState): TabsRootState {
  return {
    value: s.value,
    orientation: s.orientation,
    activationMode: s.activationMode,
    disabled: s.disabled,
  };
}

function projectTriggerState(
  s: TabsStoreState,
  ctx: { readonly key: string; readonly props: TabsTriggerSlotProps; readonly api: TabsApi },
): TabsItemPartState {
  return {
    selected: s.value === ctx.key,
    disabled: ctx.api.isTabDisabled(ctx.key, ctx.props.disabled),
    pending: ctx.props.pending === true,
    focused: s.focusedKey === ctx.key,
  };
}

function resolveInitialTabValue(items: readonly TabsItemInput[]): string {
  return items.find((item) => item.disabled !== true)?.value ?? items[0]?.value ?? '';
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
