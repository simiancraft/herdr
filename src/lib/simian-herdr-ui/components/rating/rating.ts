/**
 * Headless `rating` primitive and GPUI adapter renderer.
 *
 * Distinguishes unrated (`null`) from explicit zero (`0`) and `1..max` scores,
 * maintains a hover preview score independent of the committed value (including
 * preview below the committed score), and handles ArrowLeft, ArrowRight,
 * ArrowUp, ArrowDown, Home, End, 0, Backspace, and Delete keyboard navigation.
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

export type RatingChangeReason = 'mark-press' | 'clear-press' | 'step-key' | 'reset' | 'imperative';

interface RatingCaptionInfo {
  readonly value: number | null;
  readonly previewValue: number | null;
  readonly max: number;
}

export interface RatingMarkSlotProps extends BaseSlotProps {
  readonly value: number;
}

export interface RatingRootPartState {
  readonly value: number | null;
  readonly previewValue: number | null;
  readonly max: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly pending: boolean;
}

export interface RatingMarkPartState {
  readonly index: number;
  readonly committed: boolean;
  readonly previewed: boolean;
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly active: boolean;
  readonly abovePreview: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly pending: boolean;
}

interface RatingStoreState {
  readonly value: number | null;
  readonly previewValue: number | null;
  readonly max: number;
  readonly allowZero: boolean;
  readonly clearable: boolean;
  readonly showClear: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly pending: boolean;
  readonly ariaLabel: string;
  readonly focusedKey: string | null;
}

export interface RatingApi {
  readonly getValue: () => number | null;
  readonly getPreviewValue: () => number | null;
  readonly setValue: (
    next: number | null,
    details?: ChangeDispatchOptions<RatingChangeReason>,
  ) => boolean;
  readonly clear: (details?: ChangeDispatchOptions<RatingChangeReason>) => boolean;
  readonly setPreview: (next: number | null) => void;
  readonly clearPreviewFor: (index: number) => void;
  readonly stepBy: (delta: 1 | -1, source?: ChangeSource) => boolean;
  readonly focusMark: (index: number) => void;
  readonly handleMarkKeyDown: (index: number, event: KitKeyEvent) => void;
}

export type RatingController = ControllerHandle<RatingApi>;

export interface RatingOptions extends PrimitiveBaseOptions {
  readonly value?: number | null | undefined;
  readonly defaultValue?: number | null | undefined;
  readonly previewValue?: number | null | undefined;
  readonly max?: number | undefined;
  readonly allowZero?: boolean | undefined;
  readonly clearable?: boolean | undefined;
  readonly showClear?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onValueChange?:
    | ((value: number | null, details: ChangeDetails<RatingChangeReason>) => void)
    | undefined;
  readonly onPreviewChange?: ((previewValue: number | null) => void) | undefined;
  readonly controller?: RatingController | undefined;
}

export interface RatingRenderOptions extends Omit<RatingOptions, 'id'> {
  readonly id: string;
  readonly showCaption?: boolean | undefined;
  readonly formatCaption?: ((info: RatingCaptionInfo) => string) | undefined;
  readonly clearLabel?: string | undefined;
  readonly focusedIndex?: number | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: RatingPrimitiveInstance | undefined;
}

const RATING_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  '0',
  'Backspace',
  'Delete',
] as const;

export const ratingPrimitive = definePrimitive({
  name: 'rating',
  options: {
    value: 'number',
    defaultValue: 'number',
    previewValue: 'number',
    max: 'number',
    allowZero: 'boolean',
    clearable: 'boolean',
    showClear: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    pending: 'boolean',
    ariaLabel: 'string',
    onValueChange: 'callback',
    onPreviewChange: 'callback',
    controller: 'value',
  },
  state: (options: RatingOptions): RatingStoreState => {
    const base = syncRatingFlags(options);
    const rawInitial = options.value !== undefined ? options.value : (options.defaultValue ?? null);
    return {
      ...base,
      value: normalizeScore(rawInitial, base.max, base.allowZero),
      previewValue:
        options.previewValue !== undefined
          ? normalizeScore(options.previewValue, base.max, false)
          : null,
      focusedKey: null,
    };
  },
  controlled: ['value'],
  sync: (options: RatingOptions, prev: RatingStoreState): Partial<RatingStoreState> => {
    const base = syncRatingFlags(options);
    const nextValue =
      options.value !== undefined
        ? normalizeScore(options.value, base.max, base.allowZero)
        : normalizeScore(prev.value, base.max, base.allowZero);
    const nextPreview =
      options.previewValue !== undefined
        ? normalizeScore(options.previewValue, base.max, false)
        : base.disabled || base.readOnly
          ? null
          : prev.previewValue !== null
            ? normalizeScore(prev.previewValue, base.max, false)
            : null;
    return { ...base, value: nextValue, previewValue: nextPreview };
  },
  api: (context): RatingApi => {
    const change = createChange(context);
    const isBlocked = (): boolean => {
      const s = context.store.get();
      return s.disabled || s.readOnly || s.pending;
    };
    const setPreview = (raw: number | null): void => {
      const s = context.store.get();
      if ((s.disabled || s.readOnly) && raw !== null) return;
      const next = raw === null ? null : normalizeScore(raw, s.max, false);
      if (s.previewValue === next) return;
      context.store.set({ previewValue: next });
      context.options().onPreviewChange?.(next);
    };
    const setValue = (
      raw: number | null,
      details?: ChangeDispatchOptions<RatingChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (isBlocked()) return false;
      return change('value', normalizeScore(raw, s.max, s.allowZero), details);
    };
    const focusMark = (index: number): void => {
      const clamped = Math.max(1, Math.min(context.store.get().max, Math.round(index)));
      context.store.set({ focusedKey: String(clamped) });
    };
    const clear = (details?: ChangeDispatchOptions<RatingChangeReason>): boolean => {
      const s = context.store.get();
      if (isBlocked()) return false;
      if (s.clearable) return change('value', null, details ?? { reason: 'clear-press' });
      if (s.allowZero) return change('value', 0, details ?? { reason: 'clear-press' });
      return false;
    };
    const stepBy = (delta: 1 | -1, source: ChangeSource = 'keyboard'): boolean => {
      const s = context.store.get();
      if (isBlocked()) return false;
      const next = computeSteppedScore(change.latest('value'), delta, s);
      if (next === undefined) return false;
      focusMark(next !== null && next >= 1 ? next : 1);
      return change('value', next, { reason: 'step-key', source });
    };
    return {
      getValue: () => change.latest('value'),
      getPreviewValue: () => context.store.get().previewValue,
      setValue,
      clear,
      setPreview,
      clearPreviewFor: (index: number) => {
        if (context.store.get().previewValue === index) setPreview(null);
      },
      stepBy,
      focusMark,
      handleMarkKeyDown: (index: number, event: KitKeyEvent) => {
        const s = context.store.get();
        if (s.disabled) return;
        switch (event.key) {
          case 'ArrowRight':
          case 'ArrowUp':
            event.stopPropagation();
            if (s.readOnly) focusMark(Math.min(s.max, index + 1));
            else stepBy(1, 'keyboard');
            return;
          case 'ArrowLeft':
          case 'ArrowDown':
            event.stopPropagation();
            if (s.readOnly) focusMark(Math.max(1, index - 1));
            else stepBy(-1, 'keyboard');
            return;
          case 'Home':
            event.stopPropagation();
            focusMark(1);
            if (!s.readOnly)
              setValue(s.allowZero ? 0 : 1, { reason: 'step-key', source: 'keyboard' });
            return;
          case 'End':
            event.stopPropagation();
            focusMark(s.max);
            if (!s.readOnly) setValue(s.max, { reason: 'step-key', source: 'keyboard' });
            return;
          case '0':
            event.stopPropagation();
            if (s.readOnly) return;
            if (s.allowZero) setValue(0, { reason: 'step-key', source: 'keyboard' });
            else if (s.clearable) setValue(null, { reason: 'clear-press', source: 'keyboard' });
            return;
          case 'Backspace':
          case 'Delete':
            event.stopPropagation();
            clear({ reason: 'clear-press', source: 'keyboard' });
            return;
          case 'Enter':
          case 'Space': {
            event.stopPropagation();
            if (s.readOnly || s.pending || event.isHeld) return;
            const next = s.clearable && change.latest('value') === index ? null : index;
            focusMark(index);
            change('value', next, {
              reason: next === null ? 'clear-press' : 'mark-press',
              source: 'keyboard',
            });
          }
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, RatingRootPartState>({
      role: 'radiogroup',
      keys: {
        none: 'ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Home, End, and 0 are handled on roving radio marks.',
      },
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'aria-orientation': 'horizontal',
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-state': s.value === null ? 'unrated' : s.value === 0 ? 'zero' : 'rated',
        'data-value': s.value === null ? 'unrated' : String(s.value),
        ...(s.previewValue !== null ? { 'data-preview': String(s.previewValue) } : {}),
      }),
    }),
    marks: slot<BaseSlotProps, RatingRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    mark: slot<RatingMarkSlotProps, RatingMarkPartState>({
      role: 'radio',
      focus: 'roving',
      props: { value: 'number' },
      keys: RATING_KEYS,
      state: projectMarkState,
      attrs: (s, { props }) => {
        const index = props.value;
        const committed = s.value !== null && index <= s.value;
        const previewed = s.previewValue !== null && index <= s.previewValue;
        return {
          tabindex: s.disabled ? '-1' : resolveActiveMarkStop(s) === index ? '0' : '-1',
          'aria-checked': s.value === index ? 'true' : 'false',
          'aria-label': `${index} of ${s.max}`,
          'aria-posinset': String(index),
          'aria-setsize': String(s.max),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
          'data-state': resolveMarkDataState(committed, previewed, s.previewValue !== null),
          ...(committed ? { 'data-committed': '' } : {}),
          ...(previewed ? { 'data-preview': '' } : {}),
        };
      },
      press: ({ props, state, api }, event) => {
        if (state.disabled || state.readOnly || state.pending) return;
        const next = state.clearable && state.value === props.value ? null : props.value;
        api.focusMark(props.value);
        api.setValue(next, {
          reason: next === null ? 'clear-press' : 'mark-press',
          source: event?.source ?? 'pointer',
        });
      },
      on: {
        keyDown: (event, { props, api }) => api.handleMarkKeyDown(props.value, event),
        hoverChange: (hovered, { props, api }) =>
          hovered ? api.setPreview(props.value) : api.clearPreviewFor(props.value),
        focus: ({ props, api }) => api.focusMark(props.value),
      },
    }),
    glyph: slot<RatingMarkSlotProps, RatingMarkPartState>({
      role: 'presentation',
      props: { value: 'number' },
      state: projectMarkState,
    }),
    caption: slot<BaseSlotProps, RatingRootPartState & { readonly highlighted: boolean }>({
      state: (s) => ({ ...projectRootState(s), highlighted: s.previewValue !== null }),
      attrs: (s) => ({
        'data-value': s.value === null ? 'unrated' : String(s.value),
        ...(s.previewValue !== null ? { 'data-preview': String(s.previewValue) } : {}),
      }),
    }),
    clear: slot<BaseSlotProps, RatingRootPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.showClear,
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.clearable ? 'Clear rating' : 'Set rating to zero',
        ...(s.disabled || s.readOnly || s.pending ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, event) => {
        api.clear({ reason: 'clear-press', source: event?.source ?? 'pointer' });
      },
    }),
    spinner: slot<BaseSlotProps, RatingRootPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectRootState,
    }),
  }),
  agent: { actions: ['setValue', 'clear', 'setPreview', 'stepBy'] },
});

type RatingPrimitiveInstance = ReturnType<typeof ratingPrimitive.create>;

/** Creates an external imperative controller for a `rating` instance. */
export function createRatingController(): RatingController {
  return createController<RatingApi>();
}

/** Renders a `rating` component into a GPUI `NativeElement` using the active skin. */
export function renderRating(
  context: KitRenderContext | undefined,
  options: RatingRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(ratingPrimitive, options, env, options.instance);
  const snapshot = instance.getState();
  const shared = {
    instance,
    context,
    tone: options.tone,
    density: options.density,
    size: options.size,
  };

  const markEls: Array<NativeElement | null> = [];
  for (let i = 1; i <= snapshot.max; i += 1) {
    const glyphPart = instance.part('glyph', { value: i });
    const glyphEl = renderPart({
      ...shared,
      part: glyphPart,
      styleOverride: {
        opacity: glyphPart.state.abovePreview
          ? env.tokens.opacity.muted
          : glyphPart.state.previewed || glyphPart.state.committed
            ? env.tokens.opacity.full
            : env.tokens.opacity.hover,
        transitions: [
          { property: 'opacity', duration: env.tokens.motion.tintMs, easing: 'ease-out' },
        ],
      },
      container: 'row',
      children: [glyphPart.state.committed ? '★' : '☆'],
    });
    markEls.push(
      renderPart({
        ...shared,
        part: instance.part('mark', { value: i }),
        container: 'row',
        focused: options.focusedIndex === i,
        children: [glyphEl],
      }),
    );
  }

  const marksEl = renderPart({
    ...shared,
    part: instance.part('marks'),
    container: 'row',
    children: markEls,
  });
  const captionText = (options.formatCaption ?? defaultRatingCaption)({
    value: snapshot.value,
    previewValue: snapshot.previewValue,
    max: snapshot.max,
  });
  const captionEl =
    options.showCaption !== false
      ? renderPart({ ...shared, part: instance.part('caption'), children: [captionText] })
      : null;
  const clearEl = renderPart({
    ...shared,
    part: instance.part('clear'),
    container: 'row',
    children: [options.clearLabel ?? (snapshot.clearable ? 'Clear' : '0')],
  });
  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip: options.tooltip,
    children: [marksEl, captionEl, clearEl, spinnerEl],
  });
  return rootEl ?? div().id(options.id);
}

function syncRatingFlags(options: RatingOptions) {
  return {
    max: normalizeMax(options.max),
    allowZero: options.allowZero === true,
    clearable: options.clearable === true,
    showClear: options.showClear === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    pending: options.pending === true,
    ariaLabel: options.ariaLabel ?? 'Rating',
  };
}

function computeSteppedScore(
  cur: number | null,
  delta: 1 | -1,
  s: RatingStoreState,
): number | null | undefined {
  if (delta === 1) return cur === null ? 1 : Math.min(s.max, cur + 1);
  if (cur === null) return s.allowZero ? 0 : 1;
  if (cur > 1) return cur - 1;
  if (cur === 1) return s.allowZero ? 0 : s.clearable ? null : undefined;
  return undefined;
}

function normalizeMax(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 5;
  return Math.max(1, Math.min(10, Math.round(raw)));
}

function normalizeScore(raw: number | null, max: number, allowZero: boolean): number | null {
  if (raw === null || !Number.isFinite(raw)) return null;
  return Math.max(allowZero ? 0 : 1, Math.min(max, Math.round(raw)));
}

function resolveActiveMarkStop(s: RatingStoreState): number {
  if (s.focusedKey !== null) {
    const parsed = Number.parseInt(s.focusedKey, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= s.max) return parsed;
  }
  return s.value !== null && s.value >= 1 && s.value <= s.max ? s.value : 1;
}

function resolveMarkDataState(committed: boolean, previewed: boolean, hasPreview: boolean): string {
  if (committed && previewed) return 'committed-preview';
  if (previewed) return 'preview';
  if (committed && hasPreview) return 'committed-above-preview';
  return committed ? 'committed' : 'empty';
}

function projectRootState(s: RatingStoreState): RatingRootPartState {
  return {
    value: s.value,
    previewValue: s.previewValue,
    max: s.max,
    disabled: s.disabled,
    readOnly: s.readOnly,
    pending: s.pending,
  };
}

function projectMarkState(
  s: RatingStoreState,
  ctx: { readonly props: RatingMarkSlotProps },
): RatingMarkPartState {
  const index = ctx.props.value;
  const committed = s.value !== null && index <= s.value;
  const previewed = s.previewValue !== null && index <= s.previewValue;
  return {
    index,
    committed,
    previewed,
    selected: committed,
    highlighted: previewed,
    active: s.previewValue === index,
    abovePreview: committed && s.previewValue !== null && index > s.previewValue,
    focused: s.focusedKey === String(index),
    disabled: s.disabled,
    readOnly: s.readOnly,
    pending: s.pending,
  };
}

function defaultRatingCaption(info: RatingCaptionInfo): string {
  if (info.previewValue !== null) return `${info.previewValue}/${info.max}`;
  return info.value === null ? 'Unrated' : `${info.value}/${info.max}`;
}
