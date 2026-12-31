/**
 * Headless `preferences` composed settings workspace primitive and GPUI adapter renderer.
 *
 * Organizes settings into named groups with current values and clear indications
 * of pending changes across header status badges, group tab counters, per-field
 * pending captions with revert buttons, restart-required notices, and footer
 * discard/apply actions. Composes kit primitives exclusively (`renderPanel`,
 * `renderTabs`, `renderField`, `renderSwitch`, `renderSegmentedControl`,
 * `renderSelect`, `renderNumberInput`, `renderInput`, `renderBadge`,
 * `renderAlert`, `renderSeparator`, and `renderButton`) while mounting only the
 * active group's controls to stay within the QuickJS frame budget.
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
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';
import { renderAlert } from '../alert/alert.ts';
import { renderBadge } from '../badge/badge.ts';
import { renderButton } from '../button/button.ts';
import { renderField } from '../field/field.ts';
import { inputPrimitive, renderInput } from '../input/input.ts';
import { numberInputPrimitive, renderNumberInput } from '../number-input/number-input.ts';
import { renderPanel } from '../panel/panel.ts';
import {
  renderSegmentedControl,
  segmentedControlPrimitive,
} from '../segmented-control/segmented-control.ts';
import { renderSelect } from '../select/select.ts';
import { renderSeparator } from '../separator/separator.ts';
import { renderSwitch, switchPrimitive } from '../switch/switch.ts';
import { renderTabs, type TabsItemInput, tabsPrimitive } from '../tabs/tabs.ts';

export type PreferenceValue = boolean | number | string;

export type PreferenceSettingSpec =
  | {
      readonly kind: 'boolean';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly defaultValue: boolean;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'choice';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly options: readonly { readonly value: string; readonly label: string }[];
      readonly presentation?: 'segmented' | 'select' | undefined;
      readonly defaultValue: string;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'number';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly unit?: string | undefined;
      readonly min?: number | undefined;
      readonly max?: number | undefined;
      readonly step?: number | undefined;
      readonly defaultValue: number;
      readonly restartRequired?: boolean | undefined;
    }
  | {
      readonly kind: 'text';
      readonly id: string;
      readonly label: string;
      readonly description?: string | undefined;
      readonly placeholder?: string | undefined;
      readonly defaultValue: string;
      readonly validate?: ((v: string) => string | null) | undefined;
      readonly restartRequired?: boolean | undefined;
    };

export interface PreferenceGroupSpec {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly settings: readonly PreferenceSettingSpec[];
}

interface PreferencesApi {
  readonly getActiveGroupId: () => string;
  readonly setActiveGroup: (groupId: string) => boolean;
  readonly getCommittedValues: () => Readonly<Record<string, PreferenceValue>>;
  readonly getDraftValues: () => Readonly<Record<string, PreferenceValue>>;
  readonly getDirtyIds: () => readonly string[];
  readonly getDirtyCount: () => number;
  readonly getGroupDirtyCount: (groupId: string) => number;
  readonly isDirty: (settingId: string) => boolean;
  readonly getValidationError: (settingId: string) => string | null;
  readonly hasValidationErrors: () => boolean;
  readonly setDraftValue: (settingId: string, next: PreferenceValue) => boolean;
  readonly revertSetting: (settingId: string) => boolean;
  readonly discardAll: () => boolean;
  readonly applyChanges: () => boolean;
}

export type PreferencesController = ControllerHandle<PreferencesApi>;

interface PreferencesOptions extends PrimitiveBaseOptions {
  readonly groups: readonly PreferenceGroupSpec[];
  readonly title?: string | undefined;
  readonly values?: Readonly<Record<string, PreferenceValue>> | undefined;
  readonly defaultValues?: Readonly<Record<string, PreferenceValue>> | undefined;
  readonly defaultDraftValues?: Readonly<Record<string, PreferenceValue>> | undefined;
  readonly activeGroupId?: string | undefined;
  readonly defaultActiveGroupId?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onDraftChange?:
    | ((settingId: string, next: PreferenceValue, dirtyIds: readonly string[]) => void)
    | undefined;
  readonly onApply?:
    | ((
        committed: Readonly<Record<string, PreferenceValue>>,
        appliedIds: readonly string[],
      ) => void)
    | undefined;
  readonly onDiscard?: ((restored: Readonly<Record<string, PreferenceValue>>) => void) | undefined;
  readonly onActiveGroupChange?: ((groupId: string) => void) | undefined;
  readonly controller?: PreferencesController | undefined;
}

interface PreferencesStoreState {
  readonly title: string;
  readonly values: Readonly<Record<string, PreferenceValue>>;
  readonly draftValues: Readonly<Record<string, PreferenceValue>>;
  readonly activeGroupId: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface PreferencesRootPartState {
  readonly activeGroupId: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface SettingRowSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly dirty?: boolean | undefined;
  readonly invalid?: boolean | undefined;
}

interface DirtyIndicatorSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly dirty?: boolean | undefined;
}

interface SettingRowPartState {
  readonly active: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface DirtyIndicatorPartState {
  readonly active: boolean;
  readonly disabled: boolean;
}

interface PreferencesRenderOptions extends Omit<PreferencesOptions, 'id' | 'strict'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly variant?: 'docked' | 'overlay' | undefined;
  readonly instance?: PreferencesPrimitiveInstance | undefined;
}

const SETTING_ROW_PROPS = {
  id: 'string',
  dirty: 'boolean',
  invalid: 'boolean',
} as const;

const DIRTY_INDICATOR_PROPS = {
  id: 'string',
  dirty: 'boolean',
} as const;

export const preferencesPrimitive = definePrimitive({
  name: 'preferences',
  options: {
    groups: 'list',
    title: 'string',
    values: 'value',
    defaultValues: 'value',
    defaultDraftValues: 'value',
    activeGroupId: 'string',
    defaultActiveGroupId: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    onDraftChange: 'callback',
    onApply: 'callback',
    onDiscard: 'callback',
    onActiveGroupChange: 'callback',
    controller: 'value',
  },
  state: buildInitialState,
  controlled: ['values', 'activeGroupId'],
  sync: syncPreferencesState,
  api: (context): PreferencesApi => {
    const getGroups = () => context.options().groups;
    const isDirty = (settingId: string): boolean => {
      const s = context.store.get();
      return !Object.is(s.draftValues[settingId], s.values[settingId]);
    };
    const getDirtyIds = (): readonly string[] => {
      const s = context.store.get();
      return collectDirtyIds(getGroups(), s.values, s.draftValues);
    };
    const getValidationError = (settingId: string): string | null => {
      const spec = findSettingSpec(getGroups(), settingId);
      if (spec === undefined) return null;
      return evaluateSettingError(spec, context.store.get().draftValues[settingId]);
    };
    const hasValidationErrors = (): boolean => {
      const s = context.store.get();
      return hasAnyValidationError(getGroups(), s.draftValues);
    };

    return {
      getActiveGroupId: () => context.store.get().activeGroupId,
      setActiveGroup: (groupId: string): boolean => {
        const s = context.store.get();
        if (s.disabled) return false;
        const groups = getGroups();
        if (!groups.some((g) => g.id === groupId) || s.activeGroupId === groupId) return false;
        if (!context.isControlled('activeGroupId')) {
          context.store.set({ activeGroupId: groupId });
        }
        context.options().onActiveGroupChange?.(groupId);
        return true;
      },
      getCommittedValues: () => ({ ...context.store.get().values }),
      getDraftValues: () => ({ ...context.store.get().draftValues }),
      getDirtyIds,
      getDirtyCount: () => getDirtyIds().length,
      getGroupDirtyCount: (groupId: string): number => {
        const group = getGroups().find((g) => g.id === groupId);
        if (group === undefined) return 0;
        const s = context.store.get();
        return countGroupDirty(group, s.values, s.draftValues);
      },
      isDirty,
      getValidationError,
      hasValidationErrors,
      setDraftValue: (settingId: string, next: PreferenceValue): boolean => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const spec = findSettingSpec(getGroups(), settingId);
        if (spec === undefined) return false;
        if (Object.is(s.draftValues[settingId], next)) return false;
        const nextDraft: Record<string, PreferenceValue> = {
          ...s.draftValues,
          [settingId]: next,
        };
        context.store.set({ draftValues: nextDraft });
        const dirtyIds = collectDirtyIds(getGroups(), s.values, nextDraft);
        context.options().onDraftChange?.(settingId, next, dirtyIds);
        return true;
      },
      revertSetting: (settingId: string): boolean => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const spec = findSettingSpec(getGroups(), settingId);
        if (spec === undefined) return false;
        const baseline = s.values[settingId] ?? spec.defaultValue;
        if (Object.is(s.draftValues[settingId], baseline)) return false;
        const nextDraft: Record<string, PreferenceValue> = {
          ...s.draftValues,
          [settingId]: baseline,
        };
        context.store.set({ draftValues: nextDraft });
        const dirtyIds = collectDirtyIds(getGroups(), s.values, nextDraft);
        context.options().onDraftChange?.(settingId, baseline, dirtyIds);
        return true;
      },
      discardAll: (): boolean => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const dirtyIds = collectDirtyIds(getGroups(), s.values, s.draftValues);
        if (dirtyIds.length === 0) return false;
        const restored: Record<string, PreferenceValue> = { ...s.values };
        context.store.set({ draftValues: restored });
        context.options().onDiscard?.(restored);
        return true;
      },
      applyChanges: (): boolean => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const groups = getGroups();
        const dirtyIds = collectDirtyIds(groups, s.values, s.draftValues);
        if (dirtyIds.length === 0) return false;
        if (hasAnyValidationError(groups, s.draftValues)) return false;
        const committed: Record<string, PreferenceValue> = { ...s.draftValues };
        if (!context.isControlled('values')) {
          context.store.set({ values: committed, draftValues: { ...committed } });
        }
        context.options().onApply?.(committed, dirtyIds);
        return true;
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, PreferencesRootPartState>({
      state: projectRootPartState,
      attrs: (s) => ({
        'data-active-group': s.activeGroupId,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    groupBody: slot<BaseSlotProps, PreferencesRootPartState>({
      state: projectRootPartState,
      attrs: (s) => ({
        'data-group': s.activeGroupId,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    settingRow: slot<SettingRowSlotProps, SettingRowPartState>({
      props: SETTING_ROW_PROPS,
      state: (s, { props }) => ({
        active: props.dirty === true,
        invalid: props.invalid === true,
        disabled: s.disabled,
        readOnly: s.readOnly,
      }),
      attrs: (_s, { props }) => ({
        ...(props.dirty === true ? { 'data-dirty': '' } : {}),
        ...(props.invalid === true ? { 'data-invalid': '' } : {}),
      }),
    }),
    dirtyIndicator: slot<DirtyIndicatorSlotProps, DirtyIndicatorPartState>({
      props: DIRTY_INDICATOR_PROPS,
      present: (_s, { props }) => props.dirty === true,
      state: (s, { props }) => ({
        active: props.dirty === true,
        disabled: s.disabled,
      }),
      attrs: () => ({ 'data-dirty': '' }),
    }),
  }),
  agent: {
    actions: ['setActiveGroup', 'setDraftValue', 'revertSetting', 'discardAll', 'applyChanges'],
  },
});

type PreferencesPrimitiveInstance = ReturnType<typeof preferencesPrimitive.create>;

/** Creates an external imperative controller for a `preferences` instance. */
export function createPreferencesController(): PreferencesController {
  return createController<PreferencesApi>();
}

/** Renders a composed `preferences` settings workspace into a GPUI `NativeElement`. */
export function renderPreferences(
  context: KitRenderContext | undefined,
  options: PreferencesRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const { density: _d, variant, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(preferencesPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const groups = options.groups;
  const id = options.id;

  let dirtyCount = 0;
  const groupDirtyCounts: number[] = [];
  let hasErrors = false;
  for (const group of groups) {
    let gDirty = 0;
    for (const setting of group.settings) {
      const committed = s.values[setting.id] ?? setting.defaultValue;
      const draft = s.draftValues[setting.id] ?? committed;
      if (!Object.is(draft, committed)) gDirty += 1;
      if (!hasErrors && evaluateSettingError(setting, draft) !== null) {
        hasErrors = true;
      }
    }
    groupDirtyCounts.push(gDirty);
    dirtyCount += gDirty;
  }

  const headerBadge = renderBadge(context, {
    id: `${id}-status-badge`,
    count:
      dirtyCount === 0
        ? 'Saved'
        : dirtyCount === 1
          ? '1 pending change'
          : `${dirtyCount} pending changes`,
    symbolText: dirtyCount > 0 ? '●' : '✓',
    tone: dirtyCount > 0 ? 'warning' : 'success',
    live: true,
    reserveCountWidth: false,
    density,
    disabled: s.disabled,
  });

  const tabsOpts = {
    id: `${id}-tabs`,
    defaultValue: s.activeGroupId,
    disabled: s.disabled,
    label: `${s.title} groups`,
    onValueChange: (nextGroup: string) => {
      instance.api.setActiveGroup(nextGroup);
    },
  };
  const tabsInst = env.host
    ? env.host.use(tabsPrimitive, tabsOpts)
    : tabsPrimitive.create(tabsOpts);
  if (tabsInst.getState().value !== s.activeGroupId) {
    tabsInst.store.set({ value: s.activeGroupId });
  }

  const shared = { instance, context, density };
  const tabItems: TabsItemInput[] = groups.map((group, idx) => {
    const gDirty = groupDirtyCounts[idx] ?? 0;
    const isActive = group.id === s.activeGroupId;
    const safeGroup = sanitizeKey(group.id);
    return {
      value: group.id,
      label: gDirty > 0 ? `${group.title} (${gDirty})` : group.title,
      contentZone: isActive
        ? buildActiveGroupBody(context, env, instance, s, group, id, density)
        : div().id(`${id}-tab-placeholder-${safeGroup}`),
    };
  });

  const tabsEl = renderTabs(context, {
    ...tabsOpts,
    items: tabItems,
    density,
    instance: tabsInst,
  });

  const footerSummaryText =
    dirtyCount === 0
      ? 'All changes saved'
      : `${dirtyCount === 1 ? '1 unsaved change' : `${dirtyCount} unsaved changes`}${
          hasErrors ? ' · Fix validation errors to apply' : ''
        }`;

  const footerSummaryEl = div()
    .id(`${id}-footer-status`)
    .text_size(env.tokens.fontSize.xs)
    .text_color(hasErrors ? env.tokens.colors.danger : env.tokens.colors.soft)
    .child(footerSummaryText);

  const actionsDisabled = dirtyCount === 0 || s.disabled || s.readOnly;
  const footerActionsEl = h_flex()
    .id(`${id}-footer-actions`)
    .items_center()
    .gap(env.tokens.space.s8)
    .children([
      renderButton(context, {
        id: `${id}-discard`,
        label: 'Discard changes',
        variant: 'outline',
        density,
        disabled: actionsDisabled,
        onPress: () => {
          instance.api.discardAll();
        },
      }),
      renderButton(context, {
        id: `${id}-apply`,
        label: 'Apply changes',
        variant: 'solid',
        tone: 'accent',
        density,
        disabled: actionsDisabled || hasErrors,
        onPress: () => {
          instance.api.applyChanges();
        },
      }),
    ]);

  const panelEl = renderPanel(context, {
    id: `${id}-panel`,
    title: s.title,
    variant: variant ?? 'docked',
    density,
    utilitiesZone: headerBadge,
    bodyZone: tabsEl,
    footerZone: [footerSummaryEl, footerActionsEl],
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [panelEl],
    }) ?? div().id(id)
  );
}

function buildActiveGroupBody(
  context: KitRenderContext | undefined,
  env: ReturnType<typeof resolveRenderEnvironment>,
  instance: PreferencesPrimitiveInstance,
  s: PreferencesStoreState,
  group: PreferenceGroupSpec,
  id: string,
  density: KitDensity,
): NativeElement {
  const safeGroup = sanitizeKey(group.id);
  const shared = { instance, context, density };
  const bodyChildren: (NativeElement | null)[] = [];

  if (group.description !== undefined && group.description.trim().length > 0) {
    bodyChildren.push(
      div()
        .id(`${id}-group-desc-${safeGroup}`)
        .text_size(env.tokens.fontSize.xs)
        .text_color(env.tokens.colors.soft)
        .whitespace_normal()
        .child(group.description.trim()),
    );
  }

  for (let i = 0; i < group.settings.length; i += 1) {
    const setting = group.settings[i];
    if (setting === undefined) continue;
    if (i > 0) {
      bodyChildren.push(
        renderSeparator(context, {
          id: `${id}-sep-${safeGroup}-${i}`,
          density,
        }),
      );
    }

    const safeSetting = sanitizeKey(setting.id);
    const committed = s.values[setting.id] ?? setting.defaultValue;
    const draft = s.draftValues[setting.id] ?? committed;
    const dirty = !Object.is(draft, committed);
    const validationError = evaluateSettingError(setting, draft);
    const controlId = `${id}-ctrl-${safeSetting}`;
    const controlEl = renderSettingControl(
      context,
      env,
      instance,
      s,
      setting,
      controlId,
      draft,
      validationError !== null,
      density,
    );

    let metaZone: NativeElement | undefined;
    if (dirty) {
      const dirtyIndicatorEl = renderPart({
        ...shared,
        part: instance.part('dirtyIndicator', { id: setting.id, dirty: true }),
        container: 'row',
        children: [`Pending · was ${formatSettingValue(setting, committed)}`],
      });
      const revertBtn = renderButton(context, {
        id: `${id}-revert-${safeSetting}`,
        label: 'Revert',
        size: 'xs',
        variant: 'ghost',
        density,
        disabled: s.disabled || s.readOnly,
        onPress: () => {
          instance.api.revertSetting(setting.id);
        },
      });
      const metaItems: NativeElement[] = [];
      if (dirtyIndicatorEl !== null) metaItems.push(dirtyIndicatorEl);
      metaItems.push(revertBtn);
      metaZone = h_flex()
        .id(`${id}-meta-${safeSetting}`)
        .items_center()
        .gap(env.tokens.space.s6)
        .children(metaItems);
    }

    const fieldEl = renderField(context, {
      id: `${id}-field-${safeSetting}`,
      controlId,
      label: setting.label,
      help: setting.description,
      error: validationError ?? undefined,
      invalid: validationError !== null,
      disabled: s.disabled,
      density,
      metaZone,
      controlZone: controlEl,
    });

    const restartAlertEl =
      setting.restartRequired === true && dirty
        ? renderAlert(context, {
            id: `${id}-restart-${safeSetting}`,
            tone: 'warning',
            message: 'Restart required after applying pending changes.',
            density,
          })
        : null;

    bodyChildren.push(
      renderPart({
        ...shared,
        part: instance.part('settingRow', {
          id: setting.id,
          dirty,
          invalid: validationError !== null,
        }),
        container: 'column',
        children: [fieldEl, restartAlertEl],
      }),
    );
  }

  return (
    renderPart({
      ...shared,
      part: instance.part('groupBody'),
      container: 'column',
      children: bodyChildren,
    }) ?? div().id(`${id}-group-${safeGroup}`)
  );
}

function renderSettingControl(
  context: KitRenderContext | undefined,
  env: ReturnType<typeof resolveRenderEnvironment>,
  instance: PreferencesPrimitiveInstance,
  s: PreferencesStoreState,
  setting: PreferenceSettingSpec,
  controlId: string,
  draft: PreferenceValue,
  invalid: boolean,
  density: KitDensity,
): NativeElement {
  switch (setting.kind) {
    case 'boolean': {
      const checked = Boolean(draft);
      const switchOpts = {
        id: controlId,
        defaultChecked: checked,
        disabled: s.disabled,
        readOnly: s.readOnly,
        label: checked ? 'Enabled' : 'Disabled',
        ariaLabel: setting.label,
        onCheckedChange: (next: boolean) => {
          instance.api.setDraftValue(setting.id, next);
        },
      };
      const swInst = env.host
        ? env.host.use(switchPrimitive, switchOpts)
        : switchPrimitive.create(switchOpts);
      if (swInst.getState().checked !== checked) {
        swInst.store.set({ checked });
      }
      return renderSwitch(context, {
        ...switchOpts,
        density,
        instance: swInst,
      });
    }
    case 'choice': {
      const current = String(draft);
      const presentation =
        setting.presentation ?? (setting.options.length <= 4 ? 'segmented' : 'select');
      if (presentation === 'select') {
        return renderSelect(context, {
          id: controlId,
          options: setting.options.map((opt) => ({ value: opt.value, label: opt.label })),
          value: current,
          disabled: s.disabled,
          readOnly: s.readOnly,
          ariaLabel: setting.label,
          density,
          onValueChange: (next) => {
            if (next !== null) {
              instance.api.setDraftValue(setting.id, next);
            }
          },
        });
      }
      const segOpts = {
        id: controlId,
        defaultValue: current,
        disabled: s.disabled,
        readOnly: s.readOnly,
        ariaLabel: setting.label,
        onValueChange: (next: string) => {
          instance.api.setDraftValue(setting.id, next);
        },
      };
      const segInst = env.host
        ? env.host.use(segmentedControlPrimitive, segOpts)
        : segmentedControlPrimitive.create(segOpts);
      if (segInst.getState().value !== current) {
        segInst.store.set({ value: current });
      }
      return renderSegmentedControl(context, {
        ...segOpts,
        items: setting.options.map((opt) => ({ value: opt.value, label: opt.label })),
        density,
        instance: segInst,
      });
    }
    case 'number': {
      const numericVal =
        typeof draft === 'number' && Number.isFinite(draft) ? draft : setting.defaultValue;
      const numOpts = {
        id: controlId,
        defaultValue: numericVal,
        min: setting.min,
        max: setting.max,
        step: setting.step,
        unit: setting.unit,
        disabled: s.disabled,
        readOnly: s.readOnly,
        ariaLabel: setting.label,
        onValueChange: (next: number | null) => {
          if (next !== null) {
            instance.api.setDraftValue(setting.id, next);
          }
        },
      };
      const numInst = env.host
        ? env.host.use(numberInputPrimitive, numOpts)
        : numberInputPrimitive.create(numOpts);
      if (numInst.getState().value !== numericVal) {
        numInst.store.set({
          value: numericVal,
          draft: String(numericVal),
          draftInvalid: false,
        });
      }
      return renderNumberInput(context, {
        ...numOpts,
        density,
        instance: numInst,
      });
    }
    case 'text': {
      const textVal = String(draft);
      const inputOpts = {
        id: controlId,
        defaultValue: textVal,
        placeholder: setting.placeholder,
        disabled: s.disabled,
        readOnly: s.readOnly,
        invalid,
        ariaLabel: setting.label,
        onValueChange: (next: string) => {
          instance.api.setDraftValue(setting.id, next);
        },
      };
      const inputInst = env.host
        ? env.host.use(inputPrimitive, inputOpts)
        : inputPrimitive.create(inputOpts);
      if (inputInst.getState().value !== textVal) {
        inputInst.store.set({
          value: textVal,
          selectionStart: textVal.length,
          selectionEnd: textVal.length,
        });
      }
      return renderInput(context, {
        ...inputOpts,
        density,
        instance: inputInst,
      });
    }
  }
}

function buildInitialState(options: PreferencesOptions): PreferencesStoreState {
  const baseline = buildCommittedValues(options.groups, options.values ?? options.defaultValues);
  const draft: Record<string, PreferenceValue> = { ...baseline };
  if (options.defaultDraftValues !== undefined) {
    for (const [key, val] of Object.entries(options.defaultDraftValues)) {
      if (val !== undefined) {
        draft[key] = val;
      }
    }
  }
  return {
    title: options.title?.trim() || 'Preferences',
    values: baseline,
    draftValues: draft,
    activeGroupId: resolveActiveGroupId(
      options.groups,
      options.activeGroupId ?? options.defaultActiveGroupId,
    ),
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  };
}

function syncPreferencesState(
  options: PreferencesOptions,
  prev: PreferencesStoreState,
): Partial<PreferencesStoreState> {
  const nextTitle = options.title?.trim() || 'Preferences';
  const nextValues =
    options.values !== undefined
      ? buildCommittedValues(options.groups, options.values)
      : mergeMissingDefaults(options.groups, prev.values);

  const nextDraftBase = mergeMissingDefaults(options.groups, prev.draftValues);
  let nextDraft = nextDraftBase;
  if (options.values !== undefined) {
    let copied = false;
    for (const group of options.groups) {
      for (const setting of group.settings) {
        const key = setting.id;
        const prevCommitted = prev.values[key];
        const nextCommitted = nextValues[key];
        if (
          !Object.is(prevCommitted, nextCommitted) &&
          Object.is(prev.draftValues[key], prevCommitted)
        ) {
          if (!copied) {
            nextDraft = { ...nextDraftBase };
            copied = true;
          }
          if (nextCommitted !== undefined) {
            (nextDraft as Record<string, PreferenceValue>)[key] = nextCommitted;
          }
        }
      }
    }
  }

  const nextActiveGroupId = resolveActiveGroupId(
    options.groups,
    options.activeGroupId ?? prev.activeGroupId,
  );

  return {
    title: nextTitle,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    activeGroupId: nextActiveGroupId,
    ...(sameRecordValues(prev.values, nextValues) ? {} : { values: nextValues }),
    ...(sameRecordValues(prev.draftValues, nextDraft) ? {} : { draftValues: nextDraft }),
  };
}

function buildCommittedValues(
  groups: readonly PreferenceGroupSpec[],
  source?: Readonly<Record<string, PreferenceValue>>,
): Readonly<Record<string, PreferenceValue>> {
  const out: Record<string, PreferenceValue> = source ? { ...source } : {};
  for (const group of groups) {
    for (const setting of group.settings) {
      if (out[setting.id] === undefined) {
        out[setting.id] = setting.defaultValue;
      }
    }
  }
  return out;
}

function mergeMissingDefaults(
  groups: readonly PreferenceGroupSpec[],
  existing: Readonly<Record<string, PreferenceValue>>,
): Readonly<Record<string, PreferenceValue>> {
  let copy: Record<string, PreferenceValue> | null = null;
  for (const group of groups) {
    for (const setting of group.settings) {
      if (existing[setting.id] === undefined) {
        if (copy === null) copy = { ...existing };
        copy[setting.id] = setting.defaultValue;
      }
    }
  }
  return copy ?? existing;
}

function sameRecordValues(
  a: Readonly<Record<string, PreferenceValue>>,
  b: Readonly<Record<string, PreferenceValue>>,
): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
}

function resolveActiveGroupId(
  groups: readonly PreferenceGroupSpec[],
  requested?: string | undefined,
): string {
  if (requested !== undefined && groups.some((g) => g.id === requested)) {
    return requested;
  }
  return groups[0]?.id ?? '';
}

function findSettingSpec(
  groups: readonly PreferenceGroupSpec[],
  settingId: string,
): PreferenceSettingSpec | undefined {
  for (const group of groups) {
    for (const setting of group.settings) {
      if (setting.id === settingId) return setting;
    }
  }
  return undefined;
}

function collectDirtyIds(
  groups: readonly PreferenceGroupSpec[],
  committed: Readonly<Record<string, PreferenceValue>>,
  draft: Readonly<Record<string, PreferenceValue>>,
): string[] {
  const dirty: string[] = [];
  for (const group of groups) {
    for (const setting of group.settings) {
      const base = committed[setting.id] ?? setting.defaultValue;
      const cur = draft[setting.id] ?? base;
      if (!Object.is(cur, base)) {
        dirty.push(setting.id);
      }
    }
  }
  return dirty;
}

function countGroupDirty(
  group: PreferenceGroupSpec,
  committed: Readonly<Record<string, PreferenceValue>>,
  draft: Readonly<Record<string, PreferenceValue>>,
): number {
  let count = 0;
  for (const setting of group.settings) {
    const base = committed[setting.id] ?? setting.defaultValue;
    const cur = draft[setting.id] ?? base;
    if (!Object.is(cur, base)) count += 1;
  }
  return count;
}

function evaluateSettingError(
  setting: PreferenceSettingSpec,
  value: PreferenceValue | undefined,
): string | null {
  if (setting.kind !== 'text' || setting.validate === undefined) return null;
  const msg = setting.validate(String(value ?? setting.defaultValue));
  if (msg === null || msg.trim().length === 0) return null;
  return msg.trim();
}

function hasAnyValidationError(
  groups: readonly PreferenceGroupSpec[],
  draft: Readonly<Record<string, PreferenceValue>>,
): boolean {
  for (const group of groups) {
    for (const setting of group.settings) {
      if (evaluateSettingError(setting, draft[setting.id]) !== null) {
        return true;
      }
    }
  }
  return false;
}

function formatSettingValue(setting: PreferenceSettingSpec, value: PreferenceValue): string {
  switch (setting.kind) {
    case 'boolean':
      return value === true ? 'Enabled' : 'Disabled';
    case 'choice': {
      const match = setting.options.find((opt) => opt.value === String(value));
      return match?.label ?? String(value);
    }
    case 'number': {
      const numText = String(value);
      if (setting.unit === undefined || setting.unit.trim().length === 0) return numText;
      const unit = setting.unit.trim();
      return unit === '%' ? `${numText}%` : `${numText} ${unit}`;
    }
    case 'text': {
      const str = String(value);
      return str.length > 0 ? str : 'empty';
    }
  }
}

function projectRootPartState(s: PreferencesStoreState): PreferencesRootPartState {
  return {
    activeGroupId: s.activeGroupId,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
