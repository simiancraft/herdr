/**
 * Chassis for the Debug screen: owns flat branching on `state.section` and wires
 * named zones into `debugScreenLayout`.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../model/body/debug-state.ts';
import { GENERATED_BIOME_PALETTES } from '../../model/body/palettes.ts';
import {
  formatContextShare,
  formatModelSize,
  formatTokenRate,
  type GeneratedBodyBundle,
} from '../../model/body/spec.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { debugScreenLayout } from './layout.ts';
import { renderDebugControls } from './parts/controls.ts';
import { renderDebugOrbitStage } from './parts/orbit-stage.ts';
import { renderDebugShowcase } from './parts/showcase.ts';
import { renderDebugStress } from './parts/stress.ts';

export interface DebugTabProps {
  readonly t: UiTokens;
  readonly state: DebugScreenState;
  readonly bundle: GeneratedBodyBundle | null;
  readonly stressSurfacePaths: readonly string[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly encoderSummary: string;
  readonly surfaceGenCount: number;
  readonly reducedMotion: boolean;
  readonly fpsMonitorZone: NativeElement | null;
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

/** Renders the Debug screen: computed-pixel bodies, moons on orbit, and stress benchmark. */
export function renderDebugTab(props: DebugTabProps): NativeElement {
  const {
    t,
    state,
    bundle,
    stressSurfacePaths,
    loading,
    error,
    encoderSummary,
    surfaceGenCount,
    reducedMotion,
    fpsMonitorZone,
    onDispatch,
  } = props;
  const { spec } = state;

  const headerZone = h_flex()
    .justify_between()
    .items_center()
    .gap(8)
    .flex_wrap()
    .when(fpsMonitorZone !== null, (el) => el.pr(185))
    .child(div().text_size(16).font_semibold().text_color(t.text).child('Body Renderer Debug'))
    .child(
      div()
        .text_size(11.5)
        .text_color(t.textMuted)
        .child(
          `seed #${spec.seed} · ${GENERATED_BIOME_PALETTES[spec.biome].label} · ctx ${formatContextShare(spec.contextShare)} · model ${formatModelSize(spec.modelSize)} · rate ${formatTokenRate(spec.tokenRate)} · rings ${spec.rings ? 'on' : 'off'}`,
        ),
    );

  const errorZone =
    error !== null
      ? div()
          .p(8)
          .bg(t.errorFill)
          .border(1)
          .border_color(t.error)
          .text_size(11.5)
          .text_color(t.text)
          .child(error)
      : null;

  const controlsZone = renderDebugControls({
    t,
    state,
    loading,
    encoderSummary,
    surfaceGenCount,
    onDispatch,
  });

  const contentZone =
    state.section === 'bodies'
      ? renderDebugShowcase({ t, spec, bundle, error })
      : state.section === 'motion'
        ? renderDebugOrbitStage({
            t,
            spec,
            moonCount: state.moonCount,
            bundle,
            error,
            reducedMotion,
          })
        : renderDebugStress({
            t,
            state,
            bundle,
            error,
            stressSurfacePaths,
            reducedMotion,
            onDispatch,
          });

  return debugScreenLayout({
    t,
    headerZone,
    errorZone,
    controlsZone,
    contentZone,
    fpsMonitorZone,
  });
}
