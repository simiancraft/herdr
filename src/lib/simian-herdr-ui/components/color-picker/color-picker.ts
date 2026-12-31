/**
 * Headless in-window `color-picker` primitive and GPUI adapter renderer.
 *
 * Coordinates a live color swatch preview alongside an editable hex text value
 * (`renderInput`), interactive RGB or HSL channel sliders (`renderSlider`),
 * a roving-focus preset palette swatch strip (`createRovingFocus`), invalid hex
 * draft preservation without corrupting the last committed swatch, and an
 * explicit host capability note because OS screen eyedropping is unavailable.
 */

import type { InputState } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import { inputPrimitive, renderInput } from '../input/input.ts';
import { renderSlider, sliderPrimitive } from '../slider/slider.ts';

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}
export interface HslColor {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}
export type ColorChannelMode = 'rgb' | 'hsl';
export type ColorChannelKey = 'r' | 'g' | 'b' | 'h' | 's' | 'l';
export type ColorPickerChangeReason =
  'hex-input' | 'channel-slider' | 'preset-press' | 'preset-navigation' | 'reset' | 'imperative';

export interface ColorPickerSwatch {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}

interface PresetSwatchSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
}

interface ColorPickerPartState {
  readonly value: string;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface PresetSwatchPartState {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly focused: boolean;
}

interface ColorPickerStoreState {
  readonly value: string;
  readonly initialValue: string;
  readonly draft: string;
  readonly draftInvalid: boolean;
  readonly invalidMessage: string;
  readonly channelMode: ColorChannelMode;
  readonly ariaLabel: string;
  readonly presetsLabel: string;
  readonly hostNote: string;
  readonly hasPresets: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly focusedKey: string | null;
}

type ColorDispatch = ChangeDispatchOptions<ColorPickerChangeReason>;

interface ColorPickerApi {
  readonly roving: RovingFocusBehavior<ColorPickerStoreState, PresetSwatchSlotProps>;
  readonly getValue: () => string;
  readonly getDraft: () => string;
  readonly getRgb: () => RgbColor;
  readonly getHsl: () => HslColor;
  readonly isInvalid: () => boolean;
  readonly isPresetDisabled: (key: string, ownDisabled?: boolean) => boolean;
  readonly setValue: (next: string, details?: ColorDispatch) => boolean;
  readonly setHexDraft: (raw: string, source?: ChangeSource) => boolean;
  readonly commitHexDraft: (source?: ChangeSource) => boolean;
  readonly setChannel: (channel: ColorChannelKey, next: number, details?: ColorDispatch) => boolean;
  readonly selectPreset: (hex: string, details?: ColorDispatch) => boolean;
  readonly focusPreset: (key?: string) => string | null;
  readonly reset: () => boolean;
}

export type ColorPickerController = ControllerHandle<ColorPickerApi>;

interface ColorPickerOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly fallbackValue?: string | undefined;
  readonly defaultDraft?: string | undefined;
  readonly invalidMessage?: string | undefined;
  readonly channelMode?: ColorChannelMode | undefined;
  readonly ariaLabel?: string | undefined;
  readonly presetsLabel?: string | undefined;
  readonly hostNote?: string | undefined;
  readonly hasPresets?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<ColorPickerChangeReason>) => void)
    | undefined;
  readonly controller?: ColorPickerController | undefined;
}

interface ColorPickerRenderOptions
  extends Omit<ColorPickerOptions, 'id' | 'fallbackValue' | 'hasPresets' | 'strict'> {
  readonly id: string;
  readonly presets?: readonly ColorPickerSwatch[] | undefined;
  readonly showHexInput?: boolean | undefined;
  readonly valueLabel?: string | undefined;
  readonly showChannels?: boolean | undefined;
  readonly showPresets?: boolean | undefined;
  readonly showHostNote?: boolean | undefined;
  readonly trackWidthPx?: number | undefined;
  readonly inputState?: InputState | undefined;
  readonly footerZone?: NativeElement | null | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof colorPickerPrimitive.create> | undefined;
}

const DEFAULT_INVALID_MESSAGE = 'Enter a 6-digit hex color';
const DEFAULT_HOST_NOTE = 'In-window hex and channel picker; OS screen eyedropper unavailable';
const HEX_INPUT_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PRESET_PROPS = {
  id: 'string',
  value: 'string',
  label: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
} as const;

export const colorPickerPrimitive = definePrimitive({
  name: 'color-picker',
  options: {
    value: 'string',
    defaultValue: 'string',
    fallbackValue: 'string',
    defaultDraft: 'string',
    invalidMessage: 'string',
    channelMode: 'string',
    ariaLabel: 'string',
    presetsLabel: 'string',
    hostNote: 'string',
    hasPresets: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    onValueChange: 'callback',
    controller: 'value',
  },
  state: (opts: ColorPickerOptions): ColorPickerStoreState => {
    const fallback = normalizeHexOrFallback(opts.fallbackValue, formatHexRgb(56, 189, 248));
    const initialValue = normalizeHexOrFallback(opts.defaultValue, fallback);
    const value =
      opts.value !== undefined ? normalizeHexOrFallback(opts.value, initialValue) : initialValue;
    const draft = opts.defaultDraft ?? value;
    return {
      ...syncColorMeta(opts),
      value,
      initialValue,
      draft,
      draftInvalid: opts.defaultDraft !== undefined && parseHexColor(draft) === null,
      focusedKey: null,
    };
  },
  controlled: ['value'],
  sync: (opts: ColorPickerOptions, prev: ColorPickerStoreState): Partial<ColorPickerStoreState> => {
    const meta = syncColorMeta(opts);
    if (opts.value === undefined) return meta;
    const next = normalizeHexOrFallback(opts.value, prev.value);
    if (next === prev.value) return meta;
    const parsed = parseHexColor(prev.draft);
    const matches = parsed !== null && formatHexRgb(parsed.r, parsed.g, parsed.b) === next;
    return { ...meta, value: next, draftInvalid: false, ...(matches ? {} : { draft: next }) };
  },
  api: (ctx): ColorPickerApi => {
    const change = createChange(ctx);
    const isPresetDisabled = (key: string, own?: boolean): boolean =>
      own === true ||
      ctx.store.get().disabled ||
      ctx.partProps<PresetSwatchSlotProps>('presetSwatch', key)?.disabled === true;

    const commitColor = (hex: string, details: ColorDispatch, nextDraft = hex): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      if (hex === change.latest('value')) {
        ctx.store.set({ draft: nextDraft, draftInvalid: false });
        return false;
      }
      const ok = change('value', hex, details);
      if (ok) ctx.store.set({ draft: nextDraft, draftInvalid: false });
      return ok;
    };

    const selectPreset = (hex: string, details?: ColorDispatch): boolean => {
      const parsed = parseHexColor(hex);
      if (parsed === null) return false;
      const norm = formatHexRgb(parsed.r, parsed.g, parsed.b);
      const key = hexToSlotKey(norm);
      if (isPresetDisabled(key)) return false;
      const ok = commitColor(norm, details ?? { reason: 'preset-press', source: 'pointer' });
      if (ok || ctx.store.get().value === norm) roving.handleItemFocus(key);
      return ok;
    };

    const roving = createRovingFocus<
      ColorPickerOptions,
      ColorPickerStoreState,
      PresetSwatchSlotProps
    >(ctx, {
      slot: 'presetSwatch',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => 'both',
      loop: () => true,
      disabled: ({ key, props }) => isPresetDisabled(key, props.disabled),
      preferred: ({ props }) => ctx.store.get().value === props.value,
      onFocusMove: (nextKey) => {
        if (ctx.store.get().readOnly) return;
        const target = ctx.partProps<PresetSwatchSlotProps>('presetSwatch', nextKey);
        if (target !== undefined) {
          selectPreset(target.value, { reason: 'preset-navigation', source: 'keyboard' });
        }
      },
    });

    return {
      roving,
      getValue: () => change.latest('value'),
      getDraft: () => ctx.store.get().draft,
      getRgb: () => parseHexColor(change.latest('value')) ?? { r: 0, g: 0, b: 0 },
      getHsl: () => {
        const rgb = parseHexColor(change.latest('value')) ?? { r: 0, g: 0, b: 0 };
        return rgbToHsl(rgb.r, rgb.g, rgb.b);
      },
      isInvalid: () => ctx.store.get().draftInvalid,
      isPresetDisabled,
      setValue: (next, details) => {
        const parsed = parseHexColor(next);
        return parsed === null
          ? false
          : commitColor(
              formatHexRgb(parsed.r, parsed.g, parsed.b),
              details ?? { reason: 'imperative', source: 'programmatic' },
            );
      },
      setHexDraft: (raw, source = 'keyboard') => {
        const s = ctx.store.get();
        if (s.disabled || s.readOnly) return false;
        const parsed = parseHexColor(raw);
        if (parsed === null) {
          ctx.store.set({ draft: raw, draftInvalid: true });
          return false;
        }
        const norm = formatHexRgb(parsed.r, parsed.g, parsed.b);
        const prev = change.latest('value');
        if (norm === prev) {
          ctx.store.set({ draft: raw, draftInvalid: false });
          return false;
        }
        const ok = change('value', norm, { reason: 'hex-input', source });
        ctx.store.set({ draft: ok ? raw : prev, draftInvalid: false });
        return ok;
      },
      commitHexDraft: (source = 'keyboard') => {
        const s = ctx.store.get();
        if (s.disabled || s.readOnly) return false;
        const parsed = parseHexColor(s.draft);
        if (parsed === null) {
          ctx.store.set({ draftInvalid: true });
          return false;
        }
        const norm = formatHexRgb(parsed.r, parsed.g, parsed.b);
        commitColor(norm, { reason: 'hex-input', source }, norm);
        return true;
      },
      setChannel: (channel, next, details) => {
        const s = ctx.store.get();
        if (s.disabled || s.readOnly || !Number.isFinite(next)) return false;
        const rgb = parseHexColor(change.latest('value')) ?? { r: 0, g: 0, b: 0 };
        return commitColor(
          applyChannelUpdate(rgb, channel, next),
          details ?? { reason: 'channel-slider', source: 'pointer' },
        );
      },
      selectPreset,
      focusPreset: (key) => roving.focus(key),
      reset: () =>
        ctx.isControlled('value')
          ? false
          : commitColor(ctx.store.get().initialValue, { reason: 'reset', source: 'programmatic' }),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-value': s.value,
        ...(s.draftInvalid ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    previewRow: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    swatch: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'img',
      state: projectRootState,
      attrs: (s) => ({ 'aria-label': `Selected color ${s.value}`, 'data-color': s.value }),
    }),
    readoutCol: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    hexField: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    metaReadout: slot<BaseSlotProps, ColorPickerPartState>({
      state: projectRootState,
      attrs: (s) => ({ 'data-value': s.value }),
    }),
    channels: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.channelMode === 'hsl' ? 'HSL color channels' : 'RGB color channels',
      }),
    }),
    presets: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'radiogroup',
      present: (s) => s.hasPresets,
      keys: { none: 'Handled on focused roving preset swatches' },
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.presetsLabel,
        'aria-orientation': 'horizontal',
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
      }),
    }),
    presetSwatch: slot<PresetSwatchSlotProps, PresetSwatchPartState>({
      role: 'radio',
      focus: 'roving',
      props: PRESET_PROPS,
      keys: ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'],
      state: projectPresetState,
      attrs: (s, { key, props, api }) => {
        const checked = s.value === props.value;
        const disabled = api.isPresetDisabled(key, props.disabled);
        return {
          tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
          'aria-label': `${props.label} (${props.value})`,
          'aria-checked': checked ? 'true' : 'false',
          ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
          ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
          ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
          'data-state': checked ? 'checked' : 'unchecked',
          'data-color': props.value,
        };
      },
      on: {
        keyDown: (ev, { key, props, api }) => {
          if (!api.isPresetDisabled(key, props.disabled)) api.roving.handleKeyDown(key, ev);
        },
        focus: ({ key, props, api }) => {
          if (!api.isPresetDisabled(key, props.disabled)) api.roving.handleItemFocus(key);
        },
      },
      press: ({ key, props, api }, ev) => {
        if (!api.isPresetDisabled(key, props.disabled)) {
          api.selectPreset(props.value, { reason: 'preset-press', source: ev?.source });
        }
      },
    }),
    error: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'alert',
      present: (s) => s.draftInvalid,
      state: projectRootState,
      attrs: () => ({ 'aria-live': 'assertive', 'data-invalid': '' }),
    }),
    hostNote: slot<BaseSlotProps, ColorPickerPartState>({
      role: 'note',
      present: (s) => s.hostNote.length > 0,
      state: projectRootState,
    }),
  }),
  agent: {
    actions: [
      'setValue',
      'setHexDraft',
      'commitHexDraft',
      'setChannel',
      'selectPreset',
      'focusPreset',
      'reset',
    ],
  },
});

type PartExtra = Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'tone' | 'density'>;

/** Creates an external imperative controller for a `color-picker` instance. */
export function createColorPickerController(): ColorPickerController {
  return createController<ColorPickerApi>();
}

/** Parses a 3-digit or 6-digit hex color string into RGB channels, or `null` when invalid. */
export function parseHexColor(raw: string): RgbColor | null {
  const match = HEX_INPUT_PATTERN.exec(raw.trim());
  const d = match?.[1];
  if (d === undefined) return null;
  if (d.length === 3) {
    return {
      r: Number.parseInt(`${d[0]}${d[0]}`, 16),
      g: Number.parseInt(`${d[1]}${d[1]}`, 16),
      b: Number.parseInt(`${d[2]}${d[2]}`, 16),
    };
  }
  return {
    r: Number.parseInt(d.slice(0, 2), 16),
    g: Number.parseInt(d.slice(2, 4), 16),
    b: Number.parseInt(d.slice(4, 6), 16),
  };
}

/** Formats integer RGB channels (clamped to 0..255) into an uppercase 6-digit hex string. */
export function formatHexRgb(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/** Converts RGB channels (0..255) to rounded HSL (`h`: 0..359, `s`: 0..100, `l`: 0..100). */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const [rn, gn, bn] = [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = delta / (1 - Math.abs(2 * l - 1));
  const hue =
    max === rn
      ? ((gn - bn) / delta) % 6
      : max === gn
        ? (bn - rn) / delta + 2
        : (rn - gn) / delta + 4;
  return {
    h: ((Math.round(hue * 60) % 360) + 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/** Converts HSL (`h`: degrees, `s`: 0..100, `l`: 0..100) into integer RGB channels (0..255). */
export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = Number.isFinite(h) ? ((h % 360) + 360) % 360 : 0;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r1, g1, b1] =
    hn < 60
      ? [c, x, 0]
      : hn < 120
        ? [x, c, 0]
        : hn < 180
          ? [0, c, x]
          : hn < 240
            ? [0, x, c]
            : hn < 300
              ? [x, 0, c]
              : [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/** Renders an in-window `color-picker` component into a GPUI `NativeElement`. */
export function renderColorPicker(
  context: KitRenderContext | undefined,
  options: ColorPickerRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    presets: explicitPresets,
    showHexInput,
    valueLabel,
    showChannels,
    showPresets,
    showHostNote,
    trackWidthPx,
    inputState,
    footerZone,
    tooltip,
    tone,
    density,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const resolvedPresets =
    showPresets === false
      ? []
      : normalizePresets(explicitPresets ?? buildDefaultTokenPresets(env.tokens));
  const instance = mountPrimitive(
    colorPickerPrimitive,
    {
      ...primOpts,
      fallbackValue: env.tokens.colors.accent,
      hasPresets: resolvedPresets.length > 0,
      hostNote: showHostNote === false ? '' : (primOpts.hostNote ?? DEFAULT_HOST_NOTE),
    },
    env,
    explicitInstance,
  );
  const presetProps: PresetSwatchSlotProps[] = resolvedPresets.map((p, idx) => ({
    id: hexToSlotKey(p.value),
    value: p.value,
    label: p.label,
    disabled: p.disabled,
    posInSet: idx + 1,
    setSize: resolvedPresets.length,
  }));
  for (const props of presetProps) instance.part('presetSwatch', props);

  const s = instance.getState();
  const rgb = instance.api.getRgb();
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const partEl = (part: RenderPartOptions['part'], extra?: PartExtra) =>
    renderPart({ instance, context, tone, density, part, ...extra });

  const hexOpts = {
    id: `${options.id}-hex`,
    ariaLabel: `${s.ariaLabel} hex value`,
    ariaDescribedBy: s.draftInvalid ? `${options.id}-error` : undefined,
    defaultValue: s.draft,
    placeholder: '#RRGGBB',
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.draftInvalid,
    density,
    tone,
    inputState,
    onValueChange: (next: string, details: { source: ChangeSource; cancel: () => void }) => {
      instance.api.setHexDraft(next, details.source);
      if (instance.getState().draft !== next) details.cancel();
    },
    onSubmit: () => {
      instance.api.commitHexDraft('keyboard');
      const canonical = instance.getState().draft;
      if (hexInst.getState().value !== canonical) {
        hexInst.store.set({
          value: canonical,
          selectionStart: canonical.length,
          selectionEnd: canonical.length,
        });
      }
    },
  };
  const hexInst = env.host ? env.host.use(inputPrimitive, hexOpts) : inputPrimitive.create(hexOpts);
  if (hexInst.getState().value !== s.draft) {
    hexInst.store.set({
      value: s.draft,
      selectionStart: s.draft.length,
      selectionEnd: s.draft.length,
    });
  }

  const previewRowEl = partEl(instance.part('previewRow'), {
    container: 'row',
    children: [
      partEl(instance.part('swatch'), { styleOverride: { bg: s.value as Color } }),
      partEl(instance.part('readoutCol'), {
        container: 'column',
        children: [
          showHexInput !== false
            ? partEl(instance.part('hexField'), {
                container: 'column',
                children: [renderInput(context, { ...hexOpts, instance: hexInst })],
              })
            : valueLabel
              ? partEl(instance.part('metaReadout'), { children: [valueLabel] })
              : null,
          partEl(instance.part('metaReadout'), {
            children: [`RGB(${rgb.r}, ${rgb.g}, ${rgb.b}) · HSL(${hsl.h}°, ${hsl.s}%, ${hsl.l}%)`],
          }),
        ],
      }),
    ],
  });

  const trackW = trackWidthPx ?? env.tokens.space.s32 * 4;
  const channelsEl =
    showChannels !== false
      ? partEl(instance.part('channels'), {
          container: 'column',
          children: buildChannelSpecs(s.channelMode, rgb, hsl).map((ch) => {
            const sliderOpts = {
              id: `${options.id}-channel-${ch.key}`,
              label: ch.label,
              ariaLabel: ch.ariaLabel,
              defaultValue: ch.value,
              min: 0,
              max: ch.max,
              step: 1,
              largeStep: ch.largeStep,
              formatValue: ch.formatValue,
              trackWidthPx: trackW,
              disabled: s.disabled,
              readOnly: s.readOnly,
              density,
              tone: ch.tone,
              onValueChange: (
                nextVal: number,
                details: { source: ChangeSource; cancel: () => void },
              ) => {
                if (
                  !instance.api.setChannel(ch.key, nextVal, {
                    reason: 'channel-slider',
                    source: details.source,
                  })
                ) {
                  details.cancel();
                }
              },
            };
            const sliderInst = env.host
              ? env.host.use(sliderPrimitive, sliderOpts)
              : sliderPrimitive.create(sliderOpts);
            if (sliderInst.getState().value !== ch.value) sliderInst.store.set({ value: ch.value });
            return renderSlider(context, { ...sliderOpts, instance: sliderInst });
          }),
        })
      : null;

  const presetsEl = partEl(instance.part('presets'), {
    container: 'row',
    children: presetProps.map((props) =>
      partEl(instance.part('presetSwatch', props), {
        container: 'row',
        notifyOnActivation: true,
        tooltip: `${props.label} (${props.value})`,
        styleOverride: { bg: props.value as Color },
      }),
    ),
  });

  return (
    partEl(instance.part('root'), {
      container: 'column',
      tooltip,
      children: [
        previewRowEl,
        partEl(instance.part('error'), { children: s.draftInvalid ? [s.invalidMessage] : [] }),
        channelsEl,
        presetsEl,
        partEl(instance.part('hostNote'), { children: s.hostNote.length > 0 ? [s.hostNote] : [] }),
        footerZone,
      ],
    }) ?? div().id(options.id)
  );
}

function syncColorMeta(o: ColorPickerOptions) {
  return {
    invalidMessage: o.invalidMessage ?? DEFAULT_INVALID_MESSAGE,
    channelMode: (o.channelMode === 'hsl' ? 'hsl' : 'rgb') as ColorChannelMode,
    ariaLabel: o.ariaLabel ?? 'Color picker',
    presetsLabel: o.presetsLabel ?? 'Color presets',
    hostNote: o.hostNote ?? DEFAULT_HOST_NOTE,
    hasPresets: o.hasPresets !== false,
    disabled: o.disabled === true,
    readOnly: o.readOnly === true,
  };
}

function projectRootState(s: ColorPickerStoreState): ColorPickerPartState {
  return { value: s.value, invalid: s.draftInvalid, disabled: s.disabled, readOnly: s.readOnly };
}

function projectPresetState(
  s: ColorPickerStoreState,
  ctx: {
    readonly key: string;
    readonly props: PresetSwatchSlotProps;
    readonly api: ColorPickerApi;
  },
): PresetSwatchPartState {
  return {
    checked: s.value === ctx.props.value,
    disabled: ctx.api.isPresetDisabled(ctx.key, ctx.props.disabled),
    readOnly: s.readOnly,
    focused: s.focusedKey === ctx.key,
  };
}

function buildDefaultTokenPresets(tokens: KitTokens): readonly ColorPickerSwatch[] {
  const c = tokens.colors;
  return [
    { value: c.accent, label: 'Accent' },
    { value: c.series1, label: 'Series 1' },
    { value: c.series2, label: 'Series 2' },
    { value: c.series3, label: 'Series 3' },
    { value: c.series4, label: 'Series 4' },
    { value: c.series5, label: 'Series 5' },
    { value: c.series6, label: 'Series 6' },
    { value: c.success, label: 'Success' },
    { value: c.warning, label: 'Warning' },
    { value: c.danger, label: 'Danger' },
  ];
}

function normalizePresets(raw: readonly ColorPickerSwatch[]): ColorPickerSwatch[] {
  const seen = new Set<string>();
  const out: ColorPickerSwatch[] = [];
  for (const item of raw) {
    const parsed = parseHexColor(item.value);
    if (parsed === null) continue;
    const hex = formatHexRgb(parsed.r, parsed.g, parsed.b);
    if (seen.has(hex)) continue;
    seen.add(hex);
    out.push({ value: hex, label: item.label, disabled: item.disabled });
  }
  return out;
}

function buildChannelSpecs(mode: ColorChannelMode, rgb: RgbColor, hsl: HslColor) {
  if (mode === 'hsl') {
    return [
      {
        key: 'h' as ColorChannelKey,
        label: 'H',
        ariaLabel: 'Hue channel',
        value: hsl.h,
        max: 359,
        largeStep: 15,
        tone: 'accent' as KitTone,
        formatValue: (v: number) => `${v}°`,
      },
      {
        key: 's' as ColorChannelKey,
        label: 'S',
        ariaLabel: 'Saturation channel',
        value: hsl.s,
        max: 100,
        largeStep: 10,
        tone: 'accent' as KitTone,
        formatValue: (v: number) => `${v}%`,
      },
      {
        key: 'l' as ColorChannelKey,
        label: 'L',
        ariaLabel: 'Lightness channel',
        value: hsl.l,
        max: 100,
        largeStep: 10,
        tone: 'neutral' as KitTone,
        formatValue: (v: number) => `${v}%`,
      },
    ];
  }
  return [
    {
      key: 'r' as ColorChannelKey,
      label: 'R',
      ariaLabel: 'Red channel',
      value: rgb.r,
      max: 255,
      largeStep: 16,
      tone: 'danger' as KitTone,
      formatValue: undefined,
    },
    {
      key: 'g' as ColorChannelKey,
      label: 'G',
      ariaLabel: 'Green channel',
      value: rgb.g,
      max: 255,
      largeStep: 16,
      tone: 'success' as KitTone,
      formatValue: undefined,
    },
    {
      key: 'b' as ColorChannelKey,
      label: 'B',
      ariaLabel: 'Blue channel',
      value: rgb.b,
      max: 255,
      largeStep: 16,
      tone: 'info' as KitTone,
      formatValue: undefined,
    },
  ];
}

function applyChannelUpdate(rgb: RgbColor, ch: ColorChannelKey, next: number): string {
  if (ch === 'r') return formatHexRgb(next, rgb.g, rgb.b);
  if (ch === 'g') return formatHexRgb(rgb.r, next, rgb.b);
  if (ch === 'b') return formatHexRgb(rgb.r, rgb.g, next);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const conv = hslToRgb(
    ch === 'h' ? clamp(next, 0, 359) : hsl.h,
    ch === 's' ? clamp(next, 0, 100) : hsl.s,
    ch === 'l' ? clamp(next, 0, 100) : hsl.l,
  );
  return formatHexRgb(conv.r, conv.g, conv.b);
}

function normalizeHexOrFallback(candidate: string | undefined, fallback: string): string {
  if (candidate === undefined) return fallback;
  const parsed = parseHexColor(candidate);
  return parsed !== null ? formatHexRgb(parsed.r, parsed.g, parsed.b) : fallback;
}

function hexToSlotKey(hex: string): string {
  return hex.startsWith('#') ? hex.slice(1) : hex;
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function toHexByte(v: number): string {
  return Math.round(clamp(v, 0, 255))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
}
