/**
 * Interactive controls panel for the Debug screen, composed from `panel`,
 * `tabs`, `numericStepper`, `toggleChip`, and `ui/tokens.ts`.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../../model/body/debug-state.ts';
import { GENERATED_BIOME_PALETTES } from '../../../model/body/palettes.ts';
import {
  formatContextShare,
  formatModelSize,
  formatTokenRate,
  GENERATED_BIOMES,
  GENERATED_CONTEXT_PRESETS,
  GENERATED_MODEL_SIZES,
  GENERATED_MOON_COUNTS,
  GENERATED_SEED_PRESETS,
  GENERATED_TOKEN_RATES,
} from '../../../model/body/spec.ts';
import { panel } from '../../../ui/panel.ts';
import { numericStepper } from '../../../ui/stepper.ts';
import { tabs } from '../../../ui/tabs.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { FPS_HUD_CLEARANCE_PX } from '../layout.ts';

const CONTROL_LABEL_W = 78;

export interface DebugControlsProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly loading: boolean;
  readonly encoderSummary: string;
  readonly surfaceGenCount: number;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

type ChipBuilder = (
  id: string,
  label: string,
  active: boolean,
  action: DebugAction,
  tip?: string,
) => NativeElement;

/** Renders the Debug screen section switcher and live body specification controls. */
export function renderDebugControls(props: DebugControlsProps): NativeElement {
  const { t, state, encoderSummary, onDispatch } = props;
  const chip: ChipBuilder = (id, label, active, action, tip) =>
    toggleChip(t, {
      id,
      label,
      active,
      compact: true,
      ...(tip !== undefined ? { tooltip: tip } : {}),
      onClick: (cx) => onDispatch(action, cx),
    });

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    ...(state.showFps ? { paddingRight: FPS_HUD_CLEARANCE_PX } : {}),
    itemZones: [
      renderSectionRow(props, chip),
      div()
        .id('debug-encoder-status')
        .text_size(TEXT_SIZE.tag)
        .text_color(t.textMuted)
        .child(encoderSummary),
      renderSeedBiomeRow(props, chip),
      renderContextModelRow(t, state, chip),
      renderRateMoonsRow(t, state, chip),
    ],
  });
}

function renderSectionRow(props: DebugControlsProps, chip: ChipBuilder): NativeElement {
  const { t, state, loading, surfaceGenCount, onDispatch } = props;
  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .flex_wrap()
    .child(
      tabs(t, {
        id: 'debug-section-tabs',
        fullWidth: false,
        wrap: true,
        items: [
          {
            id: 'debug-sec-bodies',
            label: '1. Bodies & Not Reported',
            size: 'sm',
            selected: state.section === 'bodies',
            tooltip: 'Computed-pixel bodies at 16, 32, 96, and 256 px plus missing-data states',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'bodies' }, cx),
          },
          {
            id: 'debug-sec-motion',
            label: '2. Motion & Orbits',
            size: 'sm',
            selected: state.section === 'motion',
            tooltip: 'Planet with generated moons on an occluded orbital ring and token-rate looks',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'motion' }, cx),
          },
          {
            id: 'debug-sec-stress',
            label: '3. Stress (1 / 20 / 200)',
            size: 'sm',
            selected: state.section === 'stress',
            tooltip: 'Frame-rate benchmark and real-host generation timings',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'stress' }, cx),
          },
        ],
      }),
    )
    .child(
      chip(
        'debug-sec-live-sphere',
        '5. Live sphere',
        state.section === 'live-sphere',
        { type: 'set-section', section: 'live-sphere' },
        'Live textured sphere drawn each frame from a mutable equirectangular diffuse map',
      ),
    )
    .child(
      chip(
        'debug-toggle-fps',
        state.showFps ? 'FPS HUD: On' : 'FPS HUD: Off',
        state.showFps,
        { type: 'toggle-fps' },
        'Toggle native frame-rate monitor',
      ),
    )
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(loading ? t.blocked : t.textDim)
        .child(
          loading
            ? 'Generating PNGs...'
            : `Ready · surface builds: ${surfaceGenCount} · live cloud/rate edits (0 regen): ${state.liveUpdatesWithoutRegen}`,
        ),
    );
}

function renderSeedBiomeRow(props: DebugControlsProps, chip: ChipBuilder): NativeElement {
  const { t, state, onDispatch } = props;
  const { spec } = state;

  return controlRow(t, 'Seed', [
    numericStepper(t, {
      id: 'debug-seed-stepper',
      decId: 'debug-seed-dec',
      incId: 'debug-seed-inc',
      valueId: 'debug-seed-value',
      valueLabel: `#${spec.seed}`,
      decrementLabel: '-1',
      incrementLabel: '+1',
      size: 'sm',
      tone: 'neutral',
      onDecrement: (cx) => onDispatch({ type: 'step-seed', delta: -1 }, cx),
      onIncrement: (cx) => onDispatch({ type: 'step-seed', delta: 1 }, cx),
    }),
    ...GENERATED_SEED_PRESETS.map((s) =>
      chip(`debug-seed-${s}`, `${s}`, spec.seed === s, { type: 'set-seed', seed: s }),
    ),
    div().w(SPACE.s10),
    div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Biome:'),
    ...GENERATED_BIOMES.map((b) =>
      chip(`debug-biome-${b}`, GENERATED_BIOME_PALETTES[b].label, spec.biome === b, {
        type: 'set-biome',
        biome: b,
      }),
    ),
    div().w(SPACE.s10),
    chip('debug-toggle-rings', spec.rings ? 'Rings: On' : 'Rings: Off', spec.rings, {
      type: 'toggle-rings',
    }),
  ]);
}

function renderContextModelRow(
  t: UiTokens,
  state: DebugScreenState,
  chip: ChipBuilder,
): NativeElement {
  const { spec } = state;
  return controlRow(t, 'Context', [
    ...GENERATED_CONTEXT_PRESETS.map((c, idx) =>
      chip(`debug-ctx-${idx}`, formatContextShare(c), spec.contextShare === c, {
        type: 'set-context-share',
        contextShare: c,
      }),
    ),
    div().w(SPACE.s10),
    div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Model:'),
    ...GENERATED_MODEL_SIZES.map((m, idx) =>
      chip(`debug-model-${idx}`, formatModelSize(m), spec.modelSize === m, {
        type: 'set-model-size',
        modelSize: m,
      }),
    ),
  ]);
}

function renderRateMoonsRow(
  t: UiTokens,
  state: DebugScreenState,
  chip: ChipBuilder,
): NativeElement {
  const { spec } = state;
  return controlRow(t, 'Token rate', [
    ...GENERATED_TOKEN_RATES.map((rate, idx) =>
      chip(`debug-rate-${idx}`, formatTokenRate(rate), spec.tokenRate === rate, {
        type: 'set-token-rate',
        tokenRate: rate,
      }),
    ),
    div().w(SPACE.s10),
    div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Moons:'),
    ...GENERATED_MOON_COUNTS.map((count) =>
      chip(`debug-moons-${count}`, `${count}`, state.moonCount === count, {
        type: 'set-moon-count',
        count,
      }),
    ),
  ]);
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
