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

export interface RepositoryRegister {
  readonly skillDirs: readonly MachineSkillDir[];
  readonly entries: readonly RepositoryEntry[];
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

/** Reads `data/simian-space/repositories.json` (returns empty register when absent). */
export async function readRepositoryRegister(deps?: CacheDeps): Promise<RepositoryRegister> {
  const empty: RepositoryRegister = { skillDirs: [], entries: [], revision: null };
  if ((deps?.checking ?? checking)()) return empty;
  const read = deps?.readTextFile ?? readTextFile;
  const revision = await read(resolveDataFile(FILE, deps));
  if (revision === null) return empty;
  const parsed = validateRegister(JSON.parse(revision));
  return { ...parsed, revision };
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

  return await persistRegister(skillDirs, entries, prior.revision, deps);
}

async function persistRegister(
  skillDirs: readonly MachineSkillDir[],
  entries: readonly RepositoryEntry[],
  expected: string | null,
  deps?: CacheDeps,
): Promise<RepositoryRegister> {
  const normalized = validateRegister({ version: 1, skillDirs, entries });
  const revision = JSON.stringify({
    version: 1,
    skillDirs: normalized.skillDirs,
    entries: normalized.entries,
  });
  if (utf8ByteLength(revision) > (deps?.maxBytes ?? MAX_CACHE_BYTES)) {
    throw new Error('Repository register exceeds the local file limit.');
  }
  if ((deps?.checking ?? checking)()) throw new Error('Cannot edit repositories during checks.');
  await (deps?.writeTextFile ?? writeTextFile)(resolveDataFile(FILE, deps), revision, expected);
  return { ...normalized, revision };
}

function requireEntryIndex(entries: readonly RepositoryEntry[], id: string): number {
  const idx = entries.findIndex((e) => e.id === id);
  if (idx < 0) throw new Error('Repository entry not found.');
  return idx;
}

function normalizeMachine(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw new Error('Invalid machine name.');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 128 || /[\p{Cc}]/u.test(trimmed)) throw new Error('Invalid machine name.');
  return trimmed;
}

function normalizeFolder(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw new Error('Invalid folder path.');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 1024 || /[\p{Cc}]/u.test(trimmed)) throw new Error('Invalid folder path.');
  return trimmed;
}

function validateRegister(raw: unknown): {
  readonly skillDirs: readonly MachineSkillDir[];
  readonly entries: readonly RepositoryEntry[];
} {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.entries)) {
    throw new Error('Cannot read the repository register.');
  }
  const seenMachines = new Set<string>();
  const skillDirs: MachineSkillDir[] = [];
  if (raw.skillDirs !== undefined) {
    if (!Array.isArray(raw.skillDirs)) throw new Error('Invalid skill directory table.');
    for (const item of raw.skillDirs) {
      if (!isRecord(item)) throw new Error('Invalid skill directory entry.');
      const machine = normalizeMachine(item.machine);
      const path = normalizeFolder(item.path);
      const key = machine ?? '';
      if (!path || seenMachines.has(key)) throw new Error('Invalid skill directory entry.');
      seenMachines.add(key);
      skillDirs.push({ machine, path });
    }
  }

  const seenIds = new Set<string>();
  const seenRepos = new Set<string>();
  const entries: RepositoryEntry[] = raw.entries.map((item: unknown) => {
    if (!isRecord(item)) throw new Error('Invalid repository entry.');
    if (
      typeof item.id !== 'string' ||
      !/^r-[a-z0-9-]{1,64}$/.test(item.id) ||
      seenIds.has(item.id)
    ) {
      throw new Error('Invalid repository entry.');
    }
    seenIds.add(item.id);
    const target =
      typeof item.repository === 'string' ? parseRepositoryAddress(item.repository) : null;
    if (!target || seenRepos.has(target.repository.toLowerCase())) {
      throw new Error('Invalid repository entry.');
    }
    seenRepos.add(target.repository.toLowerCase());
    const phase = item.phase;
    if (phase !== 'added' && phase !== 'creating' && phase !== 'lanes-missing') {
      throw new Error('Invalid repository phase.');
    }
    const lockedAtMs =
      item.lockedAtMs === null || item.lockedAtMs === undefined
        ? null
        : typeof item.lockedAtMs === 'number' && Number.isFinite(item.lockedAtMs)
          ? item.lockedAtMs
          : Number.NaN;
    if (lockedAtMs !== null && !Number.isFinite(lockedAtMs)) {
      throw new Error('Invalid lock timestamp.');
    }
    const boardUrl =
      item.boardUrl === null || item.boardUrl === undefined
        ? null
        : typeof item.boardUrl === 'string' && parseBoardUrl(item.boardUrl) !== null
          ? (parseBoardUrl(item.boardUrl)?.url ?? null)
          : undefined;
    if (boardUrl === undefined) throw new Error('Invalid board URL.');
    const boardTitle =
      item.boardTitle === null || item.boardTitle === undefined
        ? null
        : typeof item.boardTitle === 'string' && item.boardTitle.length <= 128
          ? item.boardTitle
          : undefined;
    if (boardTitle === undefined) throw new Error('Invalid board title.');
    const expectedBoardTitle =
      item.expectedBoardTitle === null || item.expectedBoardTitle === undefined
        ? null
        : typeof item.expectedBoardTitle === 'string' && item.expectedBoardTitle.length <= 128
          ? item.expectedBoardTitle
          : undefined;
    if (expectedBoardTitle === undefined) throw new Error('Invalid expected board title.');
    const expectedBoardOwner =
      item.expectedBoardOwner === null || item.expectedBoardOwner === undefined
        ? null
        : typeof item.expectedBoardOwner === 'string' && item.expectedBoardOwner.length <= 128
          ? item.expectedBoardOwner
          : undefined;
    if (expectedBoardOwner === undefined) throw new Error('Invalid expected board owner.');
    const linkWarning =
      item.linkWarning === null || item.linkWarning === undefined
        ? null
        : typeof item.linkWarning === 'string' && item.linkWarning.length <= 512
          ? item.linkWarning
          : undefined;
    if (linkWarning === undefined) throw new Error('Invalid link warning.');
    return {
      id: item.id,
      repository: target.repository,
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
  });

  return { skillDirs, entries };
}
