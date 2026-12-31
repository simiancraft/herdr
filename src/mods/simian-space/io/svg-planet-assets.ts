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
  type SvgPlanetAssetEntry,
  type SvgPlanetDefinition,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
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
   * Deduplicates writes by `(definition, size)` and reports exact generate time, file count,
   * and bytes on disk.
   */
  async prepareLoadTestPlanets(
    defs: readonly SvgPlanetDefinition[],
    size: SvgPlanetSizePx,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<SvgPlanetLoadTestResult | null> {
    if (checking()) return null;
    const uniqueEntries = new Map<string, SvgPlanetAssetEntry>();
    const resolved: SvgPlanetAssetEntry[] = [];

    for (const def of defs) {
      const id = assetId(def.key, size);
      let entry = uniqueEntries.get(id);
      if (entry === undefined) {
        await yieldFn();
        const ensured = await this.ensurePlanetAsset(def, size);
        if (ensured === null) return null;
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
      size,
      entries: resolved,
      fileCount: uniqueEntries.size,
      totalBytes,
      totalGenerateMs,
    };
  }

  /** Generates one still `(definition, size)` planet + its static glow layer and writes only if changed. */
  async ensurePlanetAsset(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
  ): Promise<SvgPlanetAssetEntry | null> {
    if (checking()) return null;
    const id = assetId(def.key, size);
    const cached = this.entries.get(id);
    if (cached !== undefined) return cached;

    const generated = generateHostPlanetSvg(def, size, 0);
    const glow = generateHostPlanetGlowSvg(def, size);
    const fileName = `${id}.svg`;
    const glowFileName = `glow-${id}.svg`;
    const writtenPlanet = await this.writeIfChanged(fileName, generated.svg);
    const writtenGlow = await this.writeIfChanged(glowFileName, glow.svg);

    const entry: SvgPlanetAssetEntry = {
      key: def.key,
      label: def.label,
      size,
      path: `${PLANETS_REL_DIR}/${fileName}`,
      glowPath: `${PLANETS_REL_DIR}/${glowFileName}`,
      generateMs: generated.generateMs,
      bytes: generated.bytes,
      glowBytes: glow.bytes,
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
