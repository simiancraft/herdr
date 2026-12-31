/**
 * `galactic-backdrop` primitive and GPUI adapter.
 *
 * Renders layered procedural SVG skies (`Cygnus Drift` and `Cinder Veil`) with
 * ultra-slow native GPUI 48-second figure-eight parallax, smooth crossfade
 * transitions between presets or seeds, full `reducedMotion` compliance, and
 * an instrumentable telemetry API and optional readout HUD.
 */

import { type Context, div, image, type NativeElement } from 'gpui-kit';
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
import type { KitDensity, SkinPartStyle } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import {
  clampCameraAxis,
  computeSkyCoverBox,
  computeSkyLayerPose,
  computeSkyLoopBounds,
  type GalacticPlaneSpec,
  resolveGalacticPlanes,
  SKY_PARALLAX_PERIOD_SECONDS,
} from './motion.ts';
import {
  describeSkyPreset,
  makeSky,
  SKY_HEIGHT,
  SKY_WIDTH,
  type SkyName,
  type SkyOptions,
} from './skies.ts';

type GalacticBackdropMotion = 'auto' | 'paused' | 'manual';
type GalacticBackdropVariant = 'ambient' | 'framed';
type GalacticBackdropChangeReason =
  | 'scene-change'
  | 'seed-change'
  | 'camera-change'
  | 'motion-change'
  | 'pose-change'
  | 'transition-complete'
  | 'imperative';

interface GalacticBackdropOutgoing {
  readonly scene: SkyName;
  readonly seed: number | null;
  readonly version: number;
}

export interface GalacticBackdropTelemetry {
  readonly scene: SkyName;
  readonly title: string;
  readonly seed: number;
  readonly customSeed: boolean;
  readonly version: number;
  readonly transitioning: boolean;
  readonly outgoingScene: SkyName | null;
  readonly outgoingVersion: number | null;
  readonly motion: GalacticBackdropMotion;
  readonly effectiveMotion: GalacticBackdropMotion | 'static';
  readonly cameraX: number;
  readonly cameraY: number;
  readonly poseSeconds: number;
  readonly periodSeconds: number;
  readonly motionScale: number;
  readonly transitionMs: number;
  readonly reducedMotion: boolean;
  readonly layerCount: number;
  readonly layerPaths: readonly string[];
}

export interface GalacticBackdropApi {
  readonly setScene: (
    scene: SkyName,
    options?: {
      readonly seed?: number | null | undefined;
      readonly reason?: GalacticBackdropChangeReason | undefined;
      readonly source?: 'pointer' | 'keyboard' | 'programmatic' | 'agent' | undefined;
    },
  ) => boolean;
  readonly setSeed: (
    seed: number | null,
    options?: {
      readonly reason?: GalacticBackdropChangeReason | undefined;
      readonly source?: 'pointer' | 'keyboard' | 'programmatic' | 'agent' | undefined;
    },
  ) => boolean;
  readonly setCamera: (x: number, y: number) => void;
  readonly setMotion: (motion: GalacticBackdropMotion) => void;
  readonly play: () => void;
  readonly pause: () => void;
  readonly pose: (seconds: number) => void;
  readonly completeTransition: () => void;
  readonly setViewport: (width: number, height: number) => void;
  readonly getTelemetry: () => GalacticBackdropTelemetry;
  readonly generateSvg: (overrides?: SkyOptions) => string;
}

export type GalacticBackdropController = ControllerHandle<GalacticBackdropApi>;

export interface GalacticBackdropOptions extends PrimitiveBaseOptions {
  /** Controlled active sky preset (`'cygnus'` or `'cinder'`). */
  readonly scene?: SkyName | undefined;
  /** Initial uncontrolled sky preset (defaults to `'cygnus'`). */
  readonly defaultScene?: SkyName | undefined;
  /** Cancelable notification fired before switching sky presets. */
  readonly onSceneChange?:
    | ((next: SkyName, details: ChangeDetails<GalacticBackdropChangeReason>) => void)
    | undefined;
  /** Controlled deterministic seed override (`null` uses the preset default). */
  readonly seed?: number | null | undefined;
  /** Initial uncontrolled deterministic seed override. */
  readonly defaultSeed?: number | null | undefined;
  /** Cancelable notification fired before changing the seed. */
  readonly onSeedChange?:
    | ((next: number | null, details: ChangeDetails<GalacticBackdropChangeReason>) => void)
    | undefined;
  /** Controlled horizontal camera bias in `[-1, 1]`. */
  readonly cameraX?: number | undefined;
  /** Initial uncontrolled horizontal camera bias in `[-1, 1]`. */
  readonly defaultCameraX?: number | undefined;
  /** Controlled vertical camera bias in `[-1, 1]`. */
  readonly cameraY?: number | undefined;
  /** Initial uncontrolled vertical camera bias in `[-1, 1]`. */
  readonly defaultCameraY?: number | undefined;
  /** Controlled parallax motion mode (`'auto'`, `'paused'`, or `'manual'`). */
  readonly motion?: GalacticBackdropMotion | undefined;
  /** Initial uncontrolled parallax motion mode (defaults to `'auto'`). */
  readonly defaultMotion?: GalacticBackdropMotion | undefined;
  /** Elapsed cycle seconds used in `'manual'` pose mode. */
  readonly poseSeconds?: number | undefined;
  /** Full figure-eight cycle period in seconds (defaults to `48`). */
  readonly periodSeconds?: number | undefined;
  /** Amplitude multiplier for parallax travel (defaults to `1`; use `0.5` for quieter map UI). */
  readonly motionScale?: number | undefined;
  /** Crossfade duration in milliseconds when switching versions (defaults to `900`). */
  readonly transitionMs?: number | undefined;
  /** Visual framing variant (`'ambient'` edge-to-edge or `'framed'` bordered stage). */
  readonly variant?: GalacticBackdropVariant | undefined;
  /** Density applied to the optional instrumentation HUD. */
  readonly density?: KitDensity | undefined;
  /** Respects host reduced-motion settings, disabling parallax loops and crossfade timers. */
  readonly reducedMotion?: boolean | undefined;
  /** Renders an optional skinnable contrast scrim over the starfield. */
  readonly showVeil?: boolean | undefined;
  /** Renders the optional instrumentation telemetry readout overlay. */
  readonly showInstrumentation?: boolean | undefined;
  /** Asset path prefix for layered SVGs (defaults to `'mods/simian-space/sky'`). */
  readonly assetPrefix?: string | undefined;
  /** Optional custom resolver mapping `(scene, plane, seed)` to a GPUI image path. */
  readonly resolveLayerSrc?:
    | ((scene: SkyName, plane: GalacticPlaneSpec, seed: number | null) => string)
    | undefined;
  /** Optional explicit viewport width in logical pixels (falls back to measured size). */
  readonly viewportWidth?: number | undefined;
  /** Optional explicit viewport height in logical pixels (falls back to measured size). */
  readonly viewportHeight?: number | undefined;
  /** Imperative external controller handle for instrumentation and transitions. */
  readonly controller?: GalacticBackdropController | undefined;
}

interface GalacticBackdropRenderOptions extends GalacticBackdropOptions {
  readonly id: string;
  readonly instance?: ReturnType<typeof galacticBackdropPrimitive.create> | undefined;
}

interface GalacticBackdropState {
  readonly scene: SkyName;
  readonly seed: number | null;
  readonly version: number;
  readonly outgoing: GalacticBackdropOutgoing | null;
  readonly cameraX: number;
  readonly cameraY: number;
  readonly motion: GalacticBackdropMotion;
  readonly poseSeconds: number;
  readonly viewportWidth: number | null;
  readonly viewportHeight: number | null;
}

interface GalacticBackdropStageSlotProps extends BaseSlotProps {
  readonly stageScene: SkyName;
  readonly stageSeed: number | null;
  readonly stageVersion: number;
}

interface GalacticBackdropLayerSlotProps extends BaseSlotProps {
  readonly plane: GalacticPlaneSpec;
  readonly stageVersion: number;
  readonly assetPath: string;
}

const DEFAULT_ASSET_PREFIX = 'mods/simian-space/sky';
const DEFAULT_TRANSITION_MS = 900;
const DEFAULT_VIEWPORT_WIDTH = 960;
const DEFAULT_VIEWPORT_HEIGHT = 540;
const VIEWPORT_QUANTIZE_STEP = 64;

/** Creates an external imperative controller handle for `galactic-backdrop`. */
export function createGalacticBackdropController(): GalacticBackdropController {
  return createController<GalacticBackdropApi>();
}

/** Resolves the asset path for one depth plane of `scene`. */
export function resolveGalacticLayerAsset(
  scene: SkyName,
  plane: GalacticPlaneSpec,
  seed: number | null,
  assetPrefix = DEFAULT_ASSET_PREFIX,
  customResolver?: GalacticBackdropOptions['resolveLayerSrc'],
): string {
  if (customResolver !== undefined) {
    return customResolver(scene, plane, seed);
  }
  return `${assetPrefix}-${scene}-${plane.assetSuffix}.svg`;
}

export const galacticBackdropPrimitive = definePrimitive({
  name: 'galactic-backdrop',
  controlled: ['scene', 'seed', 'cameraX', 'cameraY', 'motion', 'poseSeconds'],
  options: {
    scene: 'string',
    defaultScene: 'string',
    onSceneChange: 'callback',
    seed: 'number',
    defaultSeed: 'number',
    onSeedChange: 'callback',
    cameraX: 'number',
    defaultCameraX: 'number',
    cameraY: 'number',
    defaultCameraY: 'number',
    motion: 'string',
    defaultMotion: 'string',
    poseSeconds: 'number',
    periodSeconds: 'number',
    motionScale: 'number',
    transitionMs: 'number',
    variant: 'string',
    reducedMotion: 'boolean',
    showVeil: 'boolean',
    showInstrumentation: 'boolean',
    assetPrefix: 'string',
    resolveLayerSrc: 'callback',
    viewportWidth: 'number',
    viewportHeight: 'number',
    density: 'string',
    controller: 'value',
  },
  state: (opts: GalacticBackdropOptions): GalacticBackdropState => ({
    scene: opts.scene ?? opts.defaultScene ?? 'cygnus',
    seed: normalizeSeed(opts.seed ?? opts.defaultSeed),
    version: 1,
    outgoing: null,
    cameraX: clampCameraAxis(opts.cameraX ?? opts.defaultCameraX),
    cameraY: clampCameraAxis(opts.cameraY ?? opts.defaultCameraY),
    motion: opts.motion ?? opts.defaultMotion ?? 'auto',
    poseSeconds: finiteNonNegative(opts.poseSeconds, 0),
    viewportWidth: opts.viewportWidth ?? null,
    viewportHeight: opts.viewportHeight ?? null,
  }),
  sync: (opts: GalacticBackdropOptions, prev: GalacticBackdropState): GalacticBackdropState => {
    const nextScene = opts.scene !== undefined ? opts.scene : prev.scene;
    const nextSeed = opts.seed !== undefined ? normalizeSeed(opts.seed) : prev.seed;
    const versionChanged = nextScene !== prev.scene || nextSeed !== prev.seed;
    const canTransition =
      versionChanged && opts.reducedMotion !== true && resolveTransitionMs(opts.transitionMs) > 0;

    return {
      scene: nextScene,
      seed: nextSeed,
      version: versionChanged ? prev.version + 1 : prev.version,
      outgoing: versionChanged
        ? canTransition
          ? { scene: prev.scene, seed: prev.seed, version: prev.version }
          : null
        : opts.reducedMotion === true
          ? null
          : prev.outgoing,
      cameraX: opts.cameraX !== undefined ? clampCameraAxis(opts.cameraX) : prev.cameraX,
      cameraY: opts.cameraY !== undefined ? clampCameraAxis(opts.cameraY) : prev.cameraY,
      motion: opts.motion !== undefined ? opts.motion : prev.motion,
      poseSeconds:
        opts.poseSeconds !== undefined
          ? finiteNonNegative(opts.poseSeconds, prev.poseSeconds)
          : prev.poseSeconds,
      viewportWidth: opts.viewportWidth !== undefined ? opts.viewportWidth : prev.viewportWidth,
      viewportHeight: opts.viewportHeight !== undefined ? opts.viewportHeight : prev.viewportHeight,
    };
  },
  api: (ctx): GalacticBackdropApi => {
    const change = createChange(ctx);

    const recordVersionTransition = (
      prevScene: SkyName,
      prevSeed: number | null,
      prevVersion: number,
      nextScene: SkyName,
      nextSeed: number | null,
    ): void => {
      if (prevScene === nextScene && prevSeed === nextSeed) return;
      const opts = ctx.options();
      const canTransition =
        opts.reducedMotion !== true && resolveTransitionMs(opts.transitionMs) > 0;
      ctx.store.set({
        version: prevVersion + 1,
        outgoing: canTransition ? { scene: prevScene, seed: prevSeed, version: prevVersion } : null,
      });
    };

    return {
      setScene: (nextScene, callOpts) => {
        const before = ctx.store.get();
        const targetSeed =
          callOpts?.seed !== undefined ? normalizeSeed(callOpts.seed) : before.seed;
        if (nextScene === before.scene && targetSeed === before.seed) return false;

        if (nextScene !== before.scene) {
          const accepted = change('scene', nextScene, {
            reason: callOpts?.reason ?? 'scene-change',
            source: callOpts?.source ?? 'programmatic',
          });
          if (!accepted) return false;
        }
        if (targetSeed !== before.seed) {
          const acceptedSeed = change('seed', targetSeed, {
            reason: callOpts?.reason ?? 'seed-change',
            source: callOpts?.source ?? 'programmatic',
          });
          if (!acceptedSeed) return false;
        }

        const after = ctx.store.get();
        if (after.scene !== before.scene || after.seed !== before.seed) {
          recordVersionTransition(
            before.scene,
            before.seed,
            before.version,
            after.scene,
            after.seed,
          );
        }
        return true;
      },
      setSeed: (rawSeed, callOpts) => {
        const before = ctx.store.get();
        const nextSeed = normalizeSeed(rawSeed);
        if (nextSeed === before.seed) return false;
        const accepted = change('seed', nextSeed, {
          reason: callOpts?.reason ?? 'seed-change',
          source: callOpts?.source ?? 'programmatic',
        });
        if (!accepted) return false;
        const after = ctx.store.get();
        if (after.seed !== before.seed) {
          recordVersionTransition(
            before.scene,
            before.seed,
            before.version,
            after.scene,
            after.seed,
          );
        }
        return true;
      },
      setCamera: (x, y) => {
        ctx.store.set({
          cameraX: clampCameraAxis(x),
          cameraY: clampCameraAxis(y),
        });
      },
      setMotion: (nextMotion) => {
        ctx.store.set({ motion: nextMotion });
      },
      play: () => {
        ctx.store.set({ motion: 'auto' });
      },
      pause: () => {
        ctx.store.set({ motion: 'paused' });
      },
      pose: (seconds) => {
        ctx.store.set({
          motion: 'manual',
          poseSeconds: finiteNonNegative(seconds, 0),
        });
      },
      completeTransition: () => {
        if (ctx.store.get().outgoing !== null) {
          ctx.store.set({ outgoing: null });
        }
      },
      setViewport: (width, height) => {
        const qW = quantizeDimension(width);
        const qH = quantizeDimension(height);
        const curr = ctx.store.get();
        if (curr.viewportWidth === qW && curr.viewportHeight === qH) return;
        ctx.store.set({ viewportWidth: qW, viewportHeight: qH });
      },
      getTelemetry: () => buildTelemetry(ctx.store.get(), ctx.options()),
      generateSvg: (overrides) => {
        const state = ctx.store.get();
        return makeSky(state.scene, {
          ...(state.seed !== null ? { seed: state.seed } : {}),
          ...overrides,
        });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps>({
      role: 'presentation',
      attrs: (state) => ({
        'data-scene': state.scene,
        'data-seed': String(state.seed ?? describeSkyPreset(state.scene).defaultCatalogSeed),
        'data-version': String(state.version),
        'data-motion': state.motion,
        'data-transitioning': state.outgoing !== null ? 'true' : 'false',
      }),
    }),
    stage: slot<GalacticBackdropStageSlotProps>({
      role: 'presentation',
      props: {
        stageScene: 'string',
        stageSeed: 'value',
        stageVersion: 'number',
      },
      attrs: (_state, { id, props }) => ({
        id: `${id}-stage-v${props.stageVersion}`,
        'data-scene': props.stageScene,
        'data-seed': String(
          props.stageSeed ?? describeSkyPreset(props.stageScene).defaultCatalogSeed,
        ),
        'data-version': String(props.stageVersion),
      }),
    }),
    outgoing: slot<GalacticBackdropStageSlotProps>({
      role: 'presentation',
      props: {
        stageScene: 'string',
        stageSeed: 'value',
        stageVersion: 'number',
      },
      present: (state) => state.outgoing !== null,
      attrs: (_state, { id, props }) => ({
        id: `${id}-stage-v${props.stageVersion}`,
        'data-scene': props.stageScene,
        'data-seed': String(
          props.stageSeed ?? describeSkyPreset(props.stageScene).defaultCatalogSeed,
        ),
        'data-version': String(props.stageVersion),
        'data-outgoing': 'true',
      }),
    }),
    layer: slot<GalacticBackdropLayerSlotProps>({
      role: 'presentation',
      props: {
        plane: 'value',
        stageVersion: 'number',
        assetPath: 'string',
      },
      attrs: (_state, { id, props }) => ({
        id: `${id}-stage-v${props.stageVersion}-${props.plane.id}`,
        'data-plane': props.plane.id,
        'data-max-x': String(props.plane.maxX),
        'data-max-y': String(props.plane.maxY),
        'data-asset': props.assetPath,
      }),
    }),
    veil: slot<BaseSlotProps>({
      role: 'presentation',
    }),
    hud: slot<BaseSlotProps, { readonly busy: boolean }>({
      role: 'status',
      state: (state) => ({
        busy: state.outgoing !== null,
      }),
      attrs: (state) => ({
        'aria-label': 'Galactic backdrop telemetry',
        'aria-live': 'polite',
        'data-scene': state.scene,
        'data-transitioning': state.outgoing !== null ? 'true' : 'false',
      }),
    }),
  }),
});

/** Renders the layered procedural `galactic-backdrop` primitive into GPUI elements. */
export function renderGalacticBackdrop(
  context: KitRenderContext | undefined,
  options: GalacticBackdropRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const effectiveReducedMotion = options.reducedMotion ?? env.reducedMotion;
  const resolvedOptions: GalacticBackdropRenderOptions = {
    ...options,
    reducedMotion: effectiveReducedMotion,
  };
  const instance = mountPrimitive(
    galacticBackdropPrimitive,
    resolvedOptions,
    env,
    options.instance,
  );
  const state = instance.getState();
  const variant: GalacticBackdropVariant = options.variant ?? 'ambient';
  const transitionMs = resolveTransitionMs(options.transitionMs);
  const periodSeconds = resolvePeriodSeconds(options.periodSeconds);
  const motionScale = resolveMotionScale(options.motionScale);
  const assetPrefix = options.assetPrefix ?? DEFAULT_ASSET_PREFIX;

  const viewportW =
    options.viewportWidth ?? state.viewportWidth ?? context?.canvasWidth ?? DEFAULT_VIEWPORT_WIDTH;
  const viewportH =
    options.viewportHeight ??
    state.viewportHeight ??
    (Math.max(1, Math.round((viewportW * SKY_HEIGHT) / SKY_WIDTH)) || DEFAULT_VIEWPORT_HEIGHT);
  const cover = computeSkyCoverBox(viewportW, viewportH);

  const stageTransitionStyle: SkinPartStyle | undefined =
    !effectiveReducedMotion && transitionMs > 0
      ? {
          transitions: [
            {
              property: 'opacity',
              duration: transitionMs,
              easing: 'ease-in-out',
            },
          ],
        }
      : undefined;

  const buildStageLayers = (
    stageScene: SkyName,
    stageSeed: number | null,
    stageVersion: number,
  ): NativeElement[] => {
    const planes = resolveGalacticPlanes(stageScene);
    const nodes: NativeElement[] = [];
    for (const plane of planes) {
      const assetPath = resolveGalacticLayerAsset(
        stageScene,
        plane,
        stageSeed,
        assetPrefix,
        options.resolveLayerSrc,
      );
      const planeKey = `v${stageVersion}-${plane.id}`;
      const planeContent = buildPlaneElement({
        domPrefix: `${options.id}-v${stageVersion}-${plane.id}`,
        assetPath,
        plane,
        cover,
        origin: env.tokens.space.s0,
        motion: state.motion,
        reducedMotion: effectiveReducedMotion,
        cameraX: state.cameraX,
        cameraY: state.cameraY,
        poseSeconds: state.poseSeconds,
        periodSeconds,
        motionScale,
      });
      const layerNode = renderPart({
        instance,
        context,
        part: instance.part('layer', {
          id: planeKey,
          plane,
          stageVersion,
          assetPath,
        }),
        variant,
        reducedMotion: effectiveReducedMotion,
        children: [planeContent],
      });
      if (layerNode !== null) {
        nodes.push(layerNode);
      }
    }
    return nodes;
  };

  const children: NativeElement[] = [];

  const activeStage = renderPart({
    instance,
    context,
    part: instance.part('stage', {
      id: `v${state.version}`,
      stageScene: state.scene,
      stageSeed: state.seed,
      stageVersion: state.version,
    }),
    variant,
    reducedMotion: effectiveReducedMotion,
    styleOverride: stageTransitionStyle,
    children: buildStageLayers(state.scene, state.seed, state.version),
  });
  if (activeStage !== null) {
    children.push(activeStage);
  }

  if (state.outgoing !== null && !effectiveReducedMotion) {
    const outgoingStage = renderPart({
      instance,
      context,
      part: instance.part('outgoing', {
        id: `v${state.outgoing.version}`,
        stageScene: state.outgoing.scene,
        stageSeed: state.outgoing.seed,
        stageVersion: state.outgoing.version,
      }),
      variant,
      reducedMotion: effectiveReducedMotion,
      styleOverride: stageTransitionStyle,
      children: buildStageLayers(state.outgoing.scene, state.outgoing.seed, state.outgoing.version),
    });
    if (outgoingStage !== null) {
      children.push(outgoingStage);
    }
  }

  if (options.showVeil === true) {
    const veilNode = renderPart({
      instance,
      context,
      part: instance.part('veil'),
      variant,
      reducedMotion: effectiveReducedMotion,
    });
    if (veilNode !== null) {
      children.push(veilNode);
    }
  }

  if (options.showInstrumentation === true) {
    const telemetry = buildTelemetry(state, resolvedOptions);
    const hudSummary = formatTelemetryReadout(telemetry);
    const hudNode = renderPart({
      instance,
      context,
      container: 'row',
      part: instance.part('hud'),
      variant,
      density: options.density,
      reducedMotion: effectiveReducedMotion,
      children: [hudSummary],
    });
    if (hudNode !== null) {
      children.push(hudNode);
    }
  }

  const root =
    renderPart({
      instance,
      context,
      part: instance.part('root'),
      variant,
      density: options.density,
      reducedMotion: effectiveReducedMotion,
      children,
    }) ?? div().id(options.id);

  if (options.viewportWidth === undefined || options.viewportHeight === undefined) {
    attachSizeObserver(root, (sz, cx) => {
      const prevW = instance.getState().viewportWidth;
      const prevH = instance.getState().viewportHeight;
      instance.api.setViewport(sz.width, sz.height);
      const after = instance.getState();
      if (
        (after.viewportWidth !== prevW || after.viewportHeight !== prevH) &&
        typeof cx.notify === 'function'
      ) {
        cx.notify();
      }
    });
  }

  return root;
}

function buildPlaneElement(input: {
  readonly domPrefix: string;
  readonly assetPath: string;
  readonly plane: GalacticPlaneSpec;
  readonly cover: ReturnType<typeof computeSkyCoverBox>;
  readonly origin: number;
  readonly motion: GalacticBackdropMotion;
  readonly reducedMotion: boolean;
  readonly cameraX: number;
  readonly cameraY: number;
  readonly poseSeconds: number;
  readonly periodSeconds: number;
  readonly motionScale: number;
}): NativeElement {
  const {
    cover,
    origin,
    plane,
    motion,
    reducedMotion,
    cameraX,
    cameraY,
    poseSeconds,
    periodSeconds,
    motionScale,
  } = input;

  const img = image(input.assetPath)
    .id(`${input.domPrefix}-img`)
    .absolute()
    .w(cover.width)
    .h(cover.height);

  if (motion === 'auto' && !reducedMotion && motionScale > 0) {
    const bounds = computeSkyLoopBounds(cover, plane, cameraX, cameraY, {
      periodSeconds,
      amplitudeScale: motionScale,
    });
    const xWrapper = div()
      .id(`${input.domPrefix}-x`)
      .absolute()
      .top(origin)
      .left(bounds.leftFrom)
      .w(cover.width)
      .h(cover.height)
      .loop('left', {
        from: bounds.leftFrom,
        to: bounds.leftTo,
        period: bounds.periodXMs,
        easing: 'ease-in-out',
      });
    img.left(origin).top(bounds.topFrom).loop('top', {
      from: bounds.topFrom,
      to: bounds.topTo,
      period: bounds.periodYMs,
      easing: 'ease-in-out',
    });
    return xWrapper.child(img);
  }

  if (motion === 'manual' && !reducedMotion) {
    const pose = computeSkyLayerPose(plane, poseSeconds, cameraX, cameraY, {
      periodSeconds,
      amplitudeScale: motionScale,
    });
    const baseOffsetX = -((SKY_WIDTH * (pose.scale - 1)) / 2);
    const baseOffsetY = -((SKY_HEIGHT * (pose.scale - 1)) / 2);
    const deltaX = (pose.tx - baseOffsetX) * cover.scaleX;
    const deltaY = (pose.ty - baseOffsetY) * cover.scaleY;
    return img
      .left(Math.round((cover.centerLeft + deltaX) * 10) / 10)
      .top(Math.round((cover.centerTop + deltaY) * 10) / 10);
  }

  return img.left(cover.centerLeft).top(cover.centerTop);
}

function buildTelemetry(
  state: GalacticBackdropState,
  opts: GalacticBackdropOptions,
): GalacticBackdropTelemetry {
  const preset = describeSkyPreset(state.scene);
  const planes = resolveGalacticPlanes(state.scene);
  const prefix = opts.assetPrefix ?? DEFAULT_ASSET_PREFIX;
  const reducedMotion = opts.reducedMotion === true;
  const periodSeconds = resolvePeriodSeconds(opts.periodSeconds);
  const motionScale = resolveMotionScale(opts.motionScale);
  const transitionMs = resolveTransitionMs(opts.transitionMs);
  return {
    scene: state.scene,
    title: preset.title,
    seed: state.seed ?? preset.defaultCatalogSeed,
    customSeed: state.seed !== null,
    version: state.version,
    transitioning: state.outgoing !== null && !reducedMotion,
    outgoingScene: state.outgoing !== null && !reducedMotion ? state.outgoing.scene : null,
    outgoingVersion: state.outgoing !== null && !reducedMotion ? state.outgoing.version : null,
    motion: state.motion,
    effectiveMotion: reducedMotion ? 'static' : state.motion,
    cameraX: state.cameraX,
    cameraY: state.cameraY,
    poseSeconds: state.poseSeconds,
    periodSeconds,
    motionScale,
    transitionMs,
    reducedMotion,
    layerCount: planes.length,
    layerPaths: planes.map((plane) =>
      resolveGalacticLayerAsset(state.scene, plane, state.seed, prefix, opts.resolveLayerSrc),
    ),
  };
}

function formatTelemetryReadout(t: GalacticBackdropTelemetry): string {
  const motionLabel =
    t.effectiveMotion === 'auto'
      ? `auto ${t.periodSeconds}s`
      : t.effectiveMotion === 'manual'
        ? `pose ${t.poseSeconds.toFixed(1)}s`
        : t.effectiveMotion;
  const transitionLabel =
    t.transitioning && t.outgoingScene !== null ? ` | xfade ${t.outgoingScene}->${t.scene}` : '';
  return `${t.title} · seed ${t.seed} · v${t.version} · ${t.layerCount} planes · ${motionLabel} · cam (${t.cameraX.toFixed(2)}, ${t.cameraY.toFixed(2)})${transitionLabel}`;
}

function normalizeSeed(raw: number | null | undefined): number | null {
  if (raw === undefined || raw === null || !Number.isFinite(raw)) return null;
  return Math.trunc(raw) >>> 0;
}

function finiteNonNegative(raw: number | undefined, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

function resolveTransitionMs(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return DEFAULT_TRANSITION_MS;
  return Math.max(0, Math.round(raw));
}

function resolvePeriodSeconds(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
    return SKY_PARALLAX_PERIOD_SECONDS;
  }
  return raw;
}

function resolveMotionScale(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 1;
  return Math.max(0, Math.min(2, raw));
}

function attachSizeObserver(
  el: NativeElement,
  handler: (size: { readonly width: number; readonly height: number }, cx: Context) => void,
): void {
  const candidate = el as NativeElement & {
    readonly on_size_change?: (
      cb: (size: { readonly width: number; readonly height: number }, cx: Context) => void,
    ) => unknown;
  };
  if (typeof candidate.on_size_change === 'function') {
    candidate.on_size_change(handler);
  }
}

function quantizeDimension(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return VIEWPORT_QUANTIZE_STEP;
  return Math.max(
    VIEWPORT_QUANTIZE_STEP,
    Math.ceil(raw / VIEWPORT_QUANTIZE_STEP) * VIEWPORT_QUANTIZE_STEP,
  );
}
