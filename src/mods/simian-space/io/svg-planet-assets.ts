/**
 * Disk persistence for runtime-generated SVG filter-graph planets, static outer glow layers,
 * and pipelined rotation frames under `${appHome()}/data/simian-space/planets/`.
 *
 * Still planets and glow layers are written once per `(world, size)` and never rewritten
 * while weather moves. Each rotation frame has its own path until superseded. No-op during `herdr-app check`.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'fs/promises' rather than 'node:fs/promises'.
import { mkdir, readdir, unlink, writeFile } from 'fs/promises';
import { appHome, checking, readTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'path' rather than 'node:path'.
import { join } from 'path';
import { turningWidth } from '../model/body/picture-size.ts';
import { nowPerfMs } from '../model/body/spec.ts';
import {
  BAKED_TEXTURE_WIDTH,
  type BakedPlanetFramePaths,
  type BakedSpherePaths,
  type BakedSphereResult,
  type BakedTexturePaths,
  generateHostPlanetGlowSvg,
  generateHostPlanetSvg,
  generateHostTurningFrameSvg,
  hashPlanetDefinition,
  type PlanetTextureBakeResult,
  SVG_PLANET_SIZES,
  SVG_SEEDED_TILE_SIZE_PX,
  type SvgLoadTestMode,
  type SvgPlanetAssetEntry,
  type SvgPlanetDefinition,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
  type SvgSeededPageResult,
  startPlanetSphereBake,
} from '../model/body/svg-planet-adapter.ts';

const PLANETS_REL_DIR = 'data/simian-space/planets';

const BAKED_INDEX_FILE = 'baked-index.json';
const MAX_BAKED_FILES = 512;
/** Those of the largest picture take 1 MB each, four times as much as the next smaller ones. */
const LARGE = 'large';
const MAX_LARGE_FILES = 48;

export interface WrittenWeatherFrame {
  readonly path: string;
  readonly generateMs: number;
  readonly writeMs: number;
  readonly bytes: number;
}

export interface EnsuredBakedSphere {
  readonly paths: BakedSpherePaths;
  readonly sphereMs: number;
  readonly longestSliceMs: number;
  readonly cached: boolean;
}

export interface WrittenTurningLoadBatch {
  readonly batchId: number;
  readonly paths: readonly string[];
  readonly generateMs: number;
  readonly writeMs: number;
}

export class SvgPlanetAssetStore {
  private dirReady = false;
  private diskIndex: Promise<void> | null = null;
  private readonly knownBakedFiles = new Set<string>();
  private readonly writtenContent = new Map<string, string>();
  private readonly entries = new Map<string, SvgPlanetAssetEntry>();

  private readonly activeTurningFiles = new Set<string>();
  private readonly activeTurningLoadFiles = new Set<string>();

  private turningSeq = 0;
  private turningLoadBatchSeq = 0;

  /** Generates and persists the 256, 96, and 32 px still planets and static glows for one world. */
  async prepareHeroPlanets(
    def: SvgPlanetDefinition,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null> {
    if (checking()) return null;
    const out = {} as Record<SvgPlanetSizePx, SvgPlanetAssetEntry>;
    // Reuse a complete bake at longitude zero. Previewing a world must never
    // initiate a texture or sphere bake just to show a still.
    const textures = await this.probeBakedTextures(def);
    for (const size of SVG_PLANET_SIZES) {
      await yieldFn();
      const sphere = textures ? await this.probeBakedSphere(def, size) : null;
      const paths = textures && sphere ? { ...textures, ...sphere } : undefined;
      const entry = await this.ensurePlanetAsset(def, size, true, paths);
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
    framePaths?: BakedPlanetFramePaths,
  ): Promise<SvgPlanetAssetEntry | null> {
    if (checking()) return null;
    const baseId = assetId(def.key, size);
    const id = framePaths ? `still-${hashPlanetDefinition(def)}-${size}` : baseId;
    const cached = this.entries.get(id);
    if (cached !== undefined && (!includeGlow || cached.glowPath.length > 0)) return cached;

    const generated =
      cached !== undefined
        ? null
        : framePaths
          ? generateHostTurningFrameSvg(def, 0, size, framePaths)
          : generateHostPlanetSvg(def, size, 0);
    const fileName = `${id}.svg`;
    const writtenPlanet =
      generated !== null ? await this.writeIfChanged(fileName, generated.svg) : false;

    let glowPath = cached?.glowPath ?? '';
    let glowBytes = cached?.glowBytes ?? 0;
    let writtenGlow = false;
    if (includeGlow && glowPath.length === 0) {
      const glow = generateHostPlanetGlowSvg(def, size);
      const glowFileName = `glow-${baseId}.svg`;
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

  /** Returns the exact number of tracked still, glow, and active motion SVG files on disk. */
  diskFileCount(): number {
    return (
      this.writtenContent.size +
      this.knownBakedFiles.size +
      this.activeTurningFiles.size +
      this.activeTurningLoadFiles.size
    );
  }

  /**
   * Checks whether all baked texture PNGs for `def` already exist on disk
   * (keyed by definition hash) so repeated visits reuse them without rebaking.
   */
  async probeBakedTextures(
    def: SvgPlanetDefinition,
    layers: 'all' | 'surface' | 'weather' = 'all',
  ): Promise<BakedTexturePaths | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    await this.loadDiskIndex(dir);
    const hash = hashPlanetDefinition(def);
    const names = bakedTextureFileNames(hash, def.bakeWidth ?? BAKED_TEXTURE_WIDTH);
    if (
      (layers === 'weather' ||
        (this.knownBakedFiles.has(names.surface) && this.knownBakedFiles.has(names.water))) &&
      (layers === 'surface' || this.knownBakedFiles.has(names.clouds))
    ) {
      this.touchBakes(Object.values(names));
      const hasHigh = this.knownBakedFiles.has(names.highClouds);
      return {
        surface: join(dir, names.surface),
        water: join(dir, names.water),
        clouds: join(dir, names.clouds),
        ...(hasHigh ? { highClouds: join(dir, names.highClouds) } : {}),
      };
    }
    return null;
  }

  /** Persists the baked texture PNGs (`surface`, `water`, `clouds`, optional `highClouds`) keyed by definition hash. */
  async saveBakedTextures(
    def: SvgPlanetDefinition,
    textures: PlanetTextureBakeResult,
    layers: 'all' | 'surface' | 'weather' = 'all',
  ): Promise<BakedTexturePaths | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    const hash = hashPlanetDefinition(def);
    const names = bakedTextureFileNames(hash, def.bakeWidth ?? BAKED_TEXTURE_WIDTH);
    const surfacePath = join(dir, names.surface);
    const waterPath = join(dir, names.water);
    const cloudsPath = join(dir, names.clouds);
    const writtenNames: string[] = [];
    if (layers !== 'weather') {
      await writeFile(surfacePath, textures.surface);
      await writeFile(waterPath, textures.water);
      writtenNames.push(names.surface, names.water);
    }
    if (layers !== 'surface') {
      await writeFile(cloudsPath, textures.clouds);
      writtenNames.push(names.clouds);
    }
    let highCloudsPath: string | undefined;
    if (layers !== 'surface' && textures.highClouds !== undefined) {
      highCloudsPath = join(dir, names.highClouds);
      await writeFile(highCloudsPath, textures.highClouds);
      writtenNames.push(names.highClouds);
    }
    this.recordBakedFiles(writtenNames);
    return {
      surface: surfacePath,
      water: waterPath,
      clouds: cloudsPath,
      ...(highCloudsPath !== undefined ? { highClouds: highCloudsPath } : {}),
    };
  }

  /**
   * Checks whether all four static sphere PNGs (`map`, `light`, `air`, `glint`) for
   * `(def, size)` already exist on disk so repeated visits reuse them without rebaking.
   */
  async probeBakedSphere(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
  ): Promise<BakedSpherePaths | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    await this.loadDiskIndex(dir);
    const hash = hashPlanetDefinition(def);
    const names = bakedSphereFileNames(hash, size);
    if (
      this.knownBakedFiles.has(names.map) &&
      this.knownBakedFiles.has(names.light) &&
      this.knownBakedFiles.has(names.air) &&
      this.knownBakedFiles.has(names.glint)
    ) {
      this.touchBakes(Object.values(names));
      return {
        map: join(dir, names.map),
        light: join(dir, names.light),
        air: join(dir, names.air),
        glint: join(dir, names.glint),
      };
    }
    return null;
  }

  /** Persists the four static sphere PNGs (`map`, `light`, `air`, `glint`) for `(def, size)`. */
  async saveBakedSphere(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    sphere: BakedSphereResult,
  ): Promise<BakedSpherePaths | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    const hash = hashPlanetDefinition(def);
    const names = bakedSphereFileNames(hash, size);
    const paths: BakedSpherePaths = {
      map: join(dir, names.map),
      light: join(dir, names.light),
      air: join(dir, names.air),
      glint: join(dir, names.glint),
    };
    await writeFile(paths.map, sphere.map);
    await writeFile(paths.light, sphere.light);
    await writeFile(paths.air, sphere.air);
    await writeFile(paths.glint, sphere.glint);
    this.recordBakedFiles([names.map, names.light, names.air, names.glint]);
    return paths;
  }

  /**
   * Ensures the four static sphere PNGs (`map`, `light`, `air`, `glint`) exist on disk for
   * `(def, size)`. Reuses existing disk files across visits; otherwise bakes cooperatively in
   * `sliceBudgetMs` slices via `createPlanetSphereBake`, yielding between slices.
   */
  async ensureBakedSphere(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
    sliceBudgetMs = 5,
  ): Promise<EnsuredBakedSphere | null> {
    if (checking()) return null;
    const cachedPaths = await this.probeBakedSphere(def, size);
    if (cachedPaths !== null) {
      return { paths: cachedPaths, sphereMs: 0, longestSliceMs: 0, cached: true };
    }
    const job = startPlanetSphereBake(def, size);
    const tStart = nowPerfMs();
    let longestSliceMs = 0;
    let done = false;
    while (!done) {
      const tSlice = nowPerfMs();
      done = job.step(sliceBudgetMs).done;
      longestSliceMs = Math.max(longestSliceMs, nowPerfMs() - tSlice);
      if (!done) await yieldFn();
    }
    const sphere: BakedSphereResult = job.result();
    const sphereMs = nowPerfMs() - tStart;
    const paths = await this.saveBakedSphere(def, size, sphere);
    if (paths === null) return null;
    return { paths, sphereMs, longestSliceMs, cached: false };
  }

  /** Generates and writes one unique turning frame SVG referencing the baked PNG files on disk. */
  async writeTurningFrame(
    def: SvgPlanetDefinition,
    phase: number,
    size: SvgPlanetSizePx,
    paths: BakedPlanetFramePaths,
  ): Promise<WrittenWeatherFrame | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    const hash = hashPlanetDefinition(def);
    const generated = generateHostTurningFrameSvg(def, phase, turningWidth(size), paths);
    this.turningSeq += 1;
    const fileName = `turn-${hash}-${size}-${this.turningSeq}.svg`;
    const fullPath = join(dir, fileName);
    const t0 = nowPerfMs();
    await writeFile(fullPath, generated.svg);
    const writeMs = nowPerfMs() - t0;
    const relPath = `${PLANETS_REL_DIR}/${fileName}`;
    this.activeTurningFiles.add(fileName);
    return {
      path: relPath,
      generateMs: generated.generateMs,
      writeMs,
      bytes: generated.bytes,
    };
  }

  /** Unlinks one superseded turning frame SVG cleanly (baked PNGs are always kept). */
  unlinkTurningFrame(relPath: string): void {
    if (checking() || !this.dirReady) return;
    const prefix = `${PLANETS_REL_DIR}/`;
    const fileName = relPath.startsWith(prefix) ? relPath.slice(prefix.length) : relPath;
    if (!this.activeTurningFiles.has(fileName)) return;
    this.activeTurningFiles.delete(fileName);
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    unlink(join(dir, fileName)).catch(() => {});
  }

  /** Unlinks all active Turning-tab motion frame SVGs; baked texture and sphere PNGs stay on disk. */
  cleanupTurningFrames(): void {
    if (checking() || !this.dirReady) return;
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    for (const fileName of [...this.activeTurningFiles]) {
      this.activeTurningFiles.delete(fileName);
      unlink(join(dir, fileName)).catch(() => {});
    }
  }

  /**
   * Writes a batch of unique 32 px turning frame SVGs for the Turning load test
   * (1, 20, or 200 planets sharing the 4 baked worlds, each at its own phase).
   */
  async writeTurningLoadBatch(
    items: readonly {
      readonly def: SvgPlanetDefinition;
      readonly phase: number;
      readonly paths: BakedPlanetFramePaths;
    }[],
    size: SvgPlanetSizePx,
    yieldFn: () => Promise<void> = () => Promise.resolve(),
  ): Promise<WrittenTurningLoadBatch | null> {
    if (checking()) return null;
    const dir = await this.ensureDir();
    this.turningLoadBatchSeq += 1;
    const batchId = this.turningLoadBatchSeq;
    const relPaths: string[] = [];
    let generateMs = 0;
    let writeMs = 0;

    for (let i = 0; i < items.length; i += 1) {
      if (i > 0 && i % 16 === 0) {
        await yieldFn();
      }
      const item = items[i];
      if (item === undefined) continue;
      const generated = generateHostTurningFrameSvg(item.def, item.phase, size, item.paths);
      generateMs += generated.generateMs;
      const fileName = `tload-${size}-${batchId}-${i}.svg`;
      const t0 = nowPerfMs();
      await writeFile(join(dir, fileName), generated.svg);
      writeMs += nowPerfMs() - t0;
      this.activeTurningLoadFiles.add(fileName);
      relPaths.push(`${PLANETS_REL_DIR}/${fileName}`);
    }

    return { batchId, paths: relPaths, generateMs, writeMs };
  }

  /** Unlinks a completed/superseded batch of load-test turning frame SVGs. */
  unlinkTurningLoadPaths(relPaths: readonly string[]): void {
    if (checking() || !this.dirReady) return;
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    const prefix = `${PLANETS_REL_DIR}/`;
    for (const relPath of relPaths) {
      const fileName = relPath.startsWith(prefix) ? relPath.slice(prefix.length) : relPath;
      if (!this.activeTurningLoadFiles.has(fileName)) continue;
      this.activeTurningLoadFiles.delete(fileName);
      unlink(join(dir, fileName)).catch(() => {});
    }
  }

  /** Unlinks all tracked load-test turning frame SVGs while keeping baked PNGs on disk. */
  cleanupTurningLoadFrames(): void {
    if (checking() || !this.dirReady) return;
    const dir = join(appHome(), 'data', 'simian-space', 'planets');
    for (const fileName of [...this.activeTurningLoadFiles]) {
      this.activeTurningLoadFiles.delete(fileName);
      unlink(join(dir, fileName)).catch(() => {});
    }
  }

  /** Keep at most 512 baked PNGs, protecting every currently referenced texture. */
  async trimBakes(protectedPaths: readonly string[]): Promise<void> {
    if (checking()) return;
    const dir = await this.ensureDir();
    await this.loadDiskIndex(dir);
    const protectedNames = new Set(protectedPaths.map((path) => path.split('/').at(-1)));
    const trim = async (names: readonly string[], keep: number): Promise<void> => {
      let excess = names.length - keep;
      for (const name of names) {
        if (excess <= 0) break;
        if (protectedNames.has(name)) continue;
        await unlink(join(dir, name));
        this.knownBakedFiles.delete(name);
        excess -= 1;
      }
    };
    const large = [...this.knownBakedFiles].filter(
      (name) =>
        name.startsWith(`bake-${LARGE}-`) ||
        (name.startsWith('sphere-') && name.endsWith('-512-map.png')),
    );
    await trim(large, MAX_LARGE_FILES);
    await trim([...this.knownBakedFiles], MAX_BAKED_FILES);
    await writeFile(join(dir, BAKED_INDEX_FILE), JSON.stringify([...this.knownBakedFiles]));
  }

  private touchBakes(names: readonly string[]): void {
    for (const name of names) if (this.knownBakedFiles.delete(name)) this.knownBakedFiles.add(name);
  }

  private loadDiskIndex(dir: string): Promise<void> {
    // Still and motion can request the same world in the same event turn.
    this.diskIndex ??= this.readDiskIndex(dir);
    return this.diskIndex;
  }

  private async readDiskIndex(dir: string): Promise<void> {
    let listed = false;
    try {
      const names = await readdir(dir);
      for (const name of names) {
        if (name.startsWith('bake-') || name.startsWith('sphere-')) {
          this.knownBakedFiles.add(name);
        }
      }
      listed = true;
    } catch {
      // Fall back to the manifest file via Herdr's appHome text reader when readdir is outside read_roots.
    }
    try {
      const raw = await readTextFile(join(dir, BAKED_INDEX_FILE));
      if (typeof raw === 'string' && raw.length > 0) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && (!listed || this.knownBakedFiles.has(item))) {
              this.knownBakedFiles.delete(item);
              this.knownBakedFiles.add(item);
            }
          }
        }
      }
    } catch {
      // Ignore missing or unreadable manifest; baking will recreate it cleanly.
    }
  }

  private recordBakedFiles(fileNames: readonly string[]): void {
    let changed = false;
    for (const name of fileNames) {
      if (!this.knownBakedFiles.has(name)) {
        this.knownBakedFiles.add(name);
        changed = true;
      }
    }
    if (!changed) return;
    const indexPath = join(appHome(), 'data', 'simian-space', 'planets', BAKED_INDEX_FILE);
    writeFile(indexPath, JSON.stringify([...this.knownBakedFiles])).catch(() => {});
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

function bakedTextureFileNames(
  hash: string,
  width: number,
): {
  readonly surface: string;
  readonly water: string;
  readonly clouds: string;
  readonly highClouds: string;
} {
  const name = width > BAKED_TEXTURE_WIDTH ? `bake-${LARGE}-${hash}` : `bake-${hash}`;
  return {
    surface: `${name}-surface.png`,
    water: `${name}-water.png`,
    clouds: `${name}-clouds.png`,
    highClouds: `${name}-highClouds.png`,
  };
}

function bakedSphereFileNames(
  hash: string,
  size: SvgPlanetSizePx,
): {
  readonly map: string;
  readonly light: string;
  readonly air: string;
  readonly glint: string;
} {
  return {
    map: `sphere-${hash}-${size}-map.png`,
    light: `sphere-${hash}-${size}-light.png`,
    air: `sphere-${hash}-${size}-air.png`,
    glint: `sphere-${hash}-${size}-glint.png`,
  };
}
