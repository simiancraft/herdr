/**
 * Behavioral unit tests for the Debug screen (`views/debug/index.ts`, `layout.ts`,
 * `parts/controls.ts`, `parts/svg-planet.ts`, `parts/orbit-stage.ts`, `parts/stress.ts`).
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
import type {
  SvgPlanetAssetEntry,
  SvgPlanetLoadTestResult,
  SvgPlanetSizePx,
} from '../../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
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
const { renderDebugSvgPlanet } = await importMod<{
  renderDebugSvgPlanet: (props: Record<string, unknown>) => RecordedNode;
}>('views/debug/parts/svg-planet.ts');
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

function makeSvgPlanets(): Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> {
  return {
    256: {
      key: 'pelagos-v1',
      label: 'Pelagos',
      size: 256,
      path: 'data/simian-space/planets/pelagos-v1-256.svg',
      generateMs: 1.2,
      bytes: 10840,
      written: true,
    },
    96: {
      key: 'pelagos-v1',
      label: 'Pelagos',
      size: 96,
      path: 'data/simian-space/planets/pelagos-v1-96.svg',
      generateMs: 1.0,
      bytes: 10838,
      written: true,
    },
    32: {
      key: 'pelagos-v1',
      label: 'Pelagos',
      size: 32,
      path: 'data/simian-space/planets/pelagos-v1-32.svg',
      generateMs: 0.9,
      bytes: 10838,
      written: true,
    },
  };
}

function makeSvgLoadTest(count: number): SvgPlanetLoadTestResult {
  const entry = makeSvgPlanets()[32];
  return {
    size: 32,
    entries: Array.from({ length: count }, () => entry),
    fileCount: 1,
    totalBytes: entry.bytes,
    totalGenerateMs: entry.generateMs,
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

  test('renderDebugTab switches sections, shows only context-relevant controls, and removes encoder banner', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const baseState: DebugScreenState = createInitialDebugState();

    const svgRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'svg-planet' },
        bundle,
        stressSurfacePaths: [],
        error: 'PNG generation failed',
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;

    const errorAlert = findById(svgRoot, 'debug-error-alert');
    expect(errorAlert).not.toBeNull();
    expect(collectText(errorAlert as RecordedNode)).toContain('PNG generation failed');
    expect(findById(svgRoot, 'debug-encoder-status')).toBeNull();
    expect(findById(svgRoot, 'debug-svg-planet-256')).not.toBeNull();
    expect(findById(svgRoot, 'debug-section-tabs')).not.toBeNull();
    expect(findById(svgRoot, 'debug-seed-stepper')).toBeNull();

    const tabText = collectText(findById(svgRoot, 'debug-section-tabs') as RecordedNode).join(' ');
    expect(tabText).toContain('1. SVG planet');
    expect(tabText).toContain('2. Live sphere');
    expect(tabText).toContain('3. Moons & Orbits');
    expect(tabText).toContain('4. Load test');

    const actions: DebugAction[] = [];
    const motionRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'motion', moonCount: 3 },
        bundle,
        stressSurfacePaths: [],
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => actions.push(action),
      }),
    ).result;
    expect(findById(motionRoot, 'debug-error-alert')).toBeNull();
    expect(findById(motionRoot, 'debug-orbit-stage')).not.toBeNull();
    expect(findById(motionRoot, 'debug-seed-stepper')).not.toBeNull();

    findById(motionRoot, 'debug-seed-dec')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-seed-inc')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-sec-svg-planet')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-biome-ocean')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-ctx-0')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-rate-0')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-moons-3')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-toggle-rings')?.onClick?.({}, FAKE_CX);
    findById(motionRoot, 'debug-toggle-fps')?.onClick?.({}, FAKE_CX);

    expect(actions.map((a) => a.type)).toEqual([
      'step-seed',
      'step-seed',
      'set-section',
      'set-biome',
      'set-context-share',
      'set-token-rate',
      'set-moon-count',
      'toggle-rings',
      'toggle-fps',
    ]);
    expect(actions[0]).toEqual({ type: 'step-seed', delta: -1 });
    expect(actions[1]).toEqual({ type: 'step-seed', delta: 1 });

    const stressActions: DebugAction[] = [];
    const stressRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: { ...baseState, section: 'stress', stressCount: 20, stressPulse: true },
        bundle,
        svgLoadTest: makeSvgLoadTest(20),
        stressSurfacePaths: [bundle.pixels[32].surface],
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => stressActions.push(action),
      }),
    ).result;
    const grid = findById(stressRoot, 'debug-stress-grid') as RecordedNode;
    expect(grid).not.toBeNull();
    expect(grid.childNodes.length).toBe(20);
    const svgGrid = findById(stressRoot, 'debug-stress-svg-grid') as RecordedNode;
    expect(svgGrid).not.toBeNull();
    expect(svgGrid.childNodes.length).toBe(20);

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
        svgLoadTest: null,
        stressSurfacePaths: [],
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    expect(collectText(pendingStressRoot)).toContain('Measuring real-host timings...');
  });

  test('renderDebugSvgPlanet renders 256, 96, and 32 px runtime-generated SVG cards beside computed bodies', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const svgPlanets = makeSvgPlanets();
    const root = measureRender(() =>
      renderDebugSvgPlanet({
        t,
        spec: { ...DEFAULT_GENERATED_BODY_SPEC, rings: true },
        svgPlanets,
        bundle,
        error: null,
      }),
    ).result;

    for (const size of [256, 96, 32] as const) {
      const svgCard = findById(root, `debug-svg-planet-${size}`) as RecordedNode;
      expect(svgCard).not.toBeNull();
      const cardText = collectText(svgCard).join(' ');
      expect(cardText).toContain(`${size} px`);
      expect(cardText).toContain('raster to screen: not observable');
      const images = findNodes(svgCard, (n) => n.kind === 'image');
      expect(images.map((n) => n.srcPath)).toContain(svgPlanets[size].path);

      const compCard = findById(root, `debug-computed-compare-${size}`) as RecordedNode;
      expect(compCard).not.toBeNull();
      expect(collectText(compCard).join(' ')).toContain(`${size} px`);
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

  test('renderDebugTab Live sphere section renders turning sphere, flat diffuse map, telemetry, and controls', () => {
    const t = uiTokens();
    const bundle = makeBundle();
    const baseState = createInitialDebugState();
    const actions: DebugAction[] = [];

    const turningRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: {
          ...baseState,
          section: 'live-sphere',
          liveSphereSize: 256,
          liveSphereFps: 30,
          liveMapResolution: '256x128',
          liveSpherePlaying: true,
          liveSphereAngleRad: 1.0,
        },
        bundle,
        stressSurfacePaths: [],
        liveCurrFramePath: 'data/simian-space/live/f-256-2.pam',
        livePrevFramePath: 'data/simian-space/live/f-256-1.pam',
        liveGlowOverlayPath: 'data/simian-space/bodies/glow-verdant-256.pam',
        liveFlatMapPath: 'data/simian-space/live/map-verdant_s42_256x128-v1.pam',
        liveTelemetry: {
          scriptMs: 2.4,
          writeMs: 0.22,
          achievedFps: 29.8,
          bytesPerSec: 7_800_000,
          activePixels: 28212,
          frameBytes: 262213,
          mapBuildMs: 14.2,
          mapBytes: 131140,
          mapVersion: 1,
          framesRendered: 42,
          displayAngleDeg: 57,
        },
        liveMapBuilding: false,
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: (action: DebugAction) => actions.push(action),
      }),
    ).result;

    expect(findById(turningRoot, 'live-sphere-stage-plate')).not.toBeNull();
    expect(findById(turningRoot, 'live-sphere-frame-box')).not.toBeNull();
    expect(findById(turningRoot, 'live-sphere-glow-overlay')).not.toBeNull();
    expect(findById(turningRoot, 'live-flat-map-plate')).not.toBeNull();
    const text = collectText(turningRoot).join(' ');
    expect(text).toContain('Live Textured Sphere');
    expect(text).toContain('Flat Equirectangular Diffuse Map');
    expect(text).toContain('29.8 / 30.0 fps');

    findById(turningRoot, 'live-fps-60')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'live-size-96')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'live-map-res-512x256')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'live-count-20')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'live-toggle-play')?.onClick?.({}, FAKE_CX);
    findById(turningRoot, 'live-toggle-glow')?.onClick?.({}, FAKE_CX);
    expect(actions.map((a) => a.type)).toEqual([
      'set-live-fps',
      'set-live-size',
      'set-live-map-res',
      'set-live-count',
      'toggle-live-play',
      'toggle-live-glow',
    ]);

    const stressGridRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: {
          ...baseState,
          section: 'live-sphere',
          liveSphereCount: 20,
          liveSpherePlaying: true,
        },
        bundle,
        stressSurfacePaths: [],
        liveStressSlots: Array.from({ length: 20 }, (_, i) => ({
          currPath: `data/simian-space/live/f-g-${i}-2.pam`,
          prevPath: `data/simian-space/live/f-g-${i}-1.pam`,
          glowPath: 'data/simian-space/bodies/glow-verdant-32.pam',
        })),
        liveMapBuilding: false,
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    const liveGrid = findById(stressGridRoot, 'live-sphere-stress-grid') as RecordedNode;
    expect(liveGrid).not.toBeNull();
    expect(liveGrid.childNodes.length).toBe(20);

    const stoppedRoot = measureRender(() =>
      renderDebugTab({
        t,
        state: {
          ...baseState,
          section: 'live-sphere',
          liveSpherePlaying: false,
          liveGlowEnabled: false,
        },
        bundle,
        stressSurfacePaths: [],
        liveCurrFramePath: 'data/simian-space/live/f-256-2.pam',
        livePrevFramePath: null,
        liveGlowOverlayPath: 'data/simian-space/bodies/glow-verdant-256.pam',
        liveFlatMapPath: 'data/simian-space/live/map-verdant_s42_256x128-v1.pam',
        liveMapBuilding: false,
        error: null,
        reducedMotion: false,
        fpsMonitorZone: null,
        onDispatch: () => {},
      }),
    ).result;
    expect(findById(stoppedRoot, 'live-sphere-glow-overlay')).toBeNull();
    expect(collectText(stoppedRoot).join(' ')).toContain('Idle  0.0 fps (no timer)');
  });
});
