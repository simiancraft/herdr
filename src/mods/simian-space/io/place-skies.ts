// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir, readdir, unlink } from 'fs/promises';
import { appHome, checking } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import {
  placeRecipe,
  type SkyPlace,
  skyFileName,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import {
  makePlaceGas,
  type PlaceSkyRecipe,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

const ROOT = 'data/simian-space/skies';
const LOOKS_ROOT = 'data/simian-space/looks';
const LIMIT = 16;
const OWNED = /^sky-\d+-[0-9a-f]{1,8}-[0-9a-f]{1,8}\.svg$/;

export class PlaceSkyStore {
  private files = new Set<string>();
  private palettes = new Map<string, number>();
  private ready = false;

  paletteOf(path: string | null): number | null {
    if (path === null) return null;
    const cached = this.palettes.get(path);
    if (cached !== undefined) return cached;
    const slotMatch = /^data\/simian-space\/looks\/sky-(?:slot|preview-bright)-(\d+)\.svg$/.exec(
      path,
    );
    if (slotMatch !== null) return Number(slotMatch[1]) % 4;
    return null;
  }

  async forPlace(
    place: SkyPlace,
    mode: 'demo' | 'live',
    current: () => boolean,
  ): Promise<string | null> {
    if (checking() || !current()) return null;
    const dir = join(appHome(), ROOT);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `slots-${mode}.json`);
    for (let attempt = 0; attempt < 2 && current(); attempt++) {
      const raw = await readWholeFile(file);
      if (!current()) return null;
      const choices = readSlots(raw);
      const recipe = placeRecipe(place, choices);
      const updated = JSON.stringify(Object.fromEntries(choices));
      if (raw !== updated) {
        try {
          await writeWholeFile(file, updated, raw);
        } catch (error) {
          if (attempt > 0 || !current() || (await readWholeFile(file)) === raw) throw error;
          continue;
        }
      }
      return this.prepare(recipe, current);
    }
    return null;
  }

  async forFactorySlot(slot: number, current: () => boolean): Promise<string | null> {
    if (checking() || !current()) return null;
    const normalized = ((Math.trunc(slot) % 16) + 16) % 16;
    const dir = join(appHome(), LOOKS_ROOT);
    await mkdir(dir, { recursive: true });
    if (!current()) return null;
    const name = `sky-slot-${normalized}.svg`;
    const path = join(dir, name);
    const prior = await readWholeFile(path);
    if (!current()) return null;
    if (!(prior?.startsWith('<svg ') && prior.endsWith('</svg>'))) {
      const svg = makePlaceGas(factorySkySlotRecipe(normalized));
      if (!current()) return null;
      await writeWholeFile(path, svg, prior);
    }
    const relPath = `${LOOKS_ROOT}/${name}`;
    this.palettes.set(relPath, normalized % 4);
    return relPath;
  }

  async forFactoryPreviewSlot(slot: number, current: () => boolean): Promise<string | null> {
    if (checking() || !current()) return null;
    const normalized = ((Math.trunc(slot) % 16) + 16) % 16;
    const dir = join(appHome(), LOOKS_ROOT);
    await mkdir(dir, { recursive: true });
    if (!current()) return null;
    const name = `sky-preview-bright-${normalized}.svg`;
    const path = join(dir, name);
    const prior = await readWholeFile(path);
    if (!current()) return null;
    if (!(prior?.startsWith('<svg ') && prior.endsWith('</svg>'))) {
      const recipe = factorySkySlotRecipe(normalized);
      const svg = makeFactoryPreviewSvg(makePlaceGas(recipe));
      if (!current()) return null;
      await writeWholeFile(path, svg, prior);
    }
    const relPath = `${LOOKS_ROOT}/${name}`;
    this.palettes.set(relPath, normalized % 4);
    return relPath;
  }

  async prepare(recipe: PlaceSkyRecipe, current: () => boolean): Promise<string | null> {
    if (checking() || !current()) return null;
    const dir = join(appHome(), ROOT);
    const name = skyFileName(recipe);
    if (!this.ready) {
      await mkdir(dir, { recursive: true });
      if (!current()) return null;
      this.files = new Set((await readdir(dir)).filter((file) => OWNED.test(file)));
      this.ready = true;
    }
    if (!current()) return null;
    const path = join(dir, name);
    const prior = await readWholeFile(path);
    if (!current()) return null;
    if (!(prior?.startsWith('<svg ') && prior.endsWith('</svg>'))) {
      const svg = makePlaceGas(recipe);
      if (!current()) return null;
      // Herdr atomically replaces the expected version using its own temporary file.
      await writeWholeFile(path, svg, prior);
    }
    this.files.delete(name);
    this.files.add(name);
    for (const file of this.files) {
      if (this.files.size <= LIMIT) break;
      if (!current()) return null;
      await unlink(join(dir, file));
      this.files.delete(file);
    }
    const relPath = `${ROOT}/${name}`;
    this.palettes.set(relPath, recipe.palette);
    return relPath;
  }
}

/**
 * Brightens a generated `makePlaceGas` SVG for card strips and Settings thumbnails
 * while keeping `viewBox="0 0 1456 816"` intact (see `svgRisk` for why) and leaving
 * `forFactorySlot` untouched.
 */
function makeFactoryPreviewSvg(fullSvg: string): string {
  return fullSvg
    .replace(
      '<feBlend in="color" in2="points" mode="screen"/>',
      '<feBlend in="color" in2="points" mode="screen" result="rawPreview"/><feComponentTransfer in="rawPreview"><feFuncR type="gamma" amplitude="2.05" exponent="0.68" offset="0.015"/><feFuncG type="gamma" amplitude="2.05" exponent="0.68" offset="0.015"/><feFuncB type="gamma" amplitude="2.05" exponent="0.68" offset="0.015"/></feComponentTransfer>',
    )
    .replace('<g opacity=".51" filter="url(#gas)">', '<g opacity="1" filter="url(#gas)">')
    .replace(
      'stroke-width="1.3" stroke-linecap="round" opacity=".34"',
      'stroke-width="1.7" stroke-linecap="round" opacity=".82"',
    );
}

function readSlots(raw: string | null): Map<string, number> {
  const entries = new Map<string, number>();
  if (raw === null) return entries;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return entries;
    for (const [id, value] of Object.entries(parsed)) {
      if (
        !/^[a-f0-9]{16}\.[a-f0-9]{16}$/.test(id) ||
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0
      )
        return new Map();
      entries.set(id, value);
    }
  } catch {
    return new Map();
  }
  return entries;
}

function slotSeed(slot: number): number {
  const text = `factory-sky-slot:${slot}`;
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  }
  return (value ^ (value >>> 16)) >>> 0;
}

function factorySkySlotRecipe(slot: number): PlaceSkyRecipe {
  const normalized = ((Math.trunc(slot) % 16) + 16) % 16;
  const palette = normalized % 4;
  const quadrant = Math.floor(normalized / 4);
  const orientation = (palette + quadrant) % 4;
  const seed = slotSeed(normalized);
  return {
    kind: 'factory',
    seed,
    palette,
    quadrant,
    orientation,
    density: 360 + ((normalized * 59) % 760),
    offset: false,
  };
}
