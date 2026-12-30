/**
 * Hand controls panel for the Debug screen, built from `ui/toggle.ts` and `ui/tokens.ts`.
 */

import { h_flex, v_flex } from 'gpui-base';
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
import { toggleChip } from '../../../ui/toggle.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { FPS_HUD_CLEARANCE_PX } from '../layout.ts';

export interface DebugControlsProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly loading: boolean;
  readonly surfaceGenCount: number;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

function controlRow(t: UiTokens, title: string, items: NativeElement[]): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .flex_wrap()
    .child(
      div().w(78).text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child(title),
    )
    .children(items);
}

/** Renders the Debug screen section switcher and live body specification controls. */
export function renderDebugControls(props: DebugControlsProps): NativeElement {
  const { t, state, loading, surfaceGenCount, onDispatch } = props;
  const { spec } = state;

  const chip = (id: string, label: string, active: boolean, action: DebugAction, tip?: string) =>
    toggleChip(t, {
      id,
      label,
      active,
      compact: true,
      ...(tip !== undefined ? { tooltip: tip } : {}),
      onClick: (cx) => onDispatch(action, cx),
    });

  return v_flex()
    .gap(SPACE.s8)
    .p(SPACE.s12)
    .when(state.showFps, (el) => el.pr(FPS_HUD_CLEARANCE_PX))
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .flex_wrap()
        .child(
          chip(
            'debug-sec-bodies',
            '1. Bodies & Not Reported',
            state.section === 'bodies',
            { type: 'set-section', section: 'bodies' },
            'Computed-pixel bodies at 16, 32, 96, and 256 px plus missing-data states',
          ),
        )
        .child(
          chip(
            'debug-sec-motion',
            '2. Motion & Orbits',
            state.section === 'motion',
            { type: 'set-section', section: 'motion' },
            'Planet with generated moons on an occluded orbital ring and token-rate looks',
          ),
        )
        .child(
          chip(
            'debug-sec-stress',
            '3. Stress (1 / 20 / 200)',
            state.section === 'stress',
            { type: 'set-section', section: 'stress' },
            'Frame-rate benchmark and real-host generation timings',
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
        ),
    )
    .child(
      controlRow(t, 'Seed', [
        chip('debug-seed-dec', '-1', false, { type: 'step-seed', delta: -1 }),
        div()
          .px(SPACE.s4)
          .text_size(TEXT_SIZE.compact)
          .font_semibold()
          .text_color(t.text)
          .child(`#${spec.seed}`),
        chip('debug-seed-inc', '+1', false, { type: 'step-seed', delta: 1 }),
        ...GENERATED_SEED_PRESETS.map((s) =>
          chip(`debug-seed-${s}`, `${s}`, spec.seed === s, { type: 'set-seed', seed: s }),
        ),
        div().w(10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Biome:'),
        ...GENERATED_BIOMES.map((b) =>
          chip(`debug-biome-${b}`, GENERATED_BIOME_PALETTES[b].label, spec.biome === b, {
            type: 'set-biome',
            biome: b,
          }),
        ),
        div().w(10),
        chip('debug-toggle-rings', spec.rings ? 'Rings: On' : 'Rings: Off', spec.rings, {
          type: 'toggle-rings',
        }),
      ]),
    )
    .child(
      controlRow(t, 'Context', [
        ...GENERATED_CONTEXT_PRESETS.map((c, idx) =>
          chip(`debug-ctx-${idx}`, formatContextShare(c), spec.contextShare === c, {
            type: 'set-context-share',
            contextShare: c,
          }),
        ),
        div().w(10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Model:'),
        ...GENERATED_MODEL_SIZES.map((m, idx) =>
          chip(`debug-model-${idx}`, formatModelSize(m), spec.modelSize === m, {
            type: 'set-model-size',
            modelSize: m,
          }),
        ),
      ]),
    )
    .child(
      controlRow(t, 'Token rate', [
        ...GENERATED_TOKEN_RATES.map((rate, idx) =>
          chip(`debug-rate-${idx}`, formatTokenRate(rate), spec.tokenRate === rate, {
            type: 'set-token-rate',
            tokenRate: rate,
          }),
        ),
        div().w(10),
        div().text_size(TEXT_SIZE.caption).font_medium().text_color(t.textMuted).child('Moons:'),
        ...GENERATED_MOON_COUNTS.map((count) =>
          chip(`debug-moons-${count}`, `${count}`, state.moonCount === count, {
            type: 'set-moon-count',
            count,
          }),
        ),
      ]),
    );
}
