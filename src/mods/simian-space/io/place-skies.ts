// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir, readdir, unlink } from 'fs/promises';
import { appHome, checking, readTextFile, writeTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import { skyFileName } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import {
  makePlaceGas,
  type PlaceSkyRecipe,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';

const ROOT = 'data/simian-space/skies';
const LIMIT = 16;
const OWNED = /^sky-\d+-[0-9a-f]{1,8}-[0-9a-f]{1,8}\.svg$/;

export class PlaceSkyStore {
  private files = new Set<string>();
  private ready = false;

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
    return `${ROOT}/${name}`;
  }
}
