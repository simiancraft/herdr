// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir, readdir, unlink } from 'fs/promises';
import { appHome, checking, readTextFile, writeTextFile } from 'herdr';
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

const ROOT = 'data/simian-space/skies';
const LIMIT = 16;
const OWNED = /^sky-\d+-[0-9a-f]{1,8}-[0-9a-f]{1,8}\.svg$/;

export class PlaceSkyStore {
  private files = new Set<string>();
  private palettes = new Map<string, number>();
  private ready = false;

  paletteOf(path: string | null): number | null {
    if (path === null) return null;
    return this.palettes.get(path) ?? null;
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
      const raw = await readTextFile(file);
      if (!current()) return null;
      const choices = readSlots(raw);
      const recipe = placeRecipe(place, choices);
      const updated = JSON.stringify(Object.fromEntries(choices));
      if (raw !== updated) {
        try {
          await writeTextFile(file, updated, raw);
        } catch (error) {
          if (attempt > 0 || !current() || (await readTextFile(file)) === raw) throw error;
          continue;
        }
      }
      return this.prepare(recipe, current);
    }
    return null;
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
    const prior = await readTextFile(path);
    if (!current()) return null;
    if (!(prior?.startsWith('<svg ') && prior.endsWith('</svg>'))) {
      const svg = makePlaceGas(recipe);
      if (!current()) return null;
      // Herdr atomically replaces the expected version using its own temporary file.
      await writeTextFile(path, svg, prior);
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
