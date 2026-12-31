/**
 * `galactic-backdrop` primitive and GPUI adapter.
 *
 * Renders stationary procedural SVG skies (`Cinder Veil` and `Cygnus Drift`)
 * with independent localized star glints (zero pixel translation, zero
 * full-window animated layers, zero script per frame), staggered depth-ordered
 * transitions (nebula fog -> distant stars -> foreground beacons -> glints), a
 * dedicated palette-matched periodic shooting-star layer, full `reducedMotion`
 * compliance, and an instrumentable telemetry API.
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
import type { KitDensity } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import {
  computeSkyCoverBox,
  DEFAULT_GLINT_COUNT,
  DEFAULT_TRANSITION_MS,
  type GalacticGlintSpec,
  type GalacticPlaneSpec,
  type GalacticTransitionStagePlane,
  planShootingStar,
  projectGlintBox,
  resolveGalacticPlanes,
  resolveLayerTransitionPolicy,
  resolveShootingStarPalette,
  type ShootingStarPlan,
  selectSkyGlints,
} from './motion.ts';
import {
  describeSkyPreset,
  makeSky,
  type ShootingStarPalette,
  SKY_HEIGHT,
  SKY_WIDTH,
  type SkyName,
  type SkyOptions,
} from './skies.ts';

type GalacticBackdropMotion = 'twinkle' | 'paused';
type GalacticBackdropVariant = 'ambient' | 'framed';
type GalacticBackdropChangeReason =
  'scene-change' | 'seed-change' | 'motion-change' | 'transition-complete' | 'imperative';

interface GalacticBackdropOutgoing {
  readonly scene: SkyName;
  readonly seed: number | null;
  readonly version: number;
}

export interface ActiveShootingStar {
  readonly plan: ShootingStarPlan;
  readonly phase: 'armed' | 'flying';
  readonly onMounted?: ((cx: Context) => void) | undefined;
}

export interface StarRevealBreath {
  readonly id: number;
  readonly active: boolean;
  readonly distantDuration: number;
  readonly distantDelay: number;
  readonly foregroundDuration: number;
  readonly foregroundDelay: number;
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
  readonly transitionMs: number;
  readonly reducedMotion: boolean;
  readonly layerCount: number;
  readonly glintCount: number;
  readonly coloredGlintCount: number;
  readonly meteorActive: boolean;
  readonly meteorCount: number;
  readonly meteorPalette: ShootingStarPalette | null;
  readonly layerPaths: readonly string[];
  readonly glintAssetPath: string;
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
  readonly setMotion: (motion: GalacticBackdropMotion) => void;
  readonly play: () => void;
  readonly pause: () => void;
  readonly completeTransition: () => void;
  readonly armTransition: () => void;
  readonly triggerShootingStar: (options?: {
    readonly palette?: ShootingStarPalette | undefined;
    readonly trajectoryIndex?: number | undefined;
  }) => ShootingStarPlan | null;
  readonly launchShootingStar: (sequence: number) => void;
  readonly clearShootingStar: (sequence?: number) => void;
  readonly setViewport: (width: number, height: number) => void;
  readonly getTelemetry: () => GalacticBackdropTelemetry;
  readonly generateSvg: (overrides?: SkyOptions) => string;
}

export type GalacticBackdropController = ControllerHandle<GalacticBackdropApi>;

export interface GalacticBackdropOptions extends PrimitiveBaseOptions {
  /** Controlled active sky preset (`'cinder'` or `'cygnus'`). */
  readonly scene?: SkyName | undefined;
  /** Initial uncontrolled sky preset (defaults to `'cinder'`). */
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
  /** Controlled star twinkle mode (`'twinkle'` or `'paused'`). */
  readonly motion?: GalacticBackdropMotion | undefined;
  /** Initial uncontrolled star twinkle mode (defaults to `'twinkle'`). */
  readonly defaultMotion?: GalacticBackdropMotion | undefined;
  /** Number of independent localized star glints when active (defaults to `60`). */
  readonly glintCount?: number | undefined;
  /** Staggered transition duration in milliseconds when switching skies (defaults to `1080`). */
  readonly transitionMs?: number | undefined;
  /** Enables the dedicated periodic shooting-star layer when motion is active (defaults to `true`). */
  readonly shootingStars?: boolean | undefined;
  /** Optional palette override matching the active place backdrop (`'cinder'`, `'cygnus'`, `'place-0'..'place-3'`). */
  readonly shootingStarPalette?: ShootingStarPalette | undefined;
  /** Visual framing variant (`'ambient'` edge-to-edge or `'framed'` bordered stage). */
  readonly variant?: GalacticBackdropVariant | undefined;
  /** Density applied to the optional instrumentation HUD. */
  readonly density?: KitDensity | undefined;
  /** Respects host reduced-motion settings, disabling glint loops, transitions, and shooting stars. */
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

export interface SkyBlendLayer {
  readonly id: number;
  readonly path: string | null;
  readonly active: boolean;
  readonly duration: number;
  readonly delay?: number | undefined;
  readonly easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | undefined;
  readonly mounted: (cx: Context) => void;
}

interface GalacticBackdropRenderOptions extends GalacticBackdropOptions {
  readonly baseOverlays?: readonly SkyBlendLayer[] | undefined;
  readonly starReveal?: StarRevealBreath | null | undefined;
  readonly activeShootingStar?: ActiveShootingStar | null | undefined;
  readonly id: string;
  readonly instance?: ReturnType<typeof galacticBackdropPrimitive.create> | undefined;
}

interface GalacticBackdropState {
  readonly scene: SkyName;
  readonly seed: number | null;
  readonly version: number;
  readonly outgoing: readonly GalacticBackdropOutgoing[];
  readonly stageArmed: boolean;
  readonly motion: GalacticBackdropMotion;
  readonly meteor: { readonly plan: ShootingStarPlan; readonly phase: 'armed' | 'flying' } | null;
  readonly meteorSequence: number;
  readonly viewportWidth: number | null;
  readonly viewportHeight: number | null;
}

interface GalacticBackdropStageSlotProps extends BaseSlotProps {
  readonly stageScene: SkyName;
  readonly stageSeed: number | null;
  readonly stageVersion: number;
}

interface GalacticBackdropLayerSlotProps extends BaseSlotProps {
  readonly planeId: string;
  readonly stageVersion: number;
  readonly assetPath: string;
}

const DEFAULT_ASSET_PREFIX = 'mods/simian-space/sky';
const DEFAULT_VIEWPORT_WIDTH = 960;
const DEFAULT_VIEWPORT_HEIGHT = 540;
const VIEWPORT_QUANTIZE_STEP = 64;
const MAX_OUTGOING_STAGES = 2;
const OPACITY_HIDDEN = 0;
const OPACITY_VISIBLE = 1;
const OPACITY_DISTANT_BREATH = 0.56;
const OPACITY_FOREGROUND_BREATH = 0.42;
const TRANSITION_CLEANUP_BUFFER_MS = 40;
const METEOR_CLEANUP_BUFFER_MS = 60;

/** Creates an external imperative controller handle for `galactic-backdrop`. */
export function createGalacticBackdropController(): GalacticBackdropController {
  return createController<GalacticBackdropApi>();
}

/** Resolves the asset path for one static full-bleed plane of `scene`. */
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

/** Resolves the shared localized star-glint sprite asset path (neutral or spectral-tinted). */
export function resolveGalacticGlintAsset(
  assetPrefix = DEFAULT_ASSET_PREFIX,
  tintSpectrum: number | null = null,
): string {
  if (tintSpectrum !== null) {
    return `${assetPrefix}-glint-s${tintSpectrum}.svg`;
  }
  return `${assetPrefix}-glint.svg`;
}

/** Resolves the color-matched diagonal shooting-star sprite asset path. */
export function resolveGalacticShootingStarAsset(
  palette: ShootingStarPalette,
  trajectorySuffix: string,
  assetPrefix = DEFAULT_ASSET_PREFIX,
): string {
  return `${assetPrefix}-meteor-${palette}-${trajectorySuffix}.svg`;
}

export const galacticBackdropPrimitive = definePrimitive({
  name: 'galactic-backdrop',
  controlled: ['scene', 'seed', 'motion'],
  options: {
    scene: 'string',
    defaultScene: 'string',
    onSceneChange: 'callback',
    seed: 'number',
    defaultSeed: 'number',
    onSeedChange: 'callback',
    motion: 'string',
    defaultMotion: 'string',
    glintCount: 'number',
    transitionMs: 'number',
    shootingStars: 'boolean',
    shootingStarPalette: 'string',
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
    scene: opts.scene ?? opts.defaultScene ?? 'cinder',
    seed: normalizeSeed(opts.seed ?? opts.defaultSeed),
    version: 1,
    outgoing: [],
    stageArmed: true,
    motion: opts.motion ?? opts.defaultMotion ?? 'twinkle',
    meteor: null,
    meteorSequence: 0,
    viewportWidth: opts.viewportWidth ?? null,
    viewportHeight: opts.viewportHeight ?? null,
  }),
  sync: (opts: GalacticBackdropOptions, prev: GalacticBackdropState): GalacticBackdropState => {
    const nextScene = opts.scene !== undefined ? opts.scene : prev.scene;
    const nextSeed = opts.seed !== undefined ? normalizeSeed(opts.seed) : prev.seed;
    const nextMotion = opts.motion !== undefined ? opts.motion : prev.motion;
    const versionChanged = nextScene !== prev.scene || nextSeed !== prev.seed;
    const reduced = opts.reducedMotion === true;
    const canTransition = versionChanged && !reduced && resolveTransitionMs(opts.transitionMs) > 0;
    const allowMeteor = !reduced && nextMotion === 'twinkle' && opts.shootingStars !== false;

    const outgoing = versionChanged
      ? canTransition
        ? appendOutgoingStage(prev.outgoing, {
            scene: prev.scene,
            seed: prev.seed,
            version: prev.version,
          })
        : []
      : reduced
        ? []
        : prev.outgoing;

    return {
      scene: nextScene,
      seed: nextSeed,
      version: versionChanged ? prev.version + 1 : prev.version,
      outgoing,
      stageArmed: versionChanged ? !canTransition : reduced ? true : prev.stageArmed,
      motion: nextMotion,
      meteor: allowMeteor ? prev.meteor : null,
      meteorSequence: prev.meteorSequence,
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
      const prev = ctx.store.get();
      ctx.store.set({
        version: prevVersion + 1,
        outgoing: canTransition
          ? appendOutgoingStage(prev.outgoing, {
              scene: prevScene,
              seed: prevSeed,
              version: prevVersion,
            })
          : [],
        stageArmed: !canTransition,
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
      setMotion: (nextMotion) => {
        ctx.store.set({
          motion: nextMotion,
          ...(nextMotion === 'paused' ? { meteor: null } : {}),
        });
      },
      play: () => {
        ctx.store.set({ motion: 'twinkle' });
      },
      pause: () => {
        ctx.store.set({ motion: 'paused', meteor: null });
      },
      completeTransition: () => {
        const curr = ctx.store.get();
        if (curr.outgoing.length > 0 || !curr.stageArmed) {
          ctx.store.set({ outgoing: [], stageArmed: true });
        }
      },
      armTransition: () => {
        const curr = ctx.store.get();
        if (!curr.stageArmed) {
          ctx.store.set({ stageArmed: true });
        }
      },
      triggerShootingStar: (triggerOpts) => {
        const opts = ctx.options();
        const curr = ctx.store.get();
        if (
          opts.reducedMotion === true ||
          curr.motion !== 'twinkle' ||
          opts.shootingStars === false
        )
          return null;
        const nextSeq = curr.meteorSequence + 1;
        const palette =
          triggerOpts?.palette ??
          opts.shootingStarPalette ??
          resolveShootingStarPalette(curr.scene);
        const vw = opts.viewportWidth ?? curr.viewportWidth ?? DEFAULT_VIEWPORT_WIDTH;
        const vh = opts.viewportHeight ?? curr.viewportHeight ?? DEFAULT_VIEWPORT_HEIGHT;
        const plan = planShootingStar(nextSeq, vw, vh, palette, triggerOpts?.trajectoryIndex);
        ctx.store.set({
          meteor: { plan, phase: 'armed' },
          meteorSequence: nextSeq,
        });
        return plan;
      },
      launchShootingStar: (sequence) => {
        const curr = ctx.store.get();
        if (
          curr.meteor !== null &&
          curr.meteor.plan.sequence === sequence &&
          curr.meteor.phase === 'armed'
        ) {
          ctx.store.set({
            meteor: { plan: curr.meteor.plan, phase: 'flying' },
          });
        }
      },
      clearShootingStar: (sequence) => {
        const curr = ctx.store.get();
        if (curr.meteor === null) return;
        if (sequence === undefined || curr.meteor.plan.sequence === sequence) {
          ctx.store.set({ meteor: null });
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
        'data-transitioning': state.outgoing.length > 0 ? 'true' : 'false',
        'data-meteor-active': state.meteor !== null ? 'true' : 'false',
      }),
    }),
    stage: slot<GalacticBackdropStageSlotProps>({
      role: 'presentation',
      props: {
        stageScene: 'string',
        stageSeed: 'value',
        stageVersion: 'number',
      },
      attrs: (state, { id, props }) => ({
        id: `${id}-stage-v${props.stageVersion}`,
        'data-scene': props.stageScene,
        'data-seed': String(
          props.stageSeed ?? describeSkyPreset(props.stageScene).defaultCatalogSeed,
        ),
        'data-version': String(props.stageVersion),
        'data-armed': state.stageArmed ? 'true' : 'false',
      }),
    }),
    outgoing: slot<GalacticBackdropStageSlotProps>({
      role: 'presentation',
      props: {
        stageScene: 'string',
        stageSeed: 'value',
        stageVersion: 'number',
      },
      present: (state) => state.outgoing.length > 0,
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
        planeId: 'string',
        stageVersion: 'number',
        assetPath: 'string',
      },
      attrs: (_state, { id, props }) => ({
        id: `${id}-stage-v${props.stageVersion}-${props.planeId}`,
        'data-plane': props.planeId,
        'data-asset': props.assetPath,
      }),
    }),
    shootingStars: slot<BaseSlotProps>({
      role: 'presentation',
      attrs: (state) => ({
        'data-meteor-active': state.meteor !== null ? 'true' : 'false',
        'data-meteor-palette': state.meteor !== null ? state.meteor.plan.palette : 'idle',
      }),
    }),
    veil: slot<BaseSlotProps>({
      role: 'presentation',
    }),
    hud: slot<BaseSlotProps, { readonly busy: boolean }>({
      role: 'status',
      state: (state) => ({
        busy: state.outgoing.length > 0,
      }),
      attrs: (state) => ({
        'aria-label': 'Galactic backdrop telemetry',
        'aria-live': 'polite',
        'data-scene': state.scene,
        'data-transitioning': state.outgoing.length > 0 ? 'true' : 'false',
      }),
    }),
  }),
});

/**
 * Renders the procedural `galactic-backdrop` primitive with staggered
 * depth-ordered layer transitions, independent star glints, and a dedicated
 * color-matched periodic shooting-star layer.
 */
export function renderGalacticBackdrop(
  context: KitRenderContext | undefined,
  options: GalacticBackdropRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const effectiveReducedMotion = env.reducedMotion || options.reducedMotion === true;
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
  const assetPrefix = options.assetPrefix ?? DEFAULT_ASSET_PREFIX;
  const glintAssetPath = resolveGalacticGlintAsset(assetPrefix);
  const requestedGlints = options.glintCount ?? DEFAULT_GLINT_COUNT;
  const isTransitioning = !effectiveReducedMotion && state.outgoing.length > 0 && transitionMs > 0;

  const viewportW =
    options.viewportWidth ?? state.viewportWidth ?? context?.canvasWidth ?? DEFAULT_VIEWPORT_WIDTH;
  const viewportH =
    options.viewportHeight ??
    state.viewportHeight ??
    (Math.max(1, Math.round((viewportW * SKY_HEIGHT) / SKY_WIDTH)) || DEFAULT_VIEWPORT_HEIGHT);
  const cover = computeSkyCoverBox(viewportW, viewportH);

  const applyLayerStagger = (
    layerEl: NativeElement,
    planeId: GalacticTransitionStagePlane,
    direction: 'in' | 'out',
  ): void => {
    if (!isTransitioning) return;
    const policy = resolveLayerTransitionPolicy(planeId, direction, transitionMs);
    const targetOpacity =
      direction === 'in'
        ? state.stageArmed
          ? OPACITY_VISIBLE
          : OPACITY_HIDDEN
        : state.stageArmed
          ? OPACITY_HIDDEN
          : OPACITY_VISIBLE;
    layerEl.opacity(targetOpacity).transition('opacity', {
      duration: policy.duration,
      delay: policy.delay,
      easing: policy.easing,
    });
  };

  const applyStarBreath = (layerEl: NativeElement, planeId: GalacticPlaneSpec['id']): void => {
    const breath = options.starReveal;
    if (effectiveReducedMotion || isTransitioning || !breath) return;
    if (planeId === 'distant-stars') {
      layerEl
        .opacity(breath.active ? OPACITY_VISIBLE : OPACITY_DISTANT_BREATH)
        .transition('opacity', {
          duration: breath.distantDuration,
          delay: breath.distantDelay,
          easing: 'ease-out',
        });
    } else if (planeId === 'foreground-stars') {
      layerEl
        .opacity(breath.active ? OPACITY_VISIBLE : OPACITY_FOREGROUND_BREATH)
        .transition('opacity', {
          duration: breath.foregroundDuration,
          delay: breath.foregroundDelay,
          easing: 'ease-out',
        });
    }
  };

  const buildStageLayers = (
    stageScene: SkyName,
    stageSeed: number | null,
    stageVersion: number,
    direction: 'in' | 'out',
  ): NativeElement[] => {
    const isIncoming = direction === 'in';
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
      const planeContent = buildStaticPlaneElement({
        domPrefix: `${options.id}-v${stageVersion}-${plane.id}`,
        assetPath,
        cover,
      });
      const contents = [planeContent];
      if (plane.id === 'base' && isIncoming && !effectiveReducedMotion) {
        for (const overlay of options.baseOverlays ?? []) {
          const layer = buildStaticPlaneElement({
            domPrefix: `${options.id}-blend-${overlay.id}`,
            assetPath:
              overlay.path ?? resolveGalacticLayerAsset(stageScene, plane, stageSeed, assetPrefix),
            cover,
          })
            .opacity(overlay.active ? OPACITY_VISIBLE : OPACITY_HIDDEN)
            .transition('opacity', {
              duration: overlay.duration,
              ...(overlay.delay !== undefined ? { delay: overlay.delay } : {}),
              easing: overlay.easing ?? 'ease-out',
            });
          if (!overlay.active) {
            attachSizeObserver(layer, (size, cx) => {
              if (size.width > 0) overlay.mounted(cx);
            });
          }
          contents.push(layer);
        }
      }
      const layerNode = renderPart({
        instance,
        context,
        part: instance.part('layer', {
          id: planeKey,
          planeId: plane.id,
          stageVersion,
          assetPath,
        }),
        variant,
        reducedMotion: effectiveReducedMotion,
        children: contents,
      });
      if (layerNode !== null) {
        applyLayerStagger(layerNode, plane.id, direction);
        if (isIncoming) {
          applyStarBreath(layerNode, plane.id);
        }
        nodes.push(layerNode);
      }
    }

    if (state.motion === 'twinkle' && !effectiveReducedMotion) {
      const glints = selectSkyGlints(stageScene, stageSeed, requestedGlints);
      if (glints.length > 0) {
        const glintElements: NativeElement[] = [];
        for (const glint of glints) {
          const box = projectGlintBox(glint, cover);
          if (
            box.left + box.size <= 0 ||
            box.top + box.size <= 0 ||
            box.left >= viewportW ||
            box.top >= viewportH
          )
            continue;
          glintElements.push(
            buildGlintElement({
              domId: `${options.id}-v${stageVersion}-glint-${glint.id}`,
              glintAssetPath: resolveGalacticGlintAsset(assetPrefix, glint.tintSpectrum),
              glint,
              box,
              animate: isIncoming,
            }),
          );
        }
        const glintLayer = renderPart({
          instance,
          context,
          part: instance.part('layer', {
            id: `v${stageVersion}-glints`,
            planeId: 'glints',
            stageVersion,
            assetPath: glintAssetPath,
          }),
          variant,
          reducedMotion: effectiveReducedMotion,
          children: glintElements,
        });
        if (glintLayer !== null) {
          applyLayerStagger(glintLayer, 'glints', direction);
          nodes.push(glintLayer);
        }
      }
    }

    return nodes;
  };

  const children: NativeElement[] = [];

  if (!effectiveReducedMotion) {
    for (const prevStage of state.outgoing) {
      const outgoingStage = renderPart({
        instance,
        context,
        part: instance.part('outgoing', {
          id: `v${prevStage.version}`,
          stageScene: prevStage.scene,
          stageSeed: prevStage.seed,
          stageVersion: prevStage.version,
        }),
        variant,
        reducedMotion: effectiveReducedMotion,
        children: buildStageLayers(prevStage.scene, prevStage.seed, prevStage.version, 'out'),
      });
      if (outgoingStage !== null) {
        children.push(outgoingStage);
      }
    }
  }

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
    children: buildStageLayers(state.scene, state.seed, state.version, 'in'),
  });
  if (activeStage !== null) {
    if (isTransitioning && !state.stageArmed) {
      const targetVersion = state.version;
      attachSizeObserver(activeStage, (size, cx) => {
        if (size.width <= 0) return;
        const curr = instance.getState();
        if (curr.version !== targetVersion || curr.stageArmed) return;
        instance.api.armTransition();
        if (typeof cx.notify === 'function') cx.notify();
        if (typeof cx.spawn === 'function') {
          cx.spawn(async (task) => {
            await task.sleep(transitionMs + TRANSITION_CLEANUP_BUFFER_MS);
            if (instance.getState().version === targetVersion) {
              instance.api.completeTransition();
              if (typeof task.notify === 'function') task.notify();
            }
          });
        }
      });
    }
    children.push(activeStage);
  }

  // Dedicated shooting-star layer (above stars and glints, below contrast veil).
  const allowShootingStars =
    !effectiveReducedMotion && state.motion === 'twinkle' && options.shootingStars !== false;
  const activeMeteor: ActiveShootingStar | null = allowShootingStars
    ? (options.activeShootingStar ??
      (state.meteor !== null
        ? {
            plan: state.meteor.plan,
            phase: state.meteor.phase,
            onMounted: (cx) => {
              const seq = state.meteor?.plan.sequence;
              const flightMs = state.meteor?.plan.flightMs ?? 560;
              if (seq === undefined) return;
              instance.api.launchShootingStar(seq);
              if (typeof cx.notify === 'function') cx.notify();
              if (typeof cx.spawn === 'function') {
                cx.spawn(async (task) => {
                  await task.sleep(flightMs + METEOR_CLEANUP_BUFFER_MS);
                  instance.api.clearShootingStar(seq);
                  if (typeof task.notify === 'function') task.notify();
                });
              }
            },
          }
        : null))
    : null;

  const shootingStarChildren: NativeElement[] = [];
  if (activeMeteor !== null) {
    shootingStarChildren.push(
      buildShootingStarElement({
        domPrefix: `${options.id}-meteor-${activeMeteor.plan.sequence}`,
        assetPath: resolveGalacticShootingStarAsset(
          activeMeteor.plan.palette,
          activeMeteor.plan.trajectorySuffix,
          assetPrefix,
        ),
        meteor: activeMeteor,
      }),
    );
  }
  const shootingStarLayer = renderPart({
    instance,
    context,
    part: instance.part('shootingStars'),
    variant,
    reducedMotion: effectiveReducedMotion,
    children: shootingStarChildren,
  });
  if (shootingStarLayer !== null) {
    children.push(shootingStarLayer);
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

function buildStaticPlaneElement(input: {
  readonly domPrefix: string;
  readonly assetPath: string;
  readonly cover: ReturnType<typeof computeSkyCoverBox>;
}): NativeElement {
  const { cover } = input;
  return image(input.assetPath)
    .id(`${input.domPrefix}-img`)
    .absolute()
    .left(cover.centerLeft)
    .top(cover.centerTop)
    .w(cover.width)
    .h(cover.height);
}

function buildGlintElement(input: {
  readonly domId: string;
  readonly glintAssetPath: string;
  readonly glint: GalacticGlintSpec;
  readonly box: ReturnType<typeof projectGlintBox>;
  readonly animate: boolean;
}): NativeElement {
  const { box } = input;
  const el = image(input.glintAssetPath)
    .id(input.domId)
    .absolute()
    .left(box.left)
    .top(box.top)
    .w(box.size)
    .h(box.size)
    .opacity(input.glint.fromOpacity);
  if (input.animate) {
    el.loop('opacity', {
      from: input.glint.fromOpacity,
      to: input.glint.toOpacity,
      period: input.glint.periodMs,
      easing: input.glint.easing,
    });
  }
  return el;
}

function buildShootingStarElement(input: {
  readonly domPrefix: string;
  readonly assetPath: string;
  readonly meteor: ActiveShootingStar;
}): NativeElement {
  const { plan, phase, onMounted } = input.meteor;
  const flying = phase === 'flying';

  // Attach `.transition()` on both the armed and flying frames so GPUI
  // registers the starting coordinates/opacity before the target flips.
  const sprite = image(input.assetPath)
    .id(`${input.domPrefix}-sprite`)
    .w(plan.width)
    .h(plan.height)
    .opacity(flying ? OPACITY_VISIBLE : OPACITY_HIDDEN)
    .transition('opacity', {
      duration: plan.fadeInMs,
      easing: 'ease-out',
    });

  const carrier = div()
    .id(input.domPrefix)
    .absolute()
    .left(flying ? plan.endLeft : plan.startLeft)
    .top(flying ? plan.endTop : plan.startTop)
    .w(plan.width)
    .h(plan.height)
    .opacity(flying ? OPACITY_HIDDEN : OPACITY_VISIBLE)
    .transition('left', { duration: plan.flightMs, easing: 'ease-out' })
    .transition('top', { duration: plan.flightMs, easing: 'ease-out' })
    .transition('opacity', {
      duration: plan.fadeOutMs,
      delay: plan.fadeOutDelayMs,
      easing: 'ease-in',
    })
    .child(sprite);

  if (!flying && onMounted !== undefined) {
    attachSizeObserver(carrier, (size, cx) => {
      if (size.width > 0) onMounted(cx);
    });
  }

  return carrier;
}

function buildTelemetry(
  state: GalacticBackdropState,
  opts: GalacticBackdropOptions,
): GalacticBackdropTelemetry {
  const preset = describeSkyPreset(state.scene);
  const planes = resolveGalacticPlanes(state.scene);
  const prefix = opts.assetPrefix ?? DEFAULT_ASSET_PREFIX;
  const reducedMotion = opts.reducedMotion === true;
  const transitionMs = resolveTransitionMs(opts.transitionMs);
  const activeGlintSpecs =
    !reducedMotion && state.motion === 'twinkle'
      ? selectSkyGlints(state.scene, state.seed, opts.glintCount ?? DEFAULT_GLINT_COUNT)
      : [];
  const activeGlints = activeGlintSpecs.length;
  const coloredGlints = activeGlintSpecs.filter((g) => g.tintSpectrum !== null).length;
  const latestOutgoing = state.outgoing.at(-1) ?? null;
  const meteorActive = !reducedMotion && state.motion === 'twinkle' && state.meteor !== null;
  return {
    scene: state.scene,
    title: preset.title,
    seed: state.seed ?? preset.defaultCatalogSeed,
    customSeed: state.seed !== null,
    version: state.version,
    transitioning: latestOutgoing !== null && !reducedMotion,
    outgoingScene: latestOutgoing !== null && !reducedMotion ? latestOutgoing.scene : null,
    outgoingVersion: latestOutgoing !== null && !reducedMotion ? latestOutgoing.version : null,
    motion: state.motion,
    effectiveMotion: reducedMotion ? 'static' : state.motion,
    transitionMs,
    reducedMotion,
    layerCount: planes.length,
    glintCount: activeGlints,
    coloredGlintCount: coloredGlints,
    meteorActive,
    meteorCount: state.meteorSequence,
    meteorPalette: meteorActive && state.meteor !== null ? state.meteor.plan.palette : null,
    layerPaths: planes.map((plane) =>
      resolveGalacticLayerAsset(state.scene, plane, state.seed, prefix, opts.resolveLayerSrc),
    ),
    glintAssetPath: resolveGalacticGlintAsset(prefix),
  };
}

function formatTelemetryReadout(t: GalacticBackdropTelemetry): string {
  const motionLabel =
    t.effectiveMotion === 'twinkle' ? `${t.glintCount} glints` : t.effectiveMotion;
  const transitionLabel =
    t.transitioning && t.outgoingScene !== null ? ` | xfade ${t.outgoingScene}->${t.scene}` : '';
  const meteorLabel =
    t.meteorActive && t.meteorPalette !== null ? ` | meteor ${t.meteorPalette}` : '';
  return `${t.title} · seed ${t.seed} · v${t.version} · ${t.layerCount} layers · ${motionLabel}${transitionLabel}${meteorLabel}`;
}

function appendOutgoingStage(
  existing: readonly GalacticBackdropOutgoing[],
  entry: GalacticBackdropOutgoing,
): readonly GalacticBackdropOutgoing[] {
  const filtered = existing.filter((stage) => stage.version !== entry.version);
  return [...filtered, entry].slice(-MAX_OUTGOING_STAGES);
}

function normalizeSeed(raw: number | null | undefined): number | null {
  if (raw === undefined || raw === null || !Number.isFinite(raw)) return null;
  return Math.trunc(raw) >>> 0;
}

function resolveTransitionMs(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return DEFAULT_TRANSITION_MS;
  return Math.max(0, Math.round(raw));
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
