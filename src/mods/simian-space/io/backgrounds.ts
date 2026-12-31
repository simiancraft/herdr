// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { mkdir } from 'fs/promises';
import { appHome, readTextFile, writeTextFile } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import { type Backgrounds, backgroundsReadable, readBackgrounds } from '../model/backgrounds.ts';
import { setAside } from './set-aside.ts';

export async function syncBackgrounds(change: Partial<Backgrounds>) {
  const dir = join(appHome(), 'data/simian-space');
  const file = join(dir, 'backgrounds.json');
  const writing = Object.keys(change).length > 0;
  if (writing) await mkdir(dir, { recursive: true });
  for (let attempt = 0; ; attempt++) {
    const raw = await readTextFile(file);
    const prefs = { ...readBackgrounds(raw), ...change };
    if (!writing) return prefs;
    if (raw !== null && !backgroundsReadable(raw)) {
      const asidePath = join(dir, 'backgrounds.unreadable.json');
      const kept = await setAside(asidePath, raw, readTextFile, writeTextFile);
      if (!kept) throw new Error('Cannot keep a copy of the damaged backgrounds file.');
    }
    try {
      await writeTextFile(file, JSON.stringify(prefs), raw);
      return prefs;
    } catch (error) {
      if (attempt >= 1 || (await readTextFile(file)) === raw) throw error;
    }
  }
}
