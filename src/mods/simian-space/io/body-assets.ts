/**
 * Disk persistence and timing telemetry for runtime-generated body PNGs and live sphere frames.
 *
 * Writes static PNGs under `${appHome()}/data/simian-space/bodies/` using content-keyed filenames,
 * and streams live sphere PAM (`P7` RGBA) frames under `${appHome()}/data/simian-space/live/`
 * (kept to at most 2 active frame files on disk per stream for flicker-free double buffering).
 * No-op during `herdr-app check`.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'fs/promises' rather than 'node:fs/promises'.
import { mkdir, unlink, writeFile } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'path' rather than 'node:path'.
import { join } from 'path';
import { encodePamRgba, renderStaticGlowOverlayRgba } from '../model/body/live-sphere.ts';
import type { EquirectangularDiffuseMap } from '../model/body/onion.ts';
import { GENERATED_BIOME_PALETTES } from '../model/body/palettes.ts';
import { generatePixelBodyPngsAsync } from '../model/body/pixels.ts';
import { encodeRgbaPng, verifyPngBytes } from '../model/body/png.ts';
import {
  BODY_PNG_ENCODER_VERSION,
  cloudCacheKey,
  GENERATED_BODY_SIZES,
  GENERATED_MOON_PROFILES,
  type GeneratedBodyBundle,
  type GeneratedBodyPixelPaths,
  type GeneratedBodySizePx,
  type GeneratedBodySpec,
  type GeneratedBodyTimingRecord,
  type GeneratedMoonAssetEntry,
  nowPerfMs,
  surfaceCacheKey,
} from '../model/body/spec.ts';
import { renderSphereSurfaceRgba } from '../model/body/sphere-surface.ts';

const DATA_REL_DIR = 'data/simian-space/bodies';
const LIVE_REL_DIR = 'data/simian-space/live';
const MOON_ASSET_SIZE_PX = 32;
const MAX_KEPT_LIVE_FRAMES = 2;

export class GeneratedBodyAssetStore {
  private dirReady = false;
  private liveDirReady = false;
  private readonly written = new Set<string>();
  private readonly bundles = new Map<string, GeneratedBodyBundle>();
  private readonly liveFrameRings = new Map<string, string[]>();
  private liveFrameSeq = 0;
  private lastFlatMapFile: string | null = null;
  private orbitSvgPath: string | null = null;

  /**
   * Generates (or returns cached) computed-pixel PNGs across 16/32/96/256px plus 6 distinct
   * per-moon assets. Excludes `contextShare` and `tokenRate` from the cache key because
   * cloud cover and orbit speed update live without regenerating images.
   */
  async prepareForSpec(
    spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<GeneratedBodyBundle | null> {
    if (checking()) return null;
    const key = surfaceCacheKey(spec, 0);
    const cached = this.bundles.get(key);
    if (cached !== undefined) return cached;

    const orbitSpinSvg = await this.ensureOrbitSpinSvg();
    const { pixels, timings } = await this.preparePlanetSizes(spec, yieldFn);
    const moons = await this.prepareMoonAssets(spec.seed, yieldFn);

    const bundle: GeneratedBodyBundle = {
      specKey: key,
      pixels,
      moons,
      timings,
      orbitSpinSvg,
    };
    this.bundles.set(key, bundle);
    return bundle;
  }

  /** Ensures a compact 32px surface PNG exists for stress-testing varied seeds and biomes. */
  async ensureStressSurface(
    spec: Pick<GeneratedBodySpec, 'seed' | 'biome'>,
    size: number,
  ): Promise<string | null> {
    if (checking()) return null;
    const key = `stress-${spec.biome}-s${spec.seed >>> 0}-${size}-${BODY_PNG_ENCODER_VERSION}.png`;
    if (this.written.has(key)) return relPath(key);
    const rgba = renderSphereSurfaceRgba(spec, size);
    const png = encodeRgbaPng(size, size, rgba);
    return await this.writeVerifiedPng(key, png, size, size);
  }

  /**
   * Ensures ONE static atmospheric glow overlay PAM (`P7` RGBA) exists for `(size, biome)`.
   * Written once and never rewritten while turning so the halo cannot strobe.
   */
  async ensureLiveGlowOverlay(
    size: number,
    biome: GeneratedBodySpec['biome'],
  ): Promise<string | null> {
    if (checking()) return null;
    const fileName = `glow-${biome}-${size}.pam`;
    if (this.written.has(fileName)) return relPath(fileName);
    const rgba = renderStaticGlowOverlayRgba(size, GENERATED_BIOME_PALETTES[biome].rim);
    const pam = encodePamRgba(size, size, rgba);
    return await this.writeOnce(fileName, pam);
  }

  /**
   * Writes one live sphere PAM (`P7` RGBA) frame under `data/simian-space/live/` with a fresh
   * filename so `image()` picks it up immediately, and unlinks any frame older than the active
   * double-buffer pair for that stream `tag` (keeping at most 2 files per stream on disk).
   */
  async writeLiveFrame(
    pamBytes: Uint8Array,
    tag: string,
  ): Promise<{ readonly path: string; readonly writeMs: number; readonly bytes: number } | null> {
    if (checking()) return null;
    const dir = await this.ensureLiveDir();
    this.liveFrameSeq += 1;
    const fileName = `f-${tag}-${this.liveFrameSeq}.pam`;
    const fullPath = join(dir, fileName);

    const t0 = nowPerfMs();
    await writeFile(fullPath, pamBytes);
    const writeMs = nowPerfMs() - t0;

    let ring = this.liveFrameRings.get(tag);
    if (ring === undefined) {
      ring = [];
      this.liveFrameRings.set(tag, ring);
    }
    ring.push(fileName);
    while (ring.length > MAX_KEPT_LIVE_FRAMES) {
      const stale = ring.shift();
      if (stale !== undefined) {
        unlink(join(dir, stale)).catch(() => {});
      }
    }

    return {
      path: liveRelPath(fileName),
      writeMs,
      bytes: pamBytes.length,
    };
  }

  /** Unlinks tracked live frame files whose stream tag matches `prefix` (or all streams when omitted). */
  cleanupLiveStreams(prefix?: string): void {
    if (checking() || !this.liveDirReady) return;
    const dir = absLiveDir();
    for (const [tag, ring] of [...this.liveFrameRings.entries()]) {
      if (prefix !== undefined && !tag.startsWith(prefix)) continue;
      while (ring.length > 0) {
        const stale = ring.pop();
        if (stale !== undefined) {
          unlink(join(dir, stale)).catch(() => {});
        }
      }
      this.liveFrameRings.delete(tag);
    }
  }

  /**
   * Writes the flat equirectangular diffuse map preview as PAM (`P7` RGBA) once per build or
   * live edit, unlinking the previous preview file cleanly.
   */
  async writeLiveDiffuseMapPreview(
    mapKey: string,
    map: EquirectangularDiffuseMap,
  ): Promise<{ readonly path: string; readonly bytes: number } | null> {
    if (checking()) return null;
    const dir = await this.ensureLiveDir();
    const pam = encodePamRgba(map.width, map.height, map.rgba);
    const fileName = `map-${mapKey}-v${map.version}.pam`;
    await writeFile(join(dir, fileName), pam);

    if (this.lastFlatMapFile !== null && this.lastFlatMapFile !== fileName) {
      const prev = this.lastFlatMapFile;
      unlink(join(dir, prev)).catch(() => {});
    }
    this.lastFlatMapFile = fileName;

    return {
      path: liveRelPath(fileName),
      bytes: pam.length,
    };
  }

  /** Removes tracked live frame and flat-map preview files from disk when the Debug view closes. */
  cleanupLiveFrames(): void {
    if (checking() || !this.liveDirReady) return;
    const dir = absLiveDir();
    this.cleanupLiveStreams();
    if (this.lastFlatMapFile !== null) {
      const prev = this.lastFlatMapFile;
      this.lastFlatMapFile = null;
      unlink(join(dir, prev)).catch(() => {});
    }
  }

  private async preparePlanetSizes(
    spec: Pick<GeneratedBodySpec, 'seed' | 'biome' | 'rings'>,
    yieldFn: () => Promise<void>,
  ): Promise<{
    readonly pixels: Readonly<Record<GeneratedBodySizePx, GeneratedBodyPixelPaths>>;
    readonly timings: readonly GeneratedBodyTimingRecord[];
  }> {
    const pixels = {} as Record<GeneratedBodySizePx, GeneratedBodyPixelPaths>;
    const timings: GeneratedBodyTimingRecord[] = [];

    for (const size of GENERATED_BODY_SIZES) {
      await yieldFn();
      const surfKey = surfaceCacheKey(spec, size);
      const cKey = cloudCacheKey(spec.seed, size);

      const px = await generatePixelBodyPngsAsync(spec, size, yieldFn);
      const tW0 = nowPerfMs();
      const surface = await this.writeVerifiedPng(`surf-${surfKey}.png`, px.surfacePng, size, size);
      const cumulus = await this.writeVerifiedPng(`cum-${cKey}.png`, px.cumulusPng, size, size);
      const overcast = await this.writeVerifiedPng(`over-${cKey}.png`, px.overcastPng, size, size);
      const ringBack =
        px.ringBackPng !== null
          ? await this.writeVerifiedPng(
              `rb-${surfKey}.png`,
              px.ringBackPng,
              px.ringWidth,
              px.ringHeight,
            )
          : null;
      const ringFront =
        px.ringFrontPng !== null
          ? await this.writeVerifiedPng(
              `rf-${surfKey}.png`,
              px.ringFrontPng,
              px.ringWidth,
              px.ringHeight,
            )
          : null;
      const writeMs = nowPerfMs() - tW0;

      pixels[size] = {
        surface,
        cumulus,
        overcast,
        ringBack,
        ringFront,
        ringWidth: px.ringWidth,
        ringHeight: px.ringHeight,
      };

      const totalBytes =
        px.surfacePng.length +
        px.cumulusPng.length +
        px.overcastPng.length +
        (px.ringBackPng?.length ?? 0) +
        (px.ringFrontPng?.length ?? 0);

      timings.push({
        size,
        surfaceMs: px.surfaceMs,
        cloudMs: px.cloudMs,
        ringMs: px.ringMs,
        writeMs,
        totalBytes,
      });
    }

    return { pixels, timings };
  }

  private async prepareMoonAssets(
    baseSeed: number,
    yieldFn: () => Promise<void>,
  ): Promise<readonly GeneratedMoonAssetEntry[]> {
    const moons: GeneratedMoonAssetEntry[] = [];
    for (const profile of GENERATED_MOON_PROFILES) {
      await yieldFn();
      const moonSpec = {
        seed: baseSeed + profile.seedOffset,
        biome: profile.biome,
        rings: false,
      };
      const mSurfKey = surfaceCacheKey(moonSpec, MOON_ASSET_SIZE_PX);
      const mCloudKey = cloudCacheKey(moonSpec.seed, MOON_ASSET_SIZE_PX);
      const mPx = await generatePixelBodyPngsAsync(moonSpec, MOON_ASSET_SIZE_PX, yieldFn);
      const surface = await this.writeVerifiedPng(
        `surf-${mSurfKey}.png`,
        mPx.surfacePng,
        MOON_ASSET_SIZE_PX,
        MOON_ASSET_SIZE_PX,
      );
      const cumulus = await this.writeVerifiedPng(
        `cum-${mCloudKey}.png`,
        mPx.cumulusPng,
        MOON_ASSET_SIZE_PX,
        MOON_ASSET_SIZE_PX,
      );
      const overcast = await this.writeVerifiedPng(
        `over-${mCloudKey}.png`,
        mPx.overcastPng,
        MOON_ASSET_SIZE_PX,
        MOON_ASSET_SIZE_PX,
      );

      moons.push({
        id: profile.id,
        pixels: {
          surface,
          cumulus,
          overcast,
          ringBack: null,
          ringFront: null,
          ringWidth: mPx.ringWidth,
          ringHeight: mPx.ringHeight,
        },
      });
    }
    return moons;
  }

  private async ensureDir(): Promise<string> {
    const dir = absDataDir();
    if (!this.dirReady) {
      await mkdir(dir, { recursive: true });
      this.dirReady = true;
    }
    return dir;
  }

  private async ensureLiveDir(): Promise<string> {
    const dir = absLiveDir();
    if (!this.liveDirReady) {
      await mkdir(dir, { recursive: true });
      this.liveDirReady = true;
    }
    return dir;
  }

  private async writeOnce(fileName: string, data: Uint8Array): Promise<string> {
    const rel = relPath(fileName);
    if (this.written.has(fileName)) return rel;
    const dir = await this.ensureDir();
    await writeFile(join(dir, fileName), data);
    this.written.add(fileName);
    return rel;
  }

  private async writeVerifiedPng(
    fileName: string,
    data: Uint8Array,
    width: number,
    height: number,
  ): Promise<string> {
    const check = verifyPngBytes(data, width, height);
    if (!check.ok) {
      throw new Error(`PNG verification failed for ${fileName}: ${check.reason ?? 'invalid PNG'}`);
    }
    return await this.writeOnce(fileName, data);
  }

  private async ensureOrbitSpinSvg(): Promise<string> {
    if (this.orbitSvgPath !== null) return this.orbitSvgPath;
    this.orbitSvgPath = await this.writeOnce('orbit-spin.svg', utf8Bytes(buildOrbitSpinSvg()));
    return this.orbitSvgPath;
  }
}

function absDataDir(): string {
  return join(appHome(), 'data', 'simian-space', 'bodies');
}

function absLiveDir(): string {
  return join(appHome(), 'data', 'simian-space', 'live');
}

function relPath(fileName: string): string {
  return `${DATA_REL_DIR}/${fileName}`;
}

function liveRelPath(fileName: string): string {
  return `${LIVE_REL_DIR}/${fileName}`;
}

function utf8Bytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    out[i] = text.charCodeAt(i) & 0xff;
  }
  return out;
}

function buildOrbitSpinSvg(): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
    '  <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="4 6" opacity="0.5"/>',
    '  <path d="M 50 8 A 42 42 0 0 1 86.37 29" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    '  <circle cx="50" cy="8" r="3.4" fill="currentColor"/>',
    '</svg>',
  ].join('\n');
}
