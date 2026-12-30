/**
 * Controls panel for the Onion nested-sphere section of the Debug screen.
 * Composed from `panel`, `toggleChip`, `dot`, and `ui/tokens.ts`.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import {
  DEBUG_STRESS_COUNTS,
  type DebugAction,
  type DebugScreenState,
} from '../../../model/body/debug-state.ts';
import {
  ONION_FRAME_COUNTS,
  ONION_SIZES,
  ONION_TICK_RATES,
  type OnionMotionMode,
} from '../../../model/body/spec.ts';
import { dot } from '../../../ui/dot.ts';
import { panel } from '../../../ui/panel.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const CONTROL_LABEL_W = 84;

export interface OnionControlsProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly onionLoading: boolean;
  readonly onionProgress: string | null;
  readonly reducedMotion: boolean;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

const MOTION_MODES: readonly { readonly mode: OnionMotionMode; readonly label: string }[] = [
  { mode: 'all', label: 'All turning' },
  { mode: 'moons-only', label: 'Moons only' },
  { mode: 'stopped', label: 'Stopped (idle)' },
];

const LAYER_TOGGLES: readonly {
  readonly key: 'surface' | 'decal' | 'clouds' | 'moons';
  readonly label: string;
}[] = [
  { key: 'surface', label: 'Surface' },
  { key: 'decal', label: 'Decal' },
  { key: 'clouds', label: 'Clouds' },
  { key: 'moons', label: 'Moons' },
];

/** Renders controls for Onion frame count, tick rate, preview size, layers, motion, and stress count. */
export function renderOnionControls(props: OnionControlsProps): NativeElement {
  const { t, state, onionLoading, onionProgress, reducedMotion, onDispatch } = props;

  const chip = (id: string, label: string, active: boolean, action: DebugAction, tip?: string) =>
    toggleChip(t, {
      id,
      label,
      active,
      compact: true,
      ...(tip !== undefined ? { tooltip: tip } : {}),
      onClick: (cx) => onDispatch(action, cx),
    });

  const isTurning = state.onionMotion !== 'stopped' && !reducedMotion;
  const stepMs = Math.round(1000 / state.onionTickRateHz);
  const statusText = onionLoading
    ? (onionProgress ?? 'Building rotation frames...')
    : reducedMotion
      ? 'Reduced motion active (timer stopped, 0 ticks/s)'
      : state.onionMotion === 'stopped'
        ? 'Stopped (timer cancelled, 0 ticks/s, idle bodies cost nothing)'
        : state.onionMotion === 'moons-only'
          ? `Moons turning @ ${state.onionTickRateHz} Hz (surface static, tick #${state.onionTick})`
          : `All turning @ ${state.onionTickRateHz} Hz (${stepMs} ms native cross-fade, tick #${state.onionTick})`;

  const layerActive = (key: 'surface' | 'decal' | 'clouds' | 'moons'): boolean => {
    if (key === 'surface') return state.onionShowSurface;
    if (key === 'decal') return state.onionShowDecal;
    if (key === 'clouds') return state.onionShowClouds;
    return state.onionShowMoons;
  };

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    itemZones: [
      h_flex()
        .items_center()
        .gap(SPACE.s8)
        .flex_wrap()
        .child(dot(t, { tone: onionLoading ? 'warning' : isTurning ? 'success' : 'idle' }))
        .child(
          div()
            .id('debug-onion-status')
            .text_size(TEXT_SIZE.caption)
            .text_color(onionLoading ? t.blocked : isTurning ? t.text : t.textDim)
            .child(statusText),
        ),
      controlRow(t, 'Frame set', [
        ...ONION_FRAME_COUNTS.map((count) =>
          chip(`debug-onion-frames-${count}`, `${count} frames`, state.onionFrameCount === count, {
            type: 'set-onion-frames',
            frameCount: count,
          }),
        ),
        div().w(SPACE.s10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Size:'),
        ...ONION_SIZES.map((size) =>
          chip(`debug-onion-size-${size}`, `${size} px`, state.onionSize === size, {
            type: 'set-onion-size',
            size,
          }),
        ),
      ]),
      controlRow(t, 'Tick rate', [
        ...ONION_TICK_RATES.map((rate) =>
          chip(`debug-onion-rate-${rate}`, `${rate} Hz`, state.onionTickRateHz === rate, {
            type: 'set-onion-rate',
            tickRateHz: rate,
          }),
        ),
        div().w(SPACE.s10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Motion:'),
        ...MOTION_MODES.map(({ mode, label }) =>
          chip(`debug-onion-motion-${mode}`, label, state.onionMotion === mode, {
            type: 'set-onion-motion',
            mode,
          }),
        ),
      ]),
      controlRow(t, 'Layers', [
        ...LAYER_TOGGLES.map(({ key, label }) =>
          chip(`debug-onion-layer-${key}`, label, layerActive(key), {
            type: 'toggle-onion-layer',
            layer: key,
          }),
        ),
        div().w(SPACE.s10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Bodies:'),
        ...DEBUG_STRESS_COUNTS.map((count) =>
          chip(
            `debug-onion-stress-${count}`,
            `${count} ${count === 1 ? 'body' : 'bodies'}`,
            state.onionStressCount === count,
            { type: 'set-onion-stress-count', count },
          ),
        ),
      ]),
    ],
  });
}

function controlRow(t: UiTokens, title: string, items: NativeElement[]): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .flex_wrap()
    .child(
      div()
        .w(CONTROL_LABEL_W)
        .text_size(TEXT_SIZE.caption)
        .font_medium()
        .text_color(t.textMuted)
        .child(title),
    )
    .children(items);
}
