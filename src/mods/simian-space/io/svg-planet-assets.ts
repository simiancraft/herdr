/**
 * Disk persistence for runtime-generated SVG filter-graph planets under
 * `${appHome()}/data/simian-space/planets/`.
 *
 * Writes one file per `(definition, size)` and only when missing or changed so a
 * still planet is never rewritten. No-op during `herdr-app check`.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'fs/promises' rather than 'node:fs/promises'.
import { mkdir, writeFile } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'path' rather than 'node:path'.
import { join } from 'path';
import {
  generateHostPlanetSvg,
  SVG_PLANET_SIZES,
  type SvgPlanetAssetEntry,
  type SvgPlanetDefinition,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
} from '../model/body/svg-planet-adapter.ts';

const PLANETS_REL_DIR = 'data/simian-space/planets';

export class SvgPlanetAssetStore {
  private dirReady = false;
  private readonly writtenContent = new Map<string, string>();
  private readonly entries = new Map<string, SvgPlanetAssetEntry>();

  /** Generates and persists the 256, 96, and 32 px SVG planets for one definition. */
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
   * Prepares generated SVG planets for an ordered list of definitions at `size`.
   * Deduplicates file generation/writes by `(definition, size)` and reports exact
   * total generate time, distinct file count, and distinct bytes on disk.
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

  /** Generates one `(definition, size)` SVG and writes it only when missing or changed. */
  async ensurePlanetAsset(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
  ): Promise<SvgPlanetAssetEntry | null> {
    if (checking()) return null;
    const id = assetId(def.key, size);
    const cached = this.entries.get(id);
    if (cached !== undefined) return cached;

    const generated = generateHostPlanetSvg(def, size);
    const fileName = `${id}.svg`;
    const written = await this.writeIfChanged(fileName, generated.svg);
    const entry: SvgPlanetAssetEntry = {
      key: def.key,
      label: def.label,
      size,
      path: `${PLANETS_REL_DIR}/${fileName}`,
      generateMs: generated.generateMs,
      bytes: generated.bytes,
      written,
    };
    this.entries.set(id, entry);
    return entry;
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
