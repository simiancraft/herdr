/**
 * Disk persistence for runtime-generated SVG filter-graph planets, static outer glow layers,
 * and bounded-ring moving weather frames under `${appHome()}/data/simian-space/planets/`.
 *
 * Still planets and glow layers are written once per `(world, size)` and never rewritten
 * while weather moves. Moving weather frames use unique filenames and unlink stale frames
 * older than a few steps. No-op during `herdr-app check`.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'fs/promises' rather than 'node:fs/promises'.
import { mkdir, unlink, writeFile } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'path' rather than 'node:path'.
import { join } from 'path';
import { nowPerfMs } from '../model/body/spec.ts';
import {
  generateHostPlanetGlowSvg,
  generateHostPlanetSvg,
  SVG_PLANET_SIZES,
  SVG_SEEDED_TILE_SIZE_PX,
  type SvgLoadTestMode,
  type SvgPlanetAssetEntry,
  type SvgPlanetDefinition,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
  type SvgSeededPageResult,
} from '../model/body/svg-planet-adapter.ts';

const PLANETS_REL_DIR = 'data/simian-space/planets';
const MAX_KEPT_MOTION_FILES_PER_SIZE = 4;

export interface WrittenWeatherFrame {
  readonly path: string;
  readonly generateMs: number;
  readonly writeMs: number;
  readonly bytes: number;
}

export class SvgPlanetAssetStore {
  private dirReady = false;
  private readonly writtenContent = new Map<string, string>();
  private readonly entries = new Map<string, SvgPlanetAssetEntry>();
  private readonly motionRings = new Map<SvgPlanetSizePx, string[]>();
  private motionSeq = 0;

  /** Generates and persists the 256, 96, and 32 px still planets and static glows for one world. */
  async prepareHeroPlanets(
    def: SvgPlanetDefinition,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null> {
    if (checking()) return null;
    const out = {} as Record<SvgPlanetSizePx, SvgPlanetAssetEntry>;
    for (const size of SVG_PLANET_SIZES) {
      await yieldFn();
      const entry = await this.ensurePlanetAsset(def, size);
      if (entry === null) return null;
      out[size] = entry;
    }
    return out;
  }

  /**
   * Prepares still generated SVG planets for an ordered list of definitions at `size`.
   * Deduplicates writes by `(definition, size)` and reports exact generate time, write time,
   * file count, newly written count, and bytes on disk.
   */
  async prepareLoadTestPlanets(
    defs: readonly SvgPlanetDefinition[],
    size: SvgPlanetSizePx,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
    mode: SvgLoadTestMode = 'presets',
  ): Promise<SvgPlanetLoadTestResult | null> {
    if (checking()) return null;
    const uniqueEntries = new Map<string, SvgPlanetAssetEntry>();
    const resolved: SvgPlanetAssetEntry[] = [];
    let totalWriteMs = 0;
    let writtenCount = 0;

    for (let i = 0; i < defs.length; i += 1) {
      const def = defs[i];
      if (def === undefined) continue;
      const id = assetId(def.key, size);
      let entry = uniqueEntries.get(id);
      if (entry === undefined) {
        if (uniqueEntries.size > 0 && uniqueEntries.size % 8 === 0) {
          await yieldFn();
        }
        const tW0 = nowPerfMs();
        const wasCached = this.entries.has(id);
        const ensured = await this.ensurePlanetAsset(def, size, false);
        if (ensured === null) return null;
        if (!wasCached && ensured.written) {
          totalWriteMs += Math.max(0, nowPerfMs() - tW0 - ensured.generateMs);
          writtenCount += 1;
        }
        entry = ensured;
        uniqueEntries.set(id, entry);
      }
      resolved.push(entry);
    }

    let totalGenerateMs = 0;
    let totalBytes = 0;
    for (const entry of uniqueEntries.values()) {
      totalGenerateMs += entry.generateMs;
      totalBytes += entry.bytes;
    }

    return {
      mode,
      size,
      entries: resolved,
      fileCount: uniqueEntries.size,
      totalBytes,
      totalGenerateMs,
      totalWriteMs,
      writtenCount,
    };
  }

  /** Prepares a page of 12 still 96 px seeded worlds (plus static glow layers) without rewriting cached files. */
  async prepareSeededWorldPage(
    startSeed: number,
    defs: readonly SvgPlanetDefinition[],
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<SvgSeededPageResult | null> {
    if (checking()) return null;
    const entries: SvgPlanetAssetEntry[] = [];
    let totalGenerateMs = 0;
    let totalBytes = 0;
    for (const def of defs) {
      await yieldFn();
      const entry = await this.ensurePlanetAsset(def, SVG_SEEDED_TILE_SIZE_PX);
      if (entry === null) return null;
      entries.push(entry);
      totalGenerateMs += entry.generateMs;
      totalBytes += entry.bytes;
    }
    return {
      startSeed,
      entries,
      totalGenerateMs,
      totalBytes,
    };
  }

  /** Generates one still `(definition, size)` planet (and optional static glow) and writes only if changed. */
  async ensurePlanetAsset(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    includeGlow = true,
  ): Promise<SvgPlanetAssetEntry | null> {
    if (checking()) return null;
    const id = assetId(def.key, size);
    const cached = this.entries.get(id);
    if (cached !== undefined && (!includeGlow || cached.glowPath.length > 0)) return cached;

    const generated = cached === undefined ? generateHostPlanetSvg(def, size, 0) : null;
    const fileName = `${id}.svg`;
    const writtenPlanet =
      generated !== null ? await this.writeIfChanged(fileName, generated.svg) : false;

    let glowPath = cached?.glowPath ?? '';
    let glowBytes = cached?.glowBytes ?? 0;
    let writtenGlow = false;
    if (includeGlow && glowPath.length === 0) {
      const glow = generateHostPlanetGlowSvg(def, size);
      const glowFileName = `glow-${id}.svg`;
      writtenGlow = await this.writeIfChanged(glowFileName, glow.svg);
      glowPath = `${PLANETS_REL_DIR}/${glowFileName}`;
      glowBytes = glow.bytes;
    }

    const entry: SvgPlanetAssetEntry = {
      key: def.key,
      label: def.label,
      ...(def.seed !== undefined ? { seed: def.seed } : {}),
      size,
      path: `${PLANETS_REL_DIR}/${fileName}`,
      glowPath,
      generateMs: generated?.generateMs ?? cached?.generateMs ?? 0,
      bytes: generated?.bytes ?? cached?.bytes ?? 0,
      glowBytes,
      written: writtenPlanet || writtenGlow,
    };
    this.entries.set(id, entry);
    return entry;
  }

  /**
   * Generates and writes one unique moving weather SVG frame for `(def, size, timeSec)`,
   * unlinking frames older than `MAX_KEPT_MOTION_FILES_PER_SIZE` for that size.
   */
  async writeWeatherMotionFrame(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    timeSec: number,
  ): Promise<WrittenWeatherFrame | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    const generated = generateHostPlanetSvg(def, size, timeSec);
    this.motionSeq += 1;
    const fileName = `m-${assetId(def.key, size)}-${this.motionSeq}.svg`;
    const fullPath = join(dir, fileName);

    const t0 = nowPerfMs();
    await writeFile(fullPath, generated.svg);
    const writeMs = nowPerfMs() - t0;

    let ring = this.motionRings.get(size);
    if (ring === undefined) {
      ring = [];
      this.motionRings.set(size, ring);
    }
    ring.push(fileName);
    while (ring.length > MAX_KEPT_MOTION_FILES_PER_SIZE) {
      const stale = ring.shift();
      if (stale !== undefined) {
        unlink(join(dir, stale)).catch(() => {});
      }
    }

    return {
      path: `${PLANETS_REL_DIR}/${fileName}`,
      generateMs: generated.generateMs,
      writeMs,
      bytes: generated.bytes,
    };
  }

  /** Unlinks all tracked moving weather SVG files cleanly. */
  cleanupMotionFrames(): void {
    if (checking() || !this.dirReady) return;
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    for (const [size, ring] of [...this.motionRings.entries()]) {
      while (ring.length > 0) {
        const stale = ring.pop();
        if (stale !== undefined) {
          unlink(join(dir, stale)).catch(() => {});
        }
      }
      this.motionRings.delete(size);
    }
  }

  /** Returns the exact number of tracked still, glow, and active motion SVG files on disk. */
  diskFileCount(): number {
    let motionCount = 0;
    for (const ring of this.motionRings.values()) {
      motionCount += ring.length;
    }
    return this.writtenContent.size + motionCount;
  }

  private async ensureDir(): Promise<string> {
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    if (!this.dirReady) {
      await mkdir(dir, { recursive: true });
      this.dirReady = true;
    }
    return dir;
  }

  private async writeIfChanged(fileName: string, svg: string): Promise<boolean> {
    if (this.writtenContent.get(fileName) === svg) return false;
    const dir = await this.ensureDir();
    await writeFile(join(dir, fileName), svg);
    this.writtenContent.set(fileName, svg);
    return true;
  }
}

function assetId(key: string, size: SvgPlanetSizePx): string {
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeKey}-${size}`;
}
