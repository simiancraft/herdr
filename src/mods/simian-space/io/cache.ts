/**
 * Persistence and snapshot cache for Simian Space factory boards.
 * Stores board configuration and the last complete Factory strictly under
 * `${appHome()}/data/simian-space/` (never inside the repository).
 */

import { appHome, checking, readTextFile, writeTextFile } from 'herdr';
import { BURNDOWN_BLUEPRINT } from '../model/blueprint.data.ts';
import { formatBlueprintVersion } from '../model/factory/snapshot.ts';
import { isValidEpochMs } from '../model/time.ts';
import type {
  Card,
  CardFlag,
  CardItemType,
  Factory,
  FactoryColumn,
  IssueKind,
  KindSource,
  Phase,
  Station,
  StationPresence,
  StationRole,
} from '../model/types.ts';

export interface BoardConfig {
  url: string;
  machine: string | null;
}

export interface CachedFactory {
  url: string;
  machine: string | null;
  fetchedAtMs: number;
  factory: Factory;
}

export interface CacheDeps {
  appHome?: () => string;
  checking?: () => boolean;
  readTextFile?: (path: string) => Promise<string | null>;
  writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  /** Optional byte-limit override for tests (defaults to `MAX_CACHE_BYTES`, Herdr's 1 MiB read limit). */
  maxBytes?: number;
  /** Optional blueprint version override for tests (defaults to `formatBlueprintVersion(BURNDOWN_BLUEPRINT)`). */
  expectedBlueprintVersion?: string;
}

export type SaveCacheResult =
  | { saved: true; bytes: number }
  | { saved: false; reason: 'checking' }
  | { saved: false; reason: 'too-large'; bytes: number; maxBytes: number }
  | { saved: false; reason: 'unreadable-prior'; message: string }
  | { saved: false; reason: 'write-failed'; message: string };

export interface LoadedBoardConfig {
  readonly config: BoardConfig | null;
  readonly unreadable: boolean;
}

const DATA_SUBDIR = 'data/simian-space';
const LEGACY_DATA_SUBDIR = 'data/spaces-plus';
const BOARD_CONFIG_FILE = 'board-config.json';
const FACTORY_CACHE_FILE = 'factory-cache.json';

export const BOARD_CONFIG_VERSION = 1;
export const FACTORY_CACHE_VERSION = 4;
/** Herdr's `readTextFile` cap (1 MiB); refuse to write a cache file larger than this limit. */
export const MAX_CACHE_BYTES = 1_048_576;

/** Exact UTF-8 byte length in pure ES2022 (no Node Buffer or DOM TextEncoder required). */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function formatMiB(bytes: number): string {
  const mib = bytes / 1_048_576;
  return `${mib.toFixed(mib >= 10 ? 1 : 2)} MiB`;
}

/** Formats an honest on-screen notice when the board cache could not be written, or null when saved. */
export function formatCacheNotice(result: SaveCacheResult): string | null {
  if (result.saved || result.reason === 'checking') {
    return null;
  }
  if (result.reason === 'too-large') {
    return `Board too large to cache locally (${formatMiB(result.bytes)} exceeds ${formatMiB(result.maxBytes)} limit); live refreshes still work.`;
  }
  if (result.reason === 'unreadable-prior') {
    return `Cache save failed. Remove ${DATA_SUBDIR}/${FACTORY_CACHE_FILE} from your Herdr home to let caching resume. Live refreshes still work.`;
  }
  return 'Could not save the board cache this time. Live refreshes still work.';
}

/** Notice shown when an existing board-config.json file could not be read on startup. */
export function formatUnreadableConfigNotice(): string {
  return `Cannot read ${DATA_SUBDIR}/${BOARD_CONFIG_FILE} in your Herdr home. Move it aside, then save your settings again.`;
}

/** Formats an honest on-screen notice when saving board settings fails, split by cause. */
export function formatConfigSaveNotice(result: SaveCacheResult): string | null {
  if (result.saved || result.reason === 'checking') {
    return null;
  }
  if (result.reason === 'unreadable-prior') {
    return `Settings apply only to this session. Move ${DATA_SUBDIR}/${BOARD_CONFIG_FILE} aside in your Herdr home, then save again.`;
  }
  return 'Could not save board settings this time. Changes apply only to this session.';
}

const CARD_ITEM_TYPES = new Set<CardItemType>(['issue', 'pull-request', 'draft', 'redacted']);
const CARD_FLAGS = new Set<CardFlag>(['discrepancy', 'decision', 'dead-letter']);
const ISSUE_KINDS = new Set<IssueKind>(['feature', 'fix', 'test', 'refactor', 'docs', 'unknown']);
const KIND_SOURCES = new Set<Exclude<KindSource, null>>(['issue-type', 'label', 'title-prefix']);
const TRACKER_STATES = new Set<Card['trackerState']>(['open', 'closed', 'unknown']);
const STATION_COLUMNS = new Set<FactoryColumn>(['carving', 'delivery', 'decisions']);
const STATION_PRESENCES = new Set<StationPresence>([
  'board-and-blueprint',
  'board-only',
  'blueprint-only',
]);
const STATION_ROLES = new Set<StationRole>([
  'work',
  'decision',
  'parked',
  'dlq',
  'done',
  'unknown',
]);
const LINE_STATES = new Set<Factory['lineState']>(['active', 'paused', 'finishing', 'unknown']);

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableValidEpochMs(value: unknown): value is number | null {
  return value === null || isValidEpochMs(value);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isNullableNonNegativeSafeInt(value: unknown): value is number | null {
  return value === null || isNonNegativeSafeInt(value);
}

function isNullablePositiveSafeInt(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
}

function parseEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>): T | null {
  if (typeof value !== 'string') return null;
  for (const candidate of allowed) {
    if (candidate === value) return candidate;
  }
  return null;
}

function parsePhase(raw: unknown): Phase | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.label !== 'string') return null;
  const column = parseEnum(raw.column, STATION_COLUMNS);
  const stationIds = parseStringArray(raw.stationIds);
  if (column === null || stationIds === null || typeof raw.collapsedByDefault !== 'boolean') {
    return null;
  }
  return {
    id: raw.id,
    label: raw.label,
    column,
    stationIds,
    collapsedByDefault: raw.collapsedByDefault,
  };
}

function parseStationExits(raw: unknown): Station['exits'] | null {
  if (!Array.isArray(raw)) return null;
  const out: Station['exits'] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) return null;
    if (
      typeof entry.toStationId !== 'string' ||
      typeof entry.label !== 'string' ||
      typeof entry.condition !== 'string'
    ) {
      return null;
    }
    out.push({
      toStationId: entry.toStationId,
      label: entry.label,
      condition: entry.condition,
    });
  }
  return out;
}

function parseStationMetrics(raw: unknown): Station['metrics'] | null {
  if (!isRecord(raw)) return null;
  if (
    !(
      isNullableNonNegativeSafeInt(raw.arrivals) &&
      isNullableNonNegativeSafeInt(raw.departures) &&
      isNullableNonNegativeSafeInt(raw.retries) &&
      isNullableString(raw.waitingShare)
    )
  ) {
    return null;
  }
  return {
    arrivals: raw.arrivals,
    departures: raw.departures,
    retries: raw.retries,
    waitingShare: raw.waitingShare,
  };
}

function parseStation(raw: unknown): Station | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.code !== 'string' ||
    typeof raw.label !== 'string' ||
    typeof raw.phaseId !== 'string'
  ) {
    return null;
  }
  const column = parseEnum(raw.column, STATION_COLUMNS);
  const presence = parseEnum(raw.presence, STATION_PRESENCES);
  const role = parseEnum(raw.role, STATION_ROLES);
  const cardIds = parseStringArray(raw.cardIds);
  const exits = parseStationExits(raw.exits);
  const metrics = parseStationMetrics(raw.metrics);
  if (
    column === null ||
    presence === null ||
    role === null ||
    cardIds === null ||
    exits === null ||
    metrics === null ||
    !isNullableValidEpochMs(raw.oldestPlacedAtMs)
  ) {
    return null;
  }
  return {
    id: raw.id,
    code: raw.code,
    label: raw.label,
    phaseId: raw.phaseId,
    column,
    presence,
    role,
    cardIds,
    oldestPlacedAtMs: raw.oldestPlacedAtMs,
    exits,
    metrics,
  };
}

function parseCard(raw: unknown): Card | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
  if (!isNullablePositiveSafeInt(raw.number)) return null;

  const itemType = parseEnum(raw.itemType, CARD_ITEM_TYPES);
  if (itemType === null) return null;

  const kind = parseEnum(raw.kind, ISSUE_KINDS);
  if (kind === null) return null;

  let kindSource: KindSource;
  if (raw.kindSource === null) {
    kindSource = null;
  } else {
    const parsedSource = parseEnum(raw.kindSource, KIND_SOURCES);
    if (parsedSource === null) return null;
    kindSource = parsedSource;
  }

  const trackerState = parseEnum(raw.trackerState, TRACKER_STATES);
  let flag: CardFlag | null | undefined;
  if (raw.flag === null) {
    flag = null;
  } else {
    const parsedFlag = parseEnum(raw.flag, CARD_FLAGS);
    flag = parsedFlag !== null ? parsedFlag : undefined;
  }
  const childKeys = parseStringArray(raw.childKeys);
  const blockedByKeys = parseStringArray(raw.blockedByKeys);
  let blockedByTotal: number | null | undefined;
  if (raw.blockedByTotal === null) {
    blockedByTotal = null;
  } else if (isNonNegativeSafeInt(raw.blockedByTotal)) {
    blockedByTotal = raw.blockedByTotal;
  }

  if (
    trackerState === null ||
    childKeys === null ||
    blockedByKeys === null ||
    blockedByTotal === undefined ||
    !isNullableString(raw.repository) ||
    !isNullableString(raw.stationId) ||
    !isNullableString(raw.discrepancy) ||
    flag === undefined ||
    typeof raw.isParent !== 'boolean' ||
    !isNullableString(raw.parentRepository) ||
    !isNullablePositiveSafeInt(raw.parentNumber) ||
    !isNullableNonNegativeSafeInt(raw.childrenReported) ||
    !isNullableString(raw.waitReason) ||
    !isNullableValidEpochMs(raw.placedAtMs) ||
    !isNullableString(raw.seatLabel) ||
    !isNullableString(raw.bodyId) ||
    !isNullableString(raw.worktreePath) ||
    !isNullablePositiveSafeInt(raw.prNumber) ||
    !isNullableString(raw.prUrl) ||
    !isNullableString(raw.url) ||
    !isNullableString(raw.latestEvidence)
  ) {
    return null;
  }

  return {
    id: raw.id,
    itemType,
    repository: raw.repository,
    number: raw.number,
    title: raw.title,
    kind,
    kindSource,
    stationId: raw.stationId,
    trackerState,
    discrepancy: raw.discrepancy,
    flag,
    isParent: raw.isParent,
    parentRepository: raw.parentRepository,
    parentNumber: raw.parentNumber,
    childKeys,
    childrenReported: raw.childrenReported,
    blockedByKeys,
    blockedByTotal,
    waitReason: raw.waitReason,
    placedAtMs: raw.placedAtMs,
    seatLabel: raw.seatLabel,
    bodyId: raw.bodyId,
    worktreePath: raw.worktreePath,
    prNumber: raw.prNumber,
    prUrl: raw.prUrl,
    url: raw.url,
    latestEvidence: raw.latestEvidence,
  };
}

function parseFactory(raw: unknown): Factory | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.repository !== 'string' ||
    typeof raw.boardLabel !== 'string' ||
    typeof raw.blueprintVersion !== 'string' ||
    !isNullableString(raw.blueprintMismatchNote) ||
    typeof raw.sourceLabel !== 'string' ||
    !isValidEpochMs(raw.refreshedAtMs) ||
    !isNullableValidEpochMs(raw.boardUpdatedAtMs) ||
    !isNullableString(raw.staleError) ||
    !isNullableString(raw.pauseReason) ||
    !isNullableString(raw.driverLabel) ||
    !isNullableNonNegativeSafeInt(raw.workforceOccupied) ||
    !isNullableNonNegativeSafeInt(raw.workforceCapacity) ||
    !isNonNegativeSafeInt(raw.decisionCount) ||
    !isNonNegativeSafeInt(raw.discrepancyCount)
  ) {
    return null;
  }

  const lineState = parseEnum(raw.lineState, LINE_STATES);
  const unclassifiedCardIds = parseStringArray(raw.unclassifiedCardIds);
  if (lineState === null || unclassifiedCardIds === null) return null;

  if (!(Array.isArray(raw.phases) && Array.isArray(raw.stations) && Array.isArray(raw.cards))) {
    return null;
  }

  const phases: Phase[] = [];
  for (const item of raw.phases) {
    const parsed = parsePhase(item);
    if (parsed === null) return null;
    phases.push(parsed);
  }

  const stations: Station[] = [];
  for (const item of raw.stations) {
    const parsed = parseStation(item);
    if (parsed === null) return null;
    stations.push(parsed);
  }

  const cards: Card[] = [];
  for (const item of raw.cards) {
    const parsed = parseCard(item);
    if (parsed === null) return null;
    cards.push(parsed);
  }

  return {
    id: raw.id,
    name: raw.name,
    repository: raw.repository,
    boardLabel: raw.boardLabel,
    blueprintVersion: raw.blueprintVersion,
    blueprintMismatchNote: raw.blueprintMismatchNote,
    sourceLabel: raw.sourceLabel,
    refreshedAtMs: raw.refreshedAtMs,
    boardUpdatedAtMs: raw.boardUpdatedAtMs,
    staleError: raw.staleError,
    lineState,
    pauseReason: raw.pauseReason,
    driverLabel: raw.driverLabel,
    workforceOccupied: raw.workforceOccupied,
    workforceCapacity: raw.workforceCapacity,
    phases,
    stations,
    cards,
    unclassifiedCardIds,
    decisionCount: raw.decisionCount,
    discrepancyCount: raw.discrepancyCount,
  };
}

function parseBoardConfig(raw: unknown): BoardConfig | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== undefined && raw.version !== BOARD_CONFIG_VERSION) return null;
  if (typeof raw.url !== 'string') return null;
  const url = raw.url.trim();
  if (url.length === 0 || hasControlChar(url)) return null;
  if (!isNullableString(raw.machine)) return null;
  const machine = raw.machine === null ? null : raw.machine.trim();
  if (machine !== null && (machine.length === 0 || hasControlChar(machine))) return null;
  return {
    url,
    machine,
  };
}

function parseCachedFactory(raw: unknown): CachedFactory | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== FACTORY_CACHE_VERSION) return null;
  if (typeof raw.url !== 'string') return null;
  const url = raw.url.trim();
  if (url.length === 0 || hasControlChar(url)) return null;
  if (!isNullableString(raw.machine)) return null;
  if (!isValidEpochMs(raw.fetchedAtMs)) return null;
  const factory = parseFactory(raw.factory);
  if (factory === null) return null;
  const machine = raw.machine === null ? null : raw.machine.trim();
  if (machine !== null && (machine.length === 0 || hasControlChar(machine))) return null;
  return {
    url,
    machine,
    fetchedAtMs: raw.fetchedAtMs,
    factory,
  };
}

function resolveDataFile(fileName: string, deps?: CacheDeps, subdir = DATA_SUBDIR): string {
  const homeDir = (deps?.appHome ?? appHome)();
  const normalizedHome = homeDir.replace(/[\\/]+$/, '');
  return `${normalizedHome}/${subdir}/${fileName}`;
}

async function readJsonFileDetailed(
  path: string,
  deps?: CacheDeps,
): Promise<{ exists: boolean; parsed: unknown; unreadable: boolean }> {
  const read = deps?.readTextFile ?? readTextFile;
  let text: string | null;
  try {
    text = await read(path);
  } catch {
    return { exists: true, parsed: null, unreadable: true };
  }
  if (text === null) return { exists: false, parsed: null, unreadable: false };
  try {
    return { exists: true, parsed: JSON.parse(text) as unknown, unreadable: false };
  } catch {
    return { exists: true, parsed: null, unreadable: false };
  }
}

async function readJsonFile(path: string, deps?: CacheDeps): Promise<unknown> {
  return (await readJsonFileDetailed(path, deps)).parsed;
}

async function writeCompactJsonFile(
  path: string,
  payload: unknown,
  deps?: CacheDeps,
): Promise<SaveCacheResult> {
  const isChecking = deps?.checking ?? checking;
  if (isChecking()) return { saved: false, reason: 'checking' };

  const serialized = JSON.stringify(payload);
  const bytes = utf8ByteLength(serialized);
  const maxBytes = deps?.maxBytes ?? MAX_CACHE_BYTES;
  if (bytes > maxBytes) {
    return { saved: false, reason: 'too-large', bytes, maxBytes };
  }

  const read = deps?.readTextFile ?? readTextFile;
  const write = deps?.writeTextFile ?? writeTextFile;
  let expected: string | null = null;
  let priorUnreadable = false;
  try {
    expected = await read(path);
  } catch {
    // The prior file could not be read (for example > 1 MiB or invalid UTF-8).
    // Attempt writeTextFile with expected=null; on a compare-and-swap host with an
    // existing file the write is refused, and we report 'unreadable-prior' so the UI
    // names the exact file for the user to remove or move aside.
    priorUnreadable = true;
    expected = null;
  }
  try {
    await write(path, serialized, expected);
    return { saved: true, bytes };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (priorUnreadable) {
      return { saved: false, reason: 'unreadable-prior', message };
    }
    return { saved: false, reason: 'write-failed', message };
  }
}

/**
 * Loads the saved board configuration and reports whether an existing file could not be read.
 * When the current config file is absent, reads the prior home folder read-only and saves a
 * copy under the current folder without modifying the old file.
 */
export async function loadBoardConfigDetailed(deps?: CacheDeps): Promise<LoadedBoardConfig> {
  const path = resolveDataFile(BOARD_CONFIG_FILE, deps);
  const current = await readJsonFileDetailed(path, deps);
  if (current.exists) {
    return { config: parseBoardConfig(current.parsed), unreadable: current.unreadable };
  }
  const legacyPath = resolveDataFile(BOARD_CONFIG_FILE, deps, LEGACY_DATA_SUBDIR);
  const legacy = await readJsonFileDetailed(legacyPath, deps);
  if (legacy.unreadable) {
    return { config: null, unreadable: true };
  }
  const migrated = parseBoardConfig(legacy.parsed);
  if (migrated !== null) {
    await saveBoardConfig(migrated, deps);
  }
  return { config: migrated, unreadable: false };
}

/** Loads the saved board configuration from Herdr's app home, or returns null if absent/invalid. */
export async function loadBoardConfig(deps?: CacheDeps): Promise<BoardConfig | null> {
  return (await loadBoardConfigDetailed(deps)).config;
}

/** Persists the board configuration under Herdr's app home, reporting write outcome by cause. No-op during `herdr-app check`. */
export function saveBoardConfig(config: BoardConfig, deps?: CacheDeps): Promise<SaveCacheResult> {
  const path = resolveDataFile(BOARD_CONFIG_FILE, deps);
  return writeCompactJsonFile(path, { version: BOARD_CONFIG_VERSION, ...config }, deps);
}

/**
 * Loads the cached Factory for `url` and `machine`, or returns null on missing,
 * unreadable, corrupt, version-mismatched, blueprint-version-mismatched, or URL/machine-mismatched data.
 */
export async function loadCachedFactory(
  url: string,
  machine: string | null,
  deps?: CacheDeps,
): Promise<CachedFactory | null> {
  const path = resolveDataFile(FACTORY_CACHE_FILE, deps);
  const parsed = await readJsonFile(path, deps);
  const entry = parseCachedFactory(parsed);
  const normalizedMachine = machine !== null && machine.trim().length > 0 ? machine.trim() : null;
  const expectedBlueprint =
    deps?.expectedBlueprintVersion ?? formatBlueprintVersion(BURNDOWN_BLUEPRINT);
  if (
    entry === null ||
    entry.url !== url.trim() ||
    entry.machine !== normalizedMachine ||
    entry.factory.blueprintVersion !== expectedBlueprint
  ) {
    return null;
  }
  return entry;
}

/**
 * Persists a versioned, compact JSON Factory cache entry under Herdr's app home.
 * Refuses to write past `MAX_CACHE_BYTES` (1 MiB) and reports the outcome instead of swallowing.
 * No-op during `herdr-app check`.
 */
export function saveCachedFactory(
  entry: CachedFactory,
  deps?: CacheDeps,
): Promise<SaveCacheResult> {
  const path = resolveDataFile(FACTORY_CACHE_FILE, deps);
  return writeCompactJsonFile(path, { version: FACTORY_CACHE_VERSION, ...entry }, deps);
}
