import { checking, readTextFile, writeTextFile } from 'herdr';
import { parseBoardUrl } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import {
  type BoardConfig,
  type CacheDeps,
  loadCachedFactory,
  MAX_CACHE_BYTES,
  parseBoardConfig,
  resolveDataFile,
  saveCachedFactory,
  utf8ByteLength,
} from './cache.ts';

export interface Registration extends BoardConfig {
  readonly id: string;
  readonly name: string;
}
export interface Register {
  readonly entries: readonly Registration[];
  readonly revision: string | null;
}
const file = 'factories.json';

export type RegisterChange =
  | { kind: 'add'; name: string; config: BoardConfig }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'remove'; id: string };

export function changeRegister(
  prior: Register,
  change: RegisterChange,
  deps?: CacheDeps,
): Promise<Register> {
  if (change.kind !== 'add' && !prior.entries.some((e) => e.id === change.id))
    throw new Error('Factory no longer registered.');
  const entries =
    change.kind === 'add'
      ? [
          ...prior.entries,
          {
            ...change.config,
            name: change.name,
            id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
          },
        ]
      : change.kind === 'remove'
        ? prior.entries.filter((e) => e.id !== change.id)
        : prior.entries.map((e) => (e.id === change.id ? { ...e, name: change.name } : e));
  return persist(entries, prior.revision, deps);
}

/** A saved empty list is deliberate. Only absence permits importing the original board. */
export async function readRegister(deps?: CacheDeps): Promise<Register> {
  const empty = { entries: [], revision: null };
  if ((deps?.checking ?? checking)()) return empty;
  const read = deps?.readTextFile ?? readTextFile;
  const path = resolveDataFile(file, deps);
  const revision = await read(path);
  if (revision !== null) return { entries: validate(JSON.parse(revision)), revision };
  const original = await read(resolveDataFile('board-config.json', deps));
  if (original === null) return empty;
  const config = parseBoardConfig(JSON.parse(original));
  const target = config && parseBoardUrl(config.url);
  if (!(config && target)) throw new Error('Cannot import saved board settings.');
  const cached = await loadCachedFactory(target.url, config.machine, deps);
  const entry = {
    id: 'f-original',
    url: target.url,
    machine: config.machine,
    name:
      cached?.factory.name
        .replace(/[\p{Cc}]/gu, ' ')
        .trim()
        .slice(0, 128) || `Project ${target.number}`,
  };
  if (cached) {
    const scoped = { ...deps, registrationId: entry.id };
    if (!(await loadCachedFactory(target.url, config.machine, scoped))) {
      const result = await saveCachedFactory(cached, scoped);
      if (!result.saved) throw new Error('Could not import the saved board cache.');
    }
  }
  try {
    return await persist([entry], null, deps);
  } catch (error) {
    const newer = await read(path);
    if (newer === null) throw error;
    return { entries: validate(JSON.parse(newer)), revision: newer };
  }
}

async function persist(
  entries: readonly Registration[],
  expected: string | null,
  deps?: CacheDeps,
): Promise<Register> {
  const normalized = validate({ version: 1, entries });
  const revision = JSON.stringify({ version: 1, entries: normalized });
  if (utf8ByteLength(revision) > (deps?.maxBytes ?? MAX_CACHE_BYTES))
    throw new Error('Factory register exceeds the local file limit.');
  if ((deps?.checking ?? checking)()) throw new Error('Cannot edit factories during checks.');
  await (deps?.writeTextFile ?? writeTextFile)(resolveDataFile(file, deps), revision, expected);
  return { entries: normalized, revision };
}

function validate(raw: unknown): Registration[] {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.entries))
    throw new Error('Cannot read the factory register.');
  const ids = new Set<string>();
  const urls = new Set<string>();
  return raw.entries.map((item: unknown) => {
    const config = parseBoardConfig(item);
    const target = config && parseBoardUrl(config.url);
    if (
      !(config && target && isRecord(item)) ||
      typeof item.id !== 'string' ||
      !/^f-[a-z0-9-]{1,64}$/.test(item.id) ||
      ids.has(item.id)
    )
      throw new Error('Invalid factory registration.');
    if (
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      item.name.length > 128 ||
      /[\p{Cc}]/u.test(item.name)
    )
      throw new Error('Enter a factory name of up to 128 characters.');
    const key = target.url.toLowerCase();
    if (urls.has(key)) throw new Error('That board is already registered.');
    ids.add(item.id);
    urls.add(key);
    return { id: item.id, name: item.name.trim(), url: target.url, machine: config.machine };
  });
}
