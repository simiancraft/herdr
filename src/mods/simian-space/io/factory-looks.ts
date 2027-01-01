// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { exists, mkdir, readdir, readFile, unlink, writeFile } from 'fs/promises';
import { appHome, checking, pickFiles } from 'herdr';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { join } from 'path';
import {
  EMPTY_FACTORY_LOOKS,
  FACTORY_BROKEN_PICTURE_NOTICE,
  FACTORY_LOOKS_DIR,
  type FactoryLooksDoc,
  isOwnedFactoryPictureFile,
  referencedFactoryPictureFiles,
  sanitizeFactoryPictureToken,
} from '../model/factory/looks.ts';
import {
  looksReadable,
  readFactoryLooks,
  serializeFactoryLooks,
} from '../model/factory/looks-file.ts';
import {
  hashPictureContentHex,
  inspectFactoryPictureBytes,
} from '../model/factory/picture-header.ts';
import { setAside } from './set-aside.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

const LOOKS_FILE = 'data/simian-space/looks.json';
const UNREADABLE_LOOKS_FILE = 'data/simian-space/looks.unreadable.json';

export type PickPictureResult =
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'rejected'; readonly message: string }
  | { readonly kind: 'imported'; readonly file: string; readonly path: string };

/** Reads `data/simian-space/looks.json`, setting aside a damaged copy once if unreadable. */
export async function loadFactoryLooks(): Promise<FactoryLooksDoc> {
  const path = join(appHome(), LOOKS_FILE);
  const raw = await readWholeFile(path);
  if (raw === null) return EMPTY_FACTORY_LOOKS;
  if (!looksReadable(raw)) {
    if (!checking()) {
      await setAside(join(appHome(), UNREADABLE_LOOKS_FILE), raw, readWholeFile, writeWholeFile);
    }
    return EMPTY_FACTORY_LOOKS;
  }
  return readFactoryLooks(raw);
}

/**
 * Atomically updates `data/simian-space/looks.json` via compare-and-swap.
 * Never overwrites an unreadable file unless `setAside` first preserved a backup.
 */
export async function updateFactoryLooks(
  transform: (current: FactoryLooksDoc) => FactoryLooksDoc,
): Promise<FactoryLooksDoc> {
  if (checking()) {
    return transform(EMPTY_FACTORY_LOOKS);
  }
  const home = appHome();
  const dir = join(home, 'data/simian-space');
  const path = join(home, LOOKS_FILE);
  await mkdir(dir, { recursive: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const raw = await readWholeFile(path);
    let base = EMPTY_FACTORY_LOOKS;
    if (raw !== null) {
      if (!looksReadable(raw)) {
        const preserved = await setAside(
          join(home, UNREADABLE_LOOKS_FILE),
          raw,
          readWholeFile,
          writeWholeFile,
        );
        if (!preserved) {
          return transform(EMPTY_FACTORY_LOOKS);
        }
      } else {
        base = readFactoryLooks(raw);
      }
    }
    const next = transform(base);
    const serialized = serializeFactoryLooks(next);
    if (raw === serialized) return next;
    try {
      await writeWholeFile(path, serialized, raw);
      return next;
    } catch (error) {
      if (attempt === 2 || (await readWholeFile(path)) === raw) {
        throw error;
      }
    }
  }
  return loadFactoryLooks();
}

/** Reads each own picture `doc` names: null when it may be drawn, otherwise what to tell the person. */
export async function checkFactoryPictureFiles(
  doc: FactoryLooksDoc,
): Promise<Map<string, string | null>> {
  const checks = new Map<string, string | null>();
  const referenced = referencedFactoryPictureFiles(doc);
  if (referenced.size === 0) return checks;
  const dir = join(appHome(), FACTORY_LOOKS_DIR);
  for (const file of referenced) {
    checks.set(file, FACTORY_BROKEN_PICTURE_NOTICE);
    if (!isOwnedFactoryPictureFile(file)) continue;
    const fullPath = join(dir, file);
    try {
      if (!(await exists(fullPath))) continue;
      const inspection = inspectFactoryPictureBytes(await readFile(fullPath));
      if (inspection.ok) checks.set(file, null);
      else if (inspection.closesApp) checks.set(file, inspection.message);
    } catch {
      // The notice above stands.
    }
  }
  return checks;
}

/**
 * Prompts for one picture file, validates size (`<= 8 MiB`, SVG `<= 4 MiB`), format (`PNG`, `JPEG`, `WebP`, `SVG`),
 * and dimensions (`<= 4096 px` on longer side), and copies it into `data/simian-space/looks/`
 * under a content-hashed owned filename before returning its relative GPUI asset path.
 * `rest` ends the script's present run, so that a large picture is never cut off without a word.
 */
export async function pickAndCopyFactoryPicture(
  factoryId: string,
  rest: () => Promise<void>,
  picker: () => Promise<string[] | null> = () => pickFiles({ prompt: 'Choose picture' }),
): Promise<PickPictureResult> {
  if (checking()) return { kind: 'cancelled' };
  const chosen = await picker();
  const sourcePath = chosen?.[0];
  if (!sourcePath) return { kind: 'cancelled' };

  let bytes: Uint8Array;
  try {
    bytes = await readFile(sourcePath);
  } catch {
    return { kind: 'rejected', message: 'Could not read the chosen picture file.' };
  }

  await rest();
  const inspection = inspectFactoryPictureBytes(bytes);
  if (!inspection.ok) {
    return { kind: 'rejected', message: inspection.message };
  }

  const token = sanitizeFactoryPictureToken(factoryId);
  const digest = await hashPictureContentHex(bytes, rest);
  const file = `own-${token}-${digest}.${inspection.ext}`;
  const dir = join(appHome(), FACTORY_LOOKS_DIR);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), bytes);
  return {
    kind: 'imported',
    file,
    path: `${FACTORY_LOOKS_DIR}/${file}`,
  };
}

/**
 * Deletes only files created by this mod (`own-<id>-<hash>.<ext>`) inside
 * `data/simian-space/looks/` that are no longer referenced by `doc`.
 */
export async function cleanupUnreferencedOwnedPictures(
  doc: FactoryLooksDoc,
  explicitCandidates?: readonly string[],
): Promise<void> {
  if (checking()) return;
  const dir = join(appHome(), FACTORY_LOOKS_DIR);
  const referenced = referencedFactoryPictureFiles(doc);
  const targets = new Set<string>();

  if (explicitCandidates !== undefined) {
    for (const file of explicitCandidates) {
      if (isOwnedFactoryPictureFile(file) && !referenced.has(file)) {
        targets.add(file);
      }
    }
  } else {
    try {
      if (await exists(dir)) {
        for (const name of await readdir(dir)) {
          if (isOwnedFactoryPictureFile(name) && !referenced.has(name)) {
            targets.add(name);
          }
        }
      }
    } catch {
      return;
    }
  }

  for (const file of targets) {
    if (!isOwnedFactoryPictureFile(file)) continue;
    try {
      await unlink(join(dir, file));
    } catch {
      // Ignore concurrent or already-removed owned files.
    }
  }
}
