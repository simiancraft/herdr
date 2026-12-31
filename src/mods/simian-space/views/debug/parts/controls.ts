/**
 * Pared-down navigation and context-relevant controls panel for the Debug screen.
 * Shows only the four active tabs (1..4) plus controls that actually drive the selected tab.
 */

import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { DebugAction, DebugScreenState } from '../../../model/body/debug-state.ts';
import { GENERATED_BIOME_PALETTES } from '../../../model/body/palettes.ts';
import {
  formatContextShare,
  formatTokenRate,
  GENERATED_BIOMES,
  GENERATED_CONTEXT_PRESETS,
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
  readonly onDispatch: (action: DebugAction, cx: Context) => void;
}

type ChipBuilder = (
  id: string,
  label: string,
  active: boolean,
  action: DebugAction,
  tip?: string,
) => NativeElement;

/** Renders the Debug screen tab switcher and only the controls relevant to the active tab. */
export function renderDebugControls(props: DebugControlsProps): NativeElement {
  const { t, state, onDispatch } = props;
  const chip: ChipBuilder = (id, label, active, action, tip) =>
    toggleChip(t, {
      id,
      label,
      active,
      compact: true,
      ...(tip !== undefined ? { tooltip: tip } : {}),
      onClick: (cx) => onDispatch(action, cx),
    });

  const itemZones: NativeElement[] = [renderSectionRow(props, chip)];

  if (state.section === 'live-sphere') {
    itemZones.push(renderSeedBiomeRow(props, chip, false));
  } else if (state.section === 'motion') {
    itemZones.push(renderSeedBiomeRow(props, chip, true));
    itemZones.push(renderContextRow(t, state, chip));
    itemZones.push(renderRateMoonsRow(t, state, chip));
  }

  return panel(t, {
    surface: 'dense',
    tone: 'neutral',
    padding: 'md',
    gap: 'compact',
    ...(state.showFps ? { paddingRight: FPS_HUD_CLEARANCE_PX } : {}),
    itemZones,
  });
}

function renderSectionRow(props: DebugControlsProps, chip: ChipBuilder): NativeElement {
  const { t, state, onDispatch } = props;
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
            id: 'debug-sec-svg-planet',
            label: '1. SVG planet',
            size: 'sm',
            selected: state.section === 'svg-planet',
            tooltip: 'Shipped SVG filter-graph planet at 256, 96, and 32 px beside computed bodies',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'svg-planet' }, cx),
          },
          {
            id: 'debug-sec-live-sphere',
            label: '2. Live sphere',
            size: 'sm',
            selected: state.section === 'live-sphere',
            tooltip:
              'Live LUT-projected textured sphere comparison technique with flat diffuse map',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'live-sphere' }, cx),
          },
          {
            id: 'debug-sec-motion',
            label: '3. Moons & Orbits',
            size: 'sm',
            selected: state.section === 'motion',
            tooltip: 'Host-stacked orbital ring layers, generated moons, and token-rate looks',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'motion' }, cx),
          },
          {
            id: 'debug-sec-stress',
            label: '4. Load test',
            size: 'sm',
            selected: state.section === 'stress',
            tooltip: '1 / 20 / 200 body load test with frame monitor and SVG planet benchmark slot',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'stress' }, cx),
          },
          {
            id: 'debug-sec-turning',
            label: '5. Turning',
            size: 'sm',
            selected: state.section === 'turning',
            tooltip:
              'True baked planet rotation with sliced baking and configurable pipeline depth',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'turning' }, cx),
          },
          {
            id: 'debug-sec-identities',
            label: '6. Identities',
            size: 'sm',
            selected: state.section === 'identities',
            tooltip: 'Compare agents and providers at 96 and 32 px',
            onSelect: (cx) => onDispatch({ type: 'set-section', section: 'identities' }, cx),
          },
        ],
      }),
    )
    .child(
      chip(
        'debug-toggle-fps',
        state.showFps ? 'FPS HUD: On' : 'FPS HUD: Off',
        state.showFps,
        { type: 'toggle-fps' },
        'Toggle native frame-rate monitor',
      ),
    );
}

function renderSeedBiomeRow(
  props: DebugControlsProps,
  chip: ChipBuilder,
  includeRings: boolean,
): NativeElement {
  const { t, state, onDispatch } = props;
  const { spec } = state;

  const items: NativeElement[] = [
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
  ];

  if (includeRings) {
    items.push(
      div().w(SPACE.s10),
      chip('debug-toggle-rings', spec.rings ? 'Rings: On' : 'Rings: Off', spec.rings, {
        type: 'toggle-rings',
      }),
    );
  }

  return controlRow(t, 'Seed', items);
}

function renderContextRow(t: UiTokens, state: DebugScreenState, chip: ChipBuilder): NativeElement {
  const { spec } = state;
  return controlRow(
    t,
    'Context',
    GENERATED_CONTEXT_PRESETS.map((c, idx) =>
      chip(`debug-ctx-${idx}`, formatContextShare(c), spec.contextShare === c, {
        type: 'set-context-share',
        contextShare: c,
      }),
    ),
  );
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
