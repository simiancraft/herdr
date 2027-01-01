import { checking } from 'herdr';
import { parseBoardUrl } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import { utf8ByteLength } from '../model/utf8-length.ts';
import {
  type BoardConfig,
  type CacheDeps,
  loadCachedFactory,
  MAX_CACHE_BYTES,
  parseBoardConfig,
  resolveDataFile,
  saveCachedFactory,
} from './cache.ts';
import { readWholeFile, writeWholeFile } from './whole-file.ts';

export interface Registration extends BoardConfig {
  readonly id: string;
  readonly paused?: boolean;
  readonly name: string;
}
export interface Register {
  readonly entries: readonly Registration[];
  readonly revision: string | null;
}
const file = 'factories.json';

export type RegisterChange =
  | { kind: 'add'; name: string; config: BoardConfig }
  | { kind: 'batch'; boards: readonly (BoardConfig & { name: string })[] }
  | { kind: 'restore'; entry: Registration; index: number }
  | { kind: 'pause'; id: string; paused: boolean }
  | { kind: 'machine'; id: string; machine: string | null }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'remove'; id: string };

/** Resolve ties in registration order. */
export function preferredReader(entries: readonly Registration[]) {
  const counts = new Map<string | null, number>();
  for (const e of entries) counts.set(e.machine, (counts.get(e.machine) ?? 0) + 1);
  let best: string | null = null;
  let max = 0;
  for (const [machine, n] of counts)
    if (n > max) {
      best = machine;
      max = n;
    }
  return best;
}

export function changeRegister(
  prior: Register,
  change: RegisterChange,
  deps?: CacheDeps,
): Promise<Register> {
  const entries = [...prior.entries];
  if (change.kind === 'restore') entries.splice(change.index, 0, change.entry);
  else if (change.kind === 'add' || change.kind === 'batch') {
    const boards =
      change.kind === 'add' ? [{ ...change.config, name: change.name }] : change.boards;
    for (const board of boards)
      entries.push({
        ...board,
        id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      });
  } else {
    const idx = entries.findIndex((e) => e.id === change.id);
    const entry = entries[idx];
    if (!entry) throw new Error('Factory no longer registered.');
    switch (change.kind) {
      case 'remove':
        entries.splice(idx, 1);
        break;
      case 'pause':
        entries[idx] = { ...entry, paused: change.paused };
        break;
      case 'machine':
        entries[idx] = { ...entry, machine: change.machine };
        break;
      case 'rename':
        entries[idx] = { ...entry, name: change.name };
        break;
    }
  }
  return persist(entries, prior.revision, deps);
}

/** A saved empty list is deliberate. Only absence permits importing the original board. */
export async function readRegister(deps?: CacheDeps): Promise<Register> {
  const empty = { entries: [], revision: null };
  if ((deps?.checking ?? checking)()) return empty;
  const path = resolveDataFile(file, deps);
  const revision = await readWholeFile(path, deps?.readTextFile);
  if (revision !== null) return { entries: validate(JSON.parse(revision)), revision };
  const original = await readWholeFile(
    resolveDataFile('board-config.json', deps),
    deps?.readTextFile,
  );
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
    const newer = await readWholeFile(path, deps?.readTextFile);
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
  await writeWholeFile(resolveDataFile(file, deps), revision, expected, deps?.writeTextFile);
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
      (item.paused !== undefined && typeof item.paused !== 'boolean') ||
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
    return {
      ...(item.paused ? { paused: true } : {}),
      id: item.id,
      name: item.name.trim(),
      url: target.url,
      machine: config.machine,
    };
  });
}
