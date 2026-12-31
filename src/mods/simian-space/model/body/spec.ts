/**
 * Specification, deterministic mappings, and pure data contracts for generated celestial bodies.
 * Planets and moons share one specification and generator at different sizes and roles.
 */

export type GeneratedBodyBiome = 'verdant' | 'arid' | 'ocean' | 'ice' | 'gas';

export type GeneratedModelSizeBand = 'small' | 'medium' | 'large' | 'frontier';

export type GeneratedBodySizePx = 16 | 32 | 96 | 256;

export const GENERATED_BODY_SIZES: readonly GeneratedBodySizePx[] = [16, 32, 96, 256];

export const GENERATED_BIOMES: readonly GeneratedBodyBiome[] = [
  'verdant',
  'arid',
  'ocean',
  'ice',
  'gas',
];

export const GENERATED_MODEL_SIZES: readonly (GeneratedModelSizeBand | null)[] = [
  'small',
  'medium',
  'large',
  'frontier',
  null,
];

export const GENERATED_TOKEN_RATES: readonly (number | null)[] = [null, 0, 20, 80, 220];

export const GENERATED_CONTEXT_PRESETS: readonly (number | null)[] = [null, 0, 0.25, 0.55, 0.85, 1];

export const GENERATED_SEED_PRESETS: readonly number[] = [42, 7, 137, 901];

export const GENERATED_MOON_COUNTS: readonly number[] = [0, 1, 3, 6];

/** Sphere radius as a fraction of the square pixel canvas (leaves room for glow and rings inside `size`). */
export const SPHERE_RADIUS_FRAC = 0.37;

/** Width multiplier for tilted planetary ring PNGs relative to sphere slot size. */
export const RING_WIDTH_FRAC = 1.0;

/** Content-key version for generated body PNGs; bump whenever PNG encoding changes. */
export const BODY_PNG_ENCODER_VERSION = 'v2';

export type LiveSphereSizePx = 32 | 96 | 256;
export type LiveSphereFps = 10 | 15 | 20 | 30 | 60;
export type LiveMapResolution = '128x64' | '256x128' | '512x256';

export const LIVE_SPHERE_SIZES: readonly LiveSphereSizePx[] = [32, 96, 256];
export const LIVE_SPHERE_FPS_OPTIONS: readonly LiveSphereFps[] = [10, 15, 20, 30, 60];
export const LIVE_MAP_RESOLUTIONS: readonly LiveMapResolution[] = ['128x64', '256x128', '512x256'];

export interface GeneratedBodySpec {
  /** Deterministic identity seed driving terrain, clouds, and storm placement. */
  readonly seed: number;
  /** Target slot size in logical pixels (16, 32, 96, or 256). */
  readonly size: number;
  /** Context used share in [0, 1], or null when not reported. Drives cloud cover. */
  readonly contextShare: number | null;
  /** Model size band, or null when not reported. Drives rendered diameter inside the slot. */
  readonly modelSize: GeneratedModelSizeBand | null;
  /** Token rate in tokens/sec (0 = idle), or null when not reported. Drives moon orbit speed. */
  readonly tokenRate: number | null;
  /** Surface biome. */
  readonly biome: GeneratedBodyBiome;
  /** Planetary rings toggle. */
  readonly rings: boolean;
  /** Whether this body is rendered as a moon (smaller helper) or primary planet. */
  readonly role?: 'planet' | 'moon';
}

export const DEFAULT_GENERATED_BODY_SPEC: GeneratedBodySpec = {
  seed: 42,
  size: 256,
  contextShare: 0.4,
  modelSize: 'large',
  tokenRate: 80,
  biome: 'verdant',
  rings: false,
  role: 'planet',
};

export interface GeneratedMoonProfile {
  readonly id: string;
  readonly seedOffset: number;
  readonly biome: GeneratedBodyBiome;
  readonly slotSize: number;
  readonly modelSize: GeneratedModelSizeBand | null;
  readonly contextShare: number | null;
}

/** Distinct helper moon profiles driven through the same body generator at varied sizes and cloud covers. */
export const GENERATED_MOON_PROFILES: readonly GeneratedMoonProfile[] = [
  { id: 'm1', seedOffset: 97, biome: 'ice', slotSize: 22, modelSize: 'small', contextShare: 0.15 },
  {
    id: 'm2',
    seedOffset: 193,
    biome: 'arid',
    slotSize: 30,
    modelSize: 'medium',
    contextShare: 0.55,
  },
  {
    id: 'm3',
    seedOffset: 307,
    biome: 'ocean',
    slotSize: 38,
    modelSize: 'large',
    contextShare: 0.92,
  },
  { id: 'm4', seedOffset: 419, biome: 'verdant', slotSize: 28, modelSize: null, contextShare: 0 },
  { id: 'm5', seedOffset: 541, biome: 'gas', slotSize: 24, modelSize: 'small', contextShare: null },
  {
    id: 'm6',
    seedOffset: 673,
    biome: 'arid',
    slotSize: 36,
    modelSize: 'frontier',
    contextShare: 0.72,
  },
];

export interface GeneratedBodyPixelPaths {
  readonly surface: string;
  readonly cumulus: string;
  readonly overcast: string;
  readonly ringBack: string | null;
  readonly ringFront: string | null;
  readonly ringWidth: number;
  readonly ringHeight: number;
}

export interface GeneratedMoonAssetEntry {
  readonly id: string;
  readonly pixels: GeneratedBodyPixelPaths;
}

export interface GeneratedBodyTimingRecord {
  readonly size: GeneratedBodySizePx;
  readonly surfaceMs: number;
  readonly cloudMs: number;
  readonly ringMs: number;
  readonly writeMs: number;
  readonly totalBytes: number;
}

export interface GeneratedBodyBundle {
  readonly specKey: string;
  readonly pixels: Readonly<Record<GeneratedBodySizePx, GeneratedBodyPixelPaths>>;
  readonly moons: readonly GeneratedMoonAssetEntry[];
  readonly timings: readonly GeneratedBodyTimingRecord[];
  readonly orbitSpinSvg: string;
}

/** Clamps a finite number into [min, max]. */
export function clampUnit(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Maps a model size band to a diameter scale factor inside its slot.
 * Unknown ("not reported") uses a neutral scale paired with a dashed caliper cue.
 */
export function modelSizeScale(modelSize: GeneratedModelSizeBand | null): number {
  switch (modelSize) {
    case 'small':
      return 0.72;
    case 'medium':
      return 0.84;
    case 'large':
      return 0.94;
    case 'frontier':
      return 1.0;
    case null:
      return 0.84;
  }
}

/** Computes the rendered diameter in pixels for a body inside its slot. */
export function effectiveDiameterPx(
  spec: Pick<GeneratedBodySpec, 'size' | 'modelSize' | 'role'>,
): number {
  const baseScale = modelSizeScale(spec.modelSize);
  const roleScale = spec.role === 'moon' ? 0.88 : 1.0;
  return Math.max(8, Math.round(spec.size * baseScale * roleScale));
}

/**
 * Maps a moon's token rate (tok/s) to an orbital spin period in milliseconds, or null when still.
 * Idle (`0`) and not reported (`null`) both return null here and are distinguished visually by
 * orbit track style and marker fill.
 */
export function orbitalPeriodMs(tokenRate: number | null): number | null {
  if (tokenRate === null || !Number.isFinite(tokenRate) || tokenRate <= 0) {
    return null;
  }
  const normalized = clampUnit(tokenRate, 1, 400);
  const ms = Math.round(14500 / (1 + (normalized / 24) ** 0.82));
  return clampUnit(ms, 900, 14000);
}

/**
 * Splits `contextShare` into two independent opacity channels so one static cloud layer
 * plus one overcast deck can transition smoothly from clear surface (0) to full cover (1)
 * with zero image regeneration.
 */
export function cloudOpacities(contextShare: number | null): {
  readonly cumulusOpacity: number;
  readonly overcastOpacity: number;
  readonly notReported: boolean;
} {
  if (contextShare === null || !Number.isFinite(contextShare)) {
    return { cumulusOpacity: 0, overcastOpacity: 0, notReported: true };
  }
  const s = clampUnit(contextShare, 0, 1);
  const cumulusOpacity = clampUnit(s / 0.72, 0, 1);
  const overcastOpacity = s <= 0.48 ? 0 : clampUnit((s - 0.48) / 0.52, 0, 1);
  return { cumulusOpacity, overcastOpacity, notReported: false };
}

/** Stable cache key for surface geometry (independent of `contextShare` and `tokenRate`). */
export function surfaceCacheKey(
  spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
  size: number,
  extra = '',
): string {
  const s = Math.trunc(spec.seed) >>> 0;
  const r = spec.rings ? 'r1' : 'r0';
  return `${spec.biome}_s${s}_${size}_${r}_${BODY_PNG_ENCODER_VERSION}${extra ? `_${extra}` : ''}`;
}

/** Stable cache key for the cloud pair (depends only on seed and pixel size). */
export function cloudCacheKey(seed: number, size: number): string {
  const s = Math.trunc(seed) >>> 0;
  return `clouds_s${s}_${size}_${BODY_PNG_ENCODER_VERSION}`;
}

/** Human-readable label for a model size band. */
export function formatModelSize(modelSize: GeneratedModelSizeBand | null): string {
  if (modelSize === null) return 'Not reported';
  switch (modelSize) {
    case 'small':
      return 'Small (8B)';
    case 'medium':
      return 'Medium (32B)';
    case 'large':
      return 'Large (200B)';
    case 'frontier':
      return 'Frontier';
  }
}

/** Human-readable label for context share. */
export function formatContextShare(contextShare: number | null): string {
  if (contextShare === null) return 'Not reported';
  return `${Math.round(clampUnit(contextShare, 0, 1) * 100)}%`;
}

/** High-resolution timer in ms using host `performance.now()` when available, falling back to `Date.now()`. */
export function nowPerfMs(): number {
  const perf = (globalThis as { readonly performance?: { readonly now?: () => number } })
    .performance;
  if (typeof perf?.now === 'function') {
    return perf.now();
  }
  return Date.now();
}

/** Human-readable label for token rate. */
export function formatTokenRate(tokenRate: number | null): string {
  if (tokenRate === null) return 'Not reported';
  if (tokenRate <= 0) return 'Idle (0 tok/s)';
  return `${Math.round(tokenRate)} tok/s`;
}

/**
 * Formats a numeric readout with fixed decimal places and left-padded fixed character width
 * so live Debug screen numbers never jitter or shift sibling layouts.
 */
export function formatFixedReadout(
  value: number,
  decimals: number,
  width: number,
  unit = '',
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const digits = safe.toFixed(decimals).padStart(width, ' ');
  return unit.length > 0 ? `${digits} ${unit}` : digits;
}

/** Formats a duration in milliseconds with fixed 1-decimal width (` 12.0 ms`, `  0.4 ms`). */
export function formatMs(ms: number): string {
  return formatFixedReadout(ms, 1, 5, 'ms');
}

/** Formats a byte size in kibibytes with fixed 1-decimal width (`   1.5 KB`, ` 256.1 KB`). */
export function formatKb(bytes: number): string {
  return formatFixedReadout(bytes / 1024, 1, 6, 'KB');
}

/** Formats a frame rate with fixed 1-decimal width (` 0.0`, `22.1`, `60.0`). */
export function formatFps(fps: number): string {
  return formatFixedReadout(fps, 1, 4);
}

/** Formats an angle in degrees with fixed 3-character integer width (`  0°`, ` 92°`, `359°`). */
export function formatDegrees(degrees: number): string {
  const normalized = ((Math.round(degrees) % 360) + 360) % 360;
  return `${formatFixedReadout(normalized, 0, 3)}°`;
}
