/**
 * Behavioral unit tests for the Debug screen (`views/debug/index.ts`, `layout.ts`,
 * `parts/controls.ts`, `parts/showcase.ts`, `parts/orbit-stage.ts`, `parts/stress.ts`).
 */

import { describe, expect, test } from 'bun:test';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
} from '../../../../../src/mods/simian-space/model/body/debug-state.ts';
import {
  DEFAULT_GENERATED_BODY_SPEC,
  GENERATED_BODY_SIZES,
  GENERATED_MOON_PROFILES,
  type GeneratedBodyBundle,
  type GeneratedBodyPixelPaths,
  type GeneratedBodySizePx,
} from '../../../../../src/mods/simian-space/model/body/spec.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  measureRender,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  child(value: unknown): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { debugScreenLayout } = await importMod<{
  debugScreenLayout: (zones: Record<string, unknown>) => RecordedNode;
}>('views/debug/layout.ts');
const { renderDebugTab } = await importMod<{
  renderDebugTab: (props: Record<string, unknown>) => RecordedNode;
}>('views/debug/index.ts');
const { renderDebugShowcase } = await importMod<{
  renderDebugShowcase: (props: Record<string, unknown>) => RecordedNode;
}>('views/debug/parts/showcase.ts');
const { renderDebugOrbitStage } = await importMod<{
  renderDebugOrbitStage: (props: Record<string, unknown>) => RecordedNode;
}>('views/debug/parts/orbit-stage.ts');

const FAKE_CX = { stop_propagation: () => {} };

function makePixelSet(size: GeneratedBodySizePx): GeneratedBodyPixelPaths {
  return {
    surface: `data/simian-space/bodies/surf-test_${size}.png`,
    cumulus: `data/simian-space/bodies/cum-test_${size}.png`,
    overcast: `data/simian-space/bodies/over-test_${size}.png`,
    ringBack: `data/simian-space/bodies/rb-test_${size}.png`,
    ringFront: `data/simian-space/bodies/rf-test_${size}.png`,
    ringWidth: size,
    ringHeight: size,
  };
}

function makeBundle(): GeneratedBodyBundle {
  return {
    specKey: 'verdant_s42_0_r1',
    pixels: {
      16: makePixelSet(16),
      32: makePixelSet(32),
      96: makePixelSet(96),
      256: makePixelSet(256),
    },
    moons: GENERATED_MOON_PROFILES.map((profile) => ({
      id: profile.id,
      pixels: makePixelSet(32),
    })),
    timings: GENERATED_BODY_SIZES.map((size) => ({
      size,
      surfaceMs: 1.5,
      cloudMs: 0.9,
      ringMs: 0.2,
      writeMs: 0.3,
      totalBytes: size * 320,
    })),
    orbitSpinSvg: 'data/simian-space/bodies/orbit-spin.svg',
  };
}

function findNodes(
  root: RecordedNode,
  predicate: (node: RecordedNode) => boolean,
  out: RecordedNode[] = [],
): RecordedNode[] {
  if (predicate(root)) out.push(root);
  for (const child of root.childNodes) findNodes(child, predicate, out);
  return out;
}

describe('views/debug screen', () => {
  test('debugScreenLayout arranges zones in scroll area with optional error and FPS monitor zones', () => {
    const t = uiTokens();
    const withoutOptional = measureRender(() =>
      debugScreenLayout({
        t,
        headerZone: div().id('z-hdr').child('Header'),
        errorZone: null,
        controlsZone: div().id('z-ctrl').child('Controls'),
        contentZone: div().id('z-body').child('Body'),
        fpsMonitorZone: null,
      }),
    ).result;

    const scrollWithout = findById(withoutOptional, 'debug-screen-scroll') as RecordedNode;
    expect(scrollWithout).not.toBeNull();
    expect(scrollWithout.childNodes.map((c) => c.idName)).toEqual(['z-hdr', 'z-ctrl', 'z-body']);
    expect(withoutOptional.childNodes.length).toBe(1);

    const withOptional = measureRender(() =>
      debugScreenLayout({
        t,
        headerZone: div().id('z-hdr').child('Header'),
        errorZone: div().id('z-err').child('Error'),
        controlsZone: div().id('z-ctrl').child('Controls'),
        contentZone: div().id('z-body').child('Body'),
        fpsMonitorZone: div().id('z-fps').child('FPS'),
      }),
    ).result;

    const scrollWith = findById(withOptional, 'debug-screen-scroll') as RecordedNode;
    expect(scrollWith.childNodes.map((c) => c.idName)).toEqual([
      'z-hdr',
      'z-err',
      'z-ctrl',
      'z-body',
    ]);
    expect(findById(withOptional, 'z-fps')).not.toBeNull();
  });

  test('renderDebugTab switches sections, displays error alert, and dispatches controls including numericStepper', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const actions: DebugAction[] = [];
    const baseState: DebugScreenState = createInitialDebugState();

    const bodiesRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'bodies' },
        bundle,
        stressSurfacePaths: [],
        loading: false,
        error: 'PNG generation failed',
        encoderSummary: 'PNG encoder: stored',
        surfaceGenCount: 2,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => actions.push(action),
      }),
    ).result;

    const errorAlert = findById(bodiesRoot, 'debug-error-alert');
    expect(errorAlert).not.toBeNull();
    expect(collectText(errorAlert as RecordedNode)).toContain('PNG generation failed');
    expect(findById(bodiesRoot, 'debug-size-256')).not.toBeNull();
    expect(findById(bodiesRoot, 'debug-section-tabs')).not.toBeNull();
    expect(findById(bodiesRoot, 'debug-seed-stepper')).not.toBeNull();

    findById(bodiesRoot, 'debug-seed-dec')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-seed-inc')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-sec-motion')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-biome-ocean')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-ctx-0')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-model-0')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-rate-0')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-moons-3')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-toggle-rings')?.onClick?.({}, FAKE_CX);
    findById(bodiesRoot, 'debug-toggle-fps')?.onClick?.({}, FAKE_CX);

    expect(actions.map((a) => a.type)).toEqual([
      'step-seed',
      'step-seed',
      'set-section',
      'set-biome',
      'set-context-share',
      'set-model-size',
      'set-token-rate',
      'set-moon-count',
      'toggle-rings',
      'toggle-fps',
    ]);
    expect(actions[0]).toEqual({ type: 'step-seed', delta: -1 });
    expect(actions[1]).toEqual({ type: 'step-seed', delta: 1 });

    const motionRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'motion', moonCount: 3 },
        bundle,
        stressSurfacePaths: [],
        loading: false,
        error: null,
        encoderSummary: 'PNG encoder: stored',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    expect(findById(motionRoot, 'debug-error-alert')).toBeNull();
    expect(findById(motionRoot, 'debug-orbit-stage')).not.toBeNull();

    const stressActions: DebugAction[] = [];
    const stressRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'stress', stressCount: 20, stressPulse: true },
        bundle,
        stressSurfacePaths: [bundle.pixels[32].surface],
        loading: false,
        error: null,
        encoderSummary: 'PNG encoder: stored',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => stressActions.push(action),
      }),
    ).result;
    const grid = findById(stressRoot, 'debug-stress-grid') as RecordedNode;
    expect(grid).not.toBeNull();
    expect(grid.childNodes.length).toBe(20);

    findById(stressRoot, 'debug-stress-200')?.onClick?.({}, FAKE_CX);
    findById(stressRoot, 'debug-stress-pulse')?.onClick?.({}, FAKE_CX);
    expect(stressActions).toEqual([
      { type: 'set-stress-count', count: 200 },
      { type: 'toggle-stress-pulse' },
    ]);

    const pendingStressRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'stress', stressCount: 1, stressPulse: false },
        bundle: null,
        stressSurfacePaths: [],
        loading: true,
        error: null,
        encoderSummary: 'PNG encoder: stored',
        surfaceGenCount: 0,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    expect(collectText(pendingStressRoot)).toContain('Measuring real-host timings...');
  });

  test('renderDebugShowcase renders all four size cards and all five not-reported cards', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const root = measureRender(() =>
      renderDebugShowcase({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, rings: true },
        bundle,
        error: null,
      }),
    ).result;

    for (const size of GENERATED_BODY_SIZES) {
      const cardEl = findById(root, `debug-size-${size}`);
      expect(cardEl).not.toBeNull();
      expect(collectText(cardEl as RecordedNode).join(' ')).toContain(`${size} px`);
    }

    for (const id of [
      'debug-nr-baseline',
      'debug-nr-clear',
      'debug-nr-context',
      'debug-nr-model',
      'debug-nr-both',
    ]) {
      expect(findById(root, id)).not.toBeNull();
    }
  });

  test('renderDebugOrbitStage differentiates active spin, idle still, not-reported cues, and reducedMotion', () => {
    const t = uiTokens();
    const bundle = makeBundle();

    const active = measureRender(() =>
      renderDebugOrbitStage({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, tokenRate: 80 },
        moonCount: 2,
        bundle,
        error: null,
        reducedMotion: false,
      }),
    ).result;
    expect(collectText(active).join(' ')).toContain('native svg.spin period');
    const activeSpinSvgs = findNodes(
      active,
      (n) => n.kind === 'svg' && n.calls.some((c) => c.method === 'spin'),
    );
    expect(activeSpinSvgs.length).toBeGreaterThan(0);

    const activeReduced = measureRender(() =>
      renderDebugOrbitStage({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, tokenRate: 80 },
        moonCount: 2,
        bundle,
        error: null,
        reducedMotion: true,
      }),
    ).result;
    const reducedSpinSvgs = findNodes(
      activeReduced,
      (n) => n.kind === 'svg' && n.calls.some((c) => c.method === 'spin'),
    );
    expect(reducedSpinSvgs.length).toBe(0);

    const idle = measureRender(() =>
      renderDebugOrbitStage({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, tokenRate: 0 },
        moonCount: 2,
        bundle,
        error: null,
        reducedMotion: false,
      }),
    ).result;
    expect(collectText(idle).join(' ')).toContain('Idle 0 tok/s');

    const notReported = measureRender(() =>
      renderDebugOrbitStage({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, tokenRate: null },
        moonCount: 2,
        bundle,
        error: null,
        reducedMotion: false,
      }),
    ).result;
    const stage = findById(notReported, 'debug-orbit-stage') as RecordedNode;
    expect(collectText(notReported).join(' ')).toContain('Token rate: Not reported');
    expect(collectText(stage)).toContain('?');
    const dashedPaths = findNodes(
      stage,
      (n) => n.kind === 'paint_path' && (n.paintPathArg?.dashed.length ?? 0) > 0,
    );
    expect(dashedPaths.length).toBeGreaterThanOrEqual(2);
  });

  test('renderDebugTab Onion section renders cross-fading nested spheres, static idle mode, stress grid, and build timings', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const baseState = createInitialDebugState();
    const onionBundle = {
      key: 'onion_verdant_s42_96_n8_v2',
      size: 96 as const,
      frameCount: 8 as const,
      surfaceFrames: Array.from({ length: 8 }, (_, i) => `data/simian-space/bodies/osurf-${i}.png`),
      decalFrames: Array.from({ length: 8 }, (_, i) => `data/simian-space/bodies/odecal-${i}.png`),
      cumulusFrames: Array.from({ length: 8 }, (_, i) => `data/simian-space/bodies/ocum-${i}.png`),
      overcastFrames: Array.from(
        { length: 8 },
        (_, i) => `data/simian-space/bodies/oover-${i}.png`,
      ),
      measurement: {
        key: 'onion_verdant_s42_96_n8_v2',
        size: 96 as const,
        frameCount: 8 as const,
        surfaceMs: 420,
        decalMs: 45,
        cloudMs: 260,
        writeMs: 12,
        totalMs: 737,
        totalBytes: 215_000,
      },
    };
    const actions: DebugAction[] = [];

    const turningRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: {
          ...baseState,
          section: 'onion',
          onionSize: 96,
          onionFrameCount: 8,
          onionTickRateHz: 4,
          onionMotion: 'all',
          onionStressCount: 20,
          onionTick: 3,
          moonCount: 3,
        },
        bundle,
        stressSurfacePaths: [],
        onionBundle,
        onionStressBundle: onionBundle,
        onionMeasurements: [onionBundle.measurement],
        onionLoading: false,
        onionProgress: null,
        loading: false,
        error: null,
        encoderSummary: 'PNG encoder: host deflate',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => actions.push(action),
      }),
    ).result;

    expect(findById(turningRoot, 'debug-onion-stage')).not.toBeNull();
    expect(findById(turningRoot, 'onion-surf-a')).not.toBeNull();
    expect(findById(turningRoot, 'onion-surf-b')).not.toBeNull();
    expect(findById(turningRoot, 'onion-decal-a')).not.toBeNull();
    expect(findById(turningRoot, 'onion-cum-a')).not.toBeNull();
    const stressGrid = findById(turningRoot, 'debug-onion-stress-grid') as RecordedNode;
    expect(stressGrid).not.toBeNull();
    expect(stressGrid.childNodes.length).toBe(20);
    expect(collectText(turningRoot).join(' ')).toContain('96 px × 8f');

    findById(turningRoot, 'debug-onion-frames-24')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'debug-onion-rate-12')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'debug-onion-motion-stopped')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'debug-onion-layer-decal')?.onClick?.({}, FAKE_CX);
    expect(actions.map((a) => a.type)).toEqual([
      'set-onion-frames',
      'set-onion-rate',
      'set-onion-motion',
      'toggle-onion-layer',
    ]);

    const stoppedRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: {
          ...baseState,
          section: 'onion',
          onionSize: 96,
          onionFrameCount: 8,
          onionMotion: 'stopped',
          onionStressCount: 1,
        },
        bundle,
        stressSurfacePaths: [],
        onionBundle,
        onionStressBundle: null,
        onionMeasurements: [],
        onionLoading: false,
        onionProgress: null,
        loading: false,
        error: null,
        encoderSummary: 'PNG encoder: host deflate',
        surfaceGenCount: 1,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    expect(findById(stoppedRoot, 'onion-surf-static')).not.toBeNull();
    expect(findById(stoppedRoot, 'onion-surf-a')).toBeNull();
    expect(collectText(stoppedRoot).join(' ')).toContain('timer cancelled, 0 ticks/s');
  });
});
