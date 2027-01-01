/**
 * Local CAS-backed persistence for added repositories awaiting board setup and
 * per-machine skill folder paths (`data/simian-space/repositories.json`).
 * Separate from `factories.json` so existing factory registers stay untouched.
 */

import { checking, readTextFile, writeTextFile } from 'herdr';
import { parseBoardUrl, parseRepositoryAddress } from '../model/board-url.ts';
import { isRecord } from '../model/guards.ts';
import {
  isProvisionLockActive,
  type RepositoryEntry,
  type RepositoryPhase,
} from '../model/provisioning.ts';
import { utf8ByteLength } from '../model/utf8-length.ts';
import { type CacheDeps, MAX_CACHE_BYTES, resolveDataFile } from './cache.ts';

interface MachineSkillDir {
  readonly machine: string | null;
  readonly path: string;
}

/** A part of the file that this version cannot read; every save writes it back as it was. */
interface UnreadablePart {
  readonly list: 'skillDirs' | 'entries';
  readonly index: number;
  readonly raw: unknown;
  readonly reason: string;
}

interface RegisterContent {
  readonly skillDirs: readonly MachineSkillDir[];
  readonly entries: readonly RepositoryEntry[];
  readonly unreadable: readonly UnreadablePart[];
}

export interface RepositoryRegister extends RegisterContent {
  readonly revision: string | null;
}

export type RepositoryRegisterChange =
  | {
      readonly kind: 'add';
      readonly repository: string;
      readonly machine: string | null;
      readonly folder: string | null;
      readonly hasConfigOnDefaultBranch?: boolean | undefined;
    }
  | { readonly kind: 'set-folder'; readonly id: string; readonly folder: string | null }
  | { readonly kind: 'set-machine'; readonly id: string; readonly machine: string | null }
  | { readonly kind: 'set-skill-dir'; readonly machine: string | null; readonly path: string }
  | {
      readonly kind: 'acquire-lock';
      readonly id: string;
      readonly phase: RepositoryPhase;
      readonly nowMs: number;
      readonly boardUrl?: string | null | undefined;
      readonly boardTitle?: string | null | undefined;
      readonly expectedBoardTitle?: string | null | undefined;
      readonly expectedBoardOwner?: string | null | undefined;
      readonly linkWarning?: string | null | undefined;
    }
  | {
      readonly kind: 'advance-phase';
      readonly id: string;
      readonly phase: RepositoryPhase;
      readonly nowMs: number;
      readonly boardUrl?: string | null | undefined;
      readonly boardTitle?: string | null | undefined;
      readonly expectedBoardTitle?: string | null | undefined;
      readonly expectedBoardOwner?: string | null | undefined;
      readonly linkWarning?: string | null | undefined;
    }
  | {
      readonly kind: 'release-lock';
      readonly id: string;
      readonly phase?: RepositoryPhase | undefined;
      readonly boardUrl?: string | null | undefined;
      readonly boardTitle?: string | null | undefined;
      readonly expectedBoardTitle?: string | null | undefined;
      readonly expectedBoardOwner?: string | null | undefined;
      readonly linkWarning?: string | null | undefined;
    }
  | { readonly kind: 'remove'; readonly id: string };

const FILE = 'repositories.json';

/** Returns the remembered skill folder path for `machine`, or null when unset. */
export function getSkillDirForMachine(
  register: Pick<RepositoryRegister, 'skillDirs'> | null | undefined,
  machine: string | null,
): string | null {
  if (!register) return null;
  const found = register.skillDirs.find((entry) => entry.machine === machine);
  return found?.path ?? null;
}

/** The repository an entry names, also when the rest of the entry cannot be read. */
export function repositoryNamedBy(raw: unknown): string | null {
  if (!(isRecord(raw) && typeof raw.repository === 'string')) return null;
  return parseRepositoryAddress(raw.repository)?.repository ?? null;
}

/**
 * Reads `data/simian-space/repositories.json` (returns empty register when absent). Parts that
 * cannot be read are listed in `unreadable`; only a file without any readable list throws.
 */
export async function readRepositoryRegister(deps?: CacheDeps): Promise<RepositoryRegister> {
  const empty: RepositoryRegister = { skillDirs: [], entries: [], unreadable: [], revision: null };
  if ((deps?.checking ?? checking)()) return empty;
  const read = deps?.readTextFile ?? readTextFile;
  const revision = await read(resolveDataFile(FILE, deps));
  if (revision === null) return empty;
  return { ...parseRegister(JSON.parse(revision)), revision };
}

/** Applies one validated mutation and persists via compare-and-swap. */
export async function changeRepositoryRegister(
  prior: RepositoryRegister,
  change: RepositoryRegisterChange,
  deps?: CacheDeps,
): Promise<RepositoryRegister> {
  const entries = [...prior.entries];
  const skillDirs = [...prior.skillDirs];

  switch (change.kind) {
    case 'add': {
      const target = parseRepositoryAddress(change.repository);
      if (!target) throw new Error('Enter a valid GitHub repository (owner/repo or URL).');
      if (entries.some((e) => e.repository.toLowerCase() === target.repository.toLowerCase())) {
        throw new Error('That repository is already listed.');
      }
      if (
        prior.unreadable.some(
          ({ raw }) => repositoryNamedBy(raw)?.toLowerCase() === target.repository.toLowerCase(),
        )
      ) {
        throw new Error('That repository is already listed, but its entry could not be read.');
      }
      entries.push({
        id: `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
        repository: target.repository,
        machine: normalizeMachine(change.machine),
        folder: normalizeFolder(change.folder),
        phase: 'added',
        lockedAtMs: null,
        hasConfigOnDefaultBranch: change.hasConfigOnDefaultBranch === true,
      });
      break;
    }
    case 'set-skill-dir': {
      const machine = normalizeMachine(change.machine);
      const cleanPath = normalizeFolder(change.path);
      if (!cleanPath) throw new Error('Choose a valid skill folder path.');
      const idx = skillDirs.findIndex((s) => s.machine === machine);
      if (idx >= 0) skillDirs[idx] = { machine, path: cleanPath };
      else skillDirs.push({ machine, path: cleanPath });
      break;
    }
    case 'set-folder': {
      const idx = requireEntryIndex(entries, change.id);
      const current = entries[idx];
      if (!current) throw new Error('Repository entry not found.');
      entries[idx] = { ...current, folder: normalizeFolder(change.folder) };
      break;
    }
    case 'set-machine': {
      const idx = requireEntryIndex(entries, change.id);
      const current = entries[idx];
      if (!current) throw new Error('Repository entry not found.');
      const nextMachine = normalizeMachine(change.machine);
      entries[idx] = {
        ...current,
        machine: nextMachine,
        folder: nextMachine === current.machine ? current.folder : null,
      };
      break;
    }
    case 'acquire-lock': {
      const idx = requireEntryIndex(entries, change.id);
      const current = entries[idx];
      if (!current) throw new Error('Repository entry not found.');
      if (isProvisionLockActive(current, change.nowMs)) {
        throw new Error('Board setup is already running for this repository.');
      }
      entries[idx] = {
        ...current,
        phase: change.phase,
        lockedAtMs: change.nowMs,
        ...(change.boardUrl !== undefined ? { boardUrl: change.boardUrl } : {}),
        ...(change.boardTitle !== undefined ? { boardTitle: change.boardTitle } : {}),
        ...(change.expectedBoardTitle !== undefined
          ? { expectedBoardTitle: change.expectedBoardTitle }
          : {}),
        ...(change.expectedBoardOwner !== undefined
          ? { expectedBoardOwner: change.expectedBoardOwner }
          : {}),
        ...(change.linkWarning !== undefined ? { linkWarning: change.linkWarning } : {}),
      };
      break;
    }
    case 'advance-phase': {
      const idx = requireEntryIndex(entries, change.id);
      const current = entries[idx];
      if (!current) throw new Error('Repository entry not found.');
      entries[idx] = {
        ...current,
        phase: change.phase,
        lockedAtMs: change.nowMs,
        ...(change.boardUrl !== undefined ? { boardUrl: change.boardUrl } : {}),
        ...(change.boardTitle !== undefined ? { boardTitle: change.boardTitle } : {}),
        ...(change.expectedBoardTitle !== undefined
          ? { expectedBoardTitle: change.expectedBoardTitle }
          : {}),
        ...(change.expectedBoardOwner !== undefined
          ? { expectedBoardOwner: change.expectedBoardOwner }
          : {}),
        ...(change.linkWarning !== undefined ? { linkWarning: change.linkWarning } : {}),
      };
      break;
    }
    case 'release-lock': {
      const idx = requireEntryIndex(entries, change.id);
      const current = entries[idx];
      if (!current) throw new Error('Repository entry not found.');
      entries[idx] = {
        ...current,
        lockedAtMs: null,
        ...(change.phase !== undefined ? { phase: change.phase } : {}),
        ...(change.boardUrl !== undefined ? { boardUrl: change.boardUrl } : {}),
        ...(change.boardTitle !== undefined ? { boardTitle: change.boardTitle } : {}),
        ...(change.expectedBoardTitle !== undefined
          ? { expectedBoardTitle: change.expectedBoardTitle }
          : {}),
        ...(change.expectedBoardOwner !== undefined
          ? { expectedBoardOwner: change.expectedBoardOwner }
          : {}),
        ...(change.linkWarning !== undefined ? { linkWarning: change.linkWarning } : {}),
      };
      break;
    }
    case 'remove': {
      const idx = requireEntryIndex(entries, change.id);
      entries.splice(idx, 1);
      break;
    }
  }

  return await persistRegister({ ...prior, skillDirs, entries }, deps);
}

async function persistRegister(
  next: RepositoryRegister,
  deps?: CacheDeps,
): Promise<RepositoryRegister> {
  const own = parseRegister({ version: 1, skillDirs: next.skillDirs, entries: next.entries });
  if (own.unreadable[0]) throw new Error(`Cannot save: ${own.unreadable[0].reason}.`);
  const revision = JSON.stringify({
    version: 1,
    skillDirs: withUnreadable('skillDirs', own.skillDirs, next.unreadable),
    entries: withUnreadable('entries', own.entries, next.unreadable),
  });
  if (utf8ByteLength(revision) > (deps?.maxBytes ?? MAX_CACHE_BYTES)) {
    throw new Error('Repository register exceeds the local file limit.');
  }
  if ((deps?.checking ?? checking)()) throw new Error('Cannot edit repositories during checks.');
  await (deps?.writeTextFile ?? writeTextFile)(
    resolveDataFile(FILE, deps),
    revision,
    next.revision,
  );
  return { ...parseRegister(JSON.parse(revision)), revision };
}

/** The saved list: what was read, with each unreadable part back in its place. */
function withUnreadable(
  list: UnreadablePart['list'],
  readable: readonly unknown[],
  unreadable: readonly UnreadablePart[],
): readonly unknown[] {
  const saved = [...readable];
  for (const part of unreadable) if (part.list === list) saved.splice(part.index, 0, part.raw);
  return saved;
}

function requireEntryIndex(entries: readonly RepositoryEntry[], id: string): number {
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) throw new Error('Repository entry not found.');
  return idx;
}

function normalizeMachine(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw new Error('invalid machine name');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 128 || /[\p{Cc}]/u.test(trimmed)) throw new Error('invalid machine name');
  return trimmed;
}

function normalizeFolder(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw new Error('invalid folder path');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 1024 || /[\p{Cc}]/u.test(trimmed)) throw new Error('invalid folder path');
  return trimmed;
}

function parseRegister(raw: unknown): RegisterContent {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.entries)) {
    throw new Error('Cannot read the repository register.');
  }
  const unreadable: UnreadablePart[] = [];
  const readEach = <T>(
    list: UnreadablePart['list'],
    items: readonly unknown[],
    read: (item: Readonly<Record<string, unknown>>) => T,
  ): T[] =>
    items.flatMap((item, index) => {
      try {
        if (!isRecord(item)) throw new Error('not an entry');
        return [read(item)];
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'not valid';
        unreadable.push({ list, index, raw: item, reason });
        return [];
      }
    });

  const machines = new Set<string | null>();
  // A value that is no list counts as its one unreadable item, so a save keeps it too.
  const savedDirs = raw.skillDirs ?? [];
  const skillDirs = readEach(
    'skillDirs',
    Array.isArray(savedDirs) ? savedDirs : [savedDirs],
    (item): MachineSkillDir => {
      const machine = normalizeMachine(item.machine);
      const path = normalizeFolder(item.path);
      if (!path) throw new Error('no folder path');
      if (machines.has(machine)) throw new Error('machine listed twice');
      machines.add(machine);
      return { machine, path };
    },
  );

  const ids = new Set<string>();
  const repositories = new Set<string>();
  const entries = readEach('entries', raw.entries, (item) => {
    const entry = parseEntry(item);
    const repository = entry.repository.toLowerCase();
    if (repositories.has(repository)) throw new Error('repository listed twice');
    if (ids.has(entry.id)) throw new Error('id used twice');
    repositories.add(repository);
    ids.add(entry.id);
    return entry;
  });
  return { skillDirs, entries, unreadable };
}

function parseEntry(item: Readonly<Record<string, unknown>>): RepositoryEntry {
  const repository = repositoryNamedBy(item);
  if (!repository) throw new Error('invalid repository address');
  const { id, phase, lockedAtMs = null } = item;
  if (typeof id !== 'string' || !/^r-[a-z0-9-]{1,64}$/.test(id)) throw new Error('invalid id');
  if (phase !== 'added' && phase !== 'creating' && phase !== 'lanes-missing') {
    const shown =
      typeof phase === 'string' && phase.length <= 32 ? ` ${JSON.stringify(phase)}` : '';
    throw new Error(`unknown phase${shown}`);
  }
  if (lockedAtMs !== null && !(typeof lockedAtMs === 'number' && Number.isFinite(lockedAtMs))) {
    throw new Error('invalid lock time');
  }
  const savedUrl = optionalText(item.boardUrl, 'board address');
  const boardUrl = savedUrl === null ? null : parseBoardUrl(savedUrl)?.url;
  if (boardUrl === undefined) throw new Error('invalid board address');
  const boardTitle = optionalText(item.boardTitle, 'board title', 128);
  const expectedBoardTitle = optionalText(item.expectedBoardTitle, 'expected board title', 128);
  const expectedBoardOwner = optionalText(item.expectedBoardOwner, 'expected board owner', 128);
  const linkWarning = optionalText(item.linkWarning, 'link warning', 512);
  return {
    id,
    repository,
    machine: normalizeMachine(item.machine),
    folder: normalizeFolder(item.folder),
    phase,
    lockedAtMs,
    ...(boardUrl !== null ? { boardUrl } : {}),
    ...(boardTitle !== null ? { boardTitle } : {}),
    ...(expectedBoardTitle !== null ? { expectedBoardTitle } : {}),
    ...(expectedBoardOwner !== null ? { expectedBoardOwner } : {}),
    ...(linkWarning !== null ? { linkWarning } : {}),
    ...(item.hasConfigOnDefaultBranch === true ? { hasConfigOnDefaultBranch: true } : {}),
  };
}

function optionalText(
  value: unknown,
  name: string,
  maxLength = Number.POSITIVE_INFINITY,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > maxLength) throw new Error(`invalid ${name}`);
  return value;
}
