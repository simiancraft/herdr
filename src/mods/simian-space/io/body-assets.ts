/**
 * Disk persistence and timing telemetry for runtime-generated body PNGs.
 *
 * Writes PNGs and the monochrome spin-orbit SVG strictly under `${appHome()}/data/simian-space/bodies/`
 * using content-keyed filenames (because GPUI caches `image(path)` by path under `data/`).
 * No-op during `herdr-app check`.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'fs/promises' rather than 'node:fs/promises'.
import { mkdir, writeFile } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'path' rather than 'node:path'.
import { join } from 'path';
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
const MOON_ASSET_SIZE_PX = 32;

export class GeneratedBodyAssetStore {
  private dirReady = false;
  private readonly written = new Set<string>();
  private readonly bundles = new Map<string, GeneratedBodyBundle>();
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

function relPath(fileName: string): string {
  return `${DATA_REL_DIR}/${fileName}`;
}

function utf8Bytes(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

/** Monochrome orbital ring and moon dot SVG for native `svg(path).spin(periodMs)`. */
function buildOrbitSpinSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
  <circle cx="80" cy="80" r="68" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-opacity="0.35"/>
  <circle cx="148" cy="80" r="6.5" fill="#ffffff"/>
  <circle cx="148" cy="80" r="10" fill="#ffffff" fill-opacity="0.22"/>
</svg>`;
}
