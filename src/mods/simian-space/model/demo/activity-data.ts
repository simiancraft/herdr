/**
 * Invented record for Activity in Demo: two weeks of working days, an evening that ends with
 * the last visit, a night in which nobody watched (its turns were read afterwards), and the
 * visit going on now, which matches the demo agents' reported states. Pure; imports ONLY from
 * `model/`.
 */

import type { ActivityFactoryInput } from '../activity/types.ts';
import { stableHash } from '../assets.ts';
import { createEmptyDayRecord } from '../history/record.ts';
import {
  formatLocalDateKey,
  localDayBounds,
  recentLocalDateKeys,
  splitSpanByLocalDay,
} from '../history/time.ts';
import type {
  HistoryAfterwardsRecord,
  HistoryAgentChange,
  HistoryAgentKey,
  HistoryAgentState,
  HistoryCoverageSpan,
  HistoryDayRecord,
} from '../history/types.ts';
import type { Factory, RepositoryActivity, RepositoryMoment } from '../types.ts';

interface DemoActivity {
  readonly days: readonly HistoryDayRecord[];
  readonly factories: readonly ActivityFactoryInput[];
  readonly lastVisitMs: number;
}

/** Work from `from` to `to`, both minutes before the anchor, closed by its last turn. */
interface WorkBlock {
  readonly from: number;
  readonly to: number;
  readonly turns: number;
  /** Minutes at the end of the block spent waiting for an answer. */
  readonly waited?: number;
}

interface DemoAgent {
  readonly key: HistoryAgentKey;
  /** The day before the last visit. */
  readonly evening: readonly WorkBlock[];
  /** Turns of the night, read afterwards, in minutes before the anchor. */
  readonly night: readonly number[];
  /** States of the visit going on now, in minutes before the anchor. */
  readonly visit: readonly (readonly [minutes: number, state: HistoryAgentState])[];
}

interface DemoMoment {
  readonly minutes: number;
  readonly kind: RepositoryMoment['kind'];
  readonly number: number;
  readonly title: string;
}

interface DayDraft {
  readonly spans: HistoryCoverageSpan[];
  readonly changes: HistoryAgentChange[];
  readonly readAfterwards: HistoryAfterwardsRecord[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const STORED_DAYS = 14;
const UNWATCHED_DAY = 7;
const LAST_VISIT_MIN = 9 * 60 + 15;
const RETURN_MIN = 24;
/** Two stretches of watching before the last visit, with a break between them. */
const EVENING: readonly (readonly [from: number, to: number])[] = [
  [27 * 60, 20 * 60],
  [19 * 60 + 10, LAST_VISIT_MIN],
];

const AGENTS: readonly DemoAgent[] = [
  {
    key: { machine: 'orbital-west', terminal: 't1', startMs: null },
    evening: [
      { from: 1530, to: 1385, turns: 4 },
      { from: 1370, to: 1290, turns: 2 },
      { from: 1140, to: 1010, turns: 3, waited: 18 },
      { from: 980, to: 760, turns: 5 },
      { from: 730, to: 560, turns: 4 },
    ],
    night: [541, 528, 402, 391, 214, 196, 181],
    visit: [
      [24, 'working'],
      [17, 'done'],
      [14, 'working'],
    ],
  },
  {
    key: { machine: 'orbital-west', terminal: 't1m1', startMs: null },
    evening: [
      { from: 1400, to: 1340, turns: 2 },
      { from: 900, to: 835, turns: 2, waited: 12 },
      { from: 690, to: 640, turns: 1 },
    ],
    night: [505, 468, 377, 288, 92],
    visit: [
      [24, 'working'],
      [4, 'blocked'],
    ],
  },
  {
    key: { machine: 'orbital-west', terminal: 't2', startMs: null },
    evening: [
      { from: 1460, to: 1330, turns: 4 },
      { from: 1120, to: 1065, turns: 2 },
      { from: 1040, to: 890, turns: 4 },
      { from: 700, to: 585, turns: 3 },
    ],
    night: [470, 431, 336, 158],
    visit: [
      [24, 'working'],
      [16, 'done'],
      [9, 'working'],
    ],
  },
  {
    key: { machine: 'orbital-west', terminal: 't3', startMs: null },
    evening: [
      { from: 1240, to: 1205, turns: 1 },
      { from: 860, to: 790, turns: 2 },
    ],
    night: [262, 247, 121],
    visit: [
      [24, 'working'],
      [3, 'done'],
    ],
  },
  {
    key: { machine: 'orbital-west', terminal: 't4', startMs: null },
    evening: [{ from: 1500, to: 1420, turns: 1 }],
    night: [312],
    visit: [
      [24, 'working'],
      [22, 'idle'],
    ],
  },
  {
    key: { machine: 'forge-east', terminal: 't9', startMs: null },
    evening: [
      { from: 1350, to: 1310, turns: 1, waited: 9 },
      { from: 1000, to: 940, turns: 2 },
      { from: 620, to: 575, turns: 1 },
    ],
    night: [486, 325, 109],
    visit: [
      [24, 'idle'],
      [6, 'working'],
    ],
  },
  {
    // Closed at the end of the evening: only its record is left.
    key: { machine: 'orbital-west', terminal: 't6', startMs: null },
    evening: [
      { from: 1180, to: 1100, turns: 2 },
      { from: 880, to: 800, turns: 3 },
    ],
    night: [],
    visit: [],
  },
];

/** Sessions that began and ended during the night. */
const ENDED_SESSION_TURNS: readonly number[] = [448, 415, 352, 340];

const MERGED: RepositoryMoment['kind'] = 'merged-pull-request';
const CLOSED: RepositoryMoment['kind'] = 'closed-issue';

const NIGHT_MOMENTS: ReadonlyMap<string, readonly DemoMoment[]> = new Map([
  [
    'fac-nebula',
    [
      {
        minutes: 108,
        kind: MERGED,
        number: 415,
        title: 'fix: keep pane focus after dismissing peek overlay',
      },
      { minutes: 107, kind: CLOSED, number: 131, title: 'Pane focus is lost after a peek' },
      { minutes: 481, kind: MERGED, number: 412, title: 'feat: serial merge queue check runner' },
      { minutes: 480, kind: CLOSED, number: 128, title: 'Run merge queue checks in order' },
    ],
  ],
  [
    'ember-kiln',
    [
      { minutes: 318, kind: MERGED, number: 58, title: 'Bow · Calibrate heat sensors' },
      { minutes: 317, kind: CLOSED, number: 41, title: 'Bow heat sensors drift after launch' },
    ],
  ],
  [
    'tidal-archive',
    [{ minutes: 402, kind: CLOSED, number: 77, title: 'Reef shelf · Align hydrophone clocks' }],
  ],
  [
    'zephyr-foundry',
    [{ minutes: 1015, kind: MERGED, number: 33, title: 'Bay C · Sample wake pressure' }],
  ],
  [
    'solstice-array',
    [{ minutes: 233, kind: CLOSED, number: 19, title: 'Ring 2 · Clean heliostat facet' }],
  ],
]);

const OLDER_TITLES: readonly string[] = [
  'fix: trim trailing whitespace in terminal copy helper',
  'test: verify family filter counts parent separately from children',
  'docs: document burndown blueprint version comparison rules',
  'refactor: isolate board discrepancy reporting from alerts',
];

/**
 * The record behind Demo's Activity. Everything hangs on `anchorMs`, when the demo data was
 * made; `nowMs` only extends the visit going on now.
 */
export function buildDemoActivity(
  anchorMs: number,
  nowMs: number,
  factories: readonly Pick<Factory, 'id' | 'name' | 'repository' | 'refreshedAtMs'>[],
): DemoActivity {
  const drafts = new Map<string, DayDraft>();
  addOlderDays(drafts, anchorMs);
  for (const [from, to] of EVENING) {
    addWatched(drafts, anchorMs - from * MINUTE_MS, anchorMs - to * MINUTE_MS);
  }
  addWatched(drafts, anchorMs - RETURN_MIN * MINUTE_MS, Math.max(anchorMs, nowMs));
  for (const agent of AGENTS) {
    addEvening(drafts, agent, anchorMs);
    for (const [index, [minutes, state]] of agent.visit.entries()) {
      const from = agent.visit[index - 1]?.[1] ?? null;
      addChange(drafts, anchorMs - minutes * MINUTE_MS, agent.key, from, state, null);
    }
    addNight(drafts, agent.key, agent.night, anchorMs);
  }
  addNight(drafts, null, ENDED_SESSION_TURNS, anchorMs);
  return {
    days: [...drafts].sort(([a], [b]) => (a < b ? -1 : 1)).map(finishDay),
    factories: factories.map((factory) => ({
      id: factory.id,
      name: factory.name,
      repositoryActivity: repositoryRecord(factory, anchorMs),
    })),
    lastVisitMs: anchorMs - LAST_VISIT_MIN * MINUTE_MS,
  };
}

function finishDay([date, draft]: readonly [string, DayDraft]): HistoryDayRecord {
  return {
    ...createEmptyDayRecord(date),
    spans: draft.spans.sort((a, b) => a.startMs - b.startMs),
    changes: draft.changes.sort((a, b) => a.atMs - b.atMs),
    readAfterwards: draft.readAfterwards,
  };
}

function dayDraft(drafts: Map<string, DayDraft>, date: string): DayDraft {
  const existing = drafts.get(date);
  if (existing !== undefined) return existing;
  const draft: DayDraft = { spans: [], changes: [], readAfterwards: [] };
  drafts.set(date, draft);
  return draft;
}

function addWatched(drafts: Map<string, DayDraft>, fromMs: number, toMs: number): void {
  for (const { date, startMs, endMs } of splitSpanByLocalDay(fromMs, toMs)) {
    dayDraft(drafts, date).spans.push({ startMs, endMs });
  }
}

function addChange(
  drafts: Map<string, DayDraft>,
  atMs: number,
  agent: HistoryAgentKey,
  from: HistoryAgentState | null,
  to: HistoryAgentState,
  turn: number | null,
): void {
  dayDraft(drafts, formatLocalDateKey(atMs)).changes.push({ atMs, agent, from, to, turn });
}

function addEvening(drafts: Map<string, DayDraft>, agent: DemoAgent, anchorMs: number): void {
  const at = (minutes: number) => anchorMs - minutes * MINUTE_MS;
  for (const [from, to] of EVENING) {
    addChange(drafts, at(from), agent.key, null, 'idle', 0);
    const blocks = agent.evening.filter((block) => block.from <= from && block.to >= to);
    let turn = 0;
    for (const block of blocks) {
      const { waited = 0 } = block;
      addWork(drafts, agent.key, at(block.from), at(block.to), block.turns, waited, turn);
      turn += block.turns;
    }
  }
}

// One block of work: a turn at even distances, the last one at its end, then idle.
function addWork(
  drafts: Map<string, DayDraft>,
  agent: HistoryAgentKey,
  fromMs: number,
  toMs: number,
  turns: number,
  waitedMin: number,
  firstTurn: number,
): void {
  addChange(drafts, fromMs, agent, 'idle', 'working', firstTurn);
  for (let turn = 1; turn < turns; turn += 1) {
    const atMs = fromMs + ((toMs - fromMs) * turn) / turns;
    addChange(drafts, atMs, agent, 'working', 'working', firstTurn + turn);
  }
  if (waitedMin > 0) {
    const waitMs = toMs - waitedMin * MINUTE_MS;
    addChange(drafts, waitMs, agent, 'working', 'blocked', firstTurn + turns - 1);
  }
  const last = waitedMin > 0 ? 'blocked' : 'working';
  addChange(drafts, toMs, agent, last, 'done', firstTurn + turns);
  addChange(drafts, toMs + 2 * MINUTE_MS, agent, 'done', 'idle', firstTurn + turns);
}

// Turns read from the session records are kept under the day in which they finished.
function addNight(
  drafts: Map<string, DayDraft>,
  agent: HistoryAgentKey | null,
  minutes: readonly number[],
  anchorMs: number,
): void {
  const byDate = new Map<string, number[]>();
  for (const minute of minutes) {
    const atMs = anchorMs - minute * MINUTE_MS;
    const date = formatLocalDateKey(atMs);
    byDate.set(date, [...(byDate.get(date) ?? []), atMs]);
  }
  for (const [date, times] of byDate) {
    const sorted = times.sort((a, b) => a - b);
    dayDraft(drafts, date).readAfterwards.push({
      machine: agent?.machine ?? 'orbital-west',
      software: agent === null ? 'codex' : 'claude-code',
      state: agent === null ? 'ended' : 'live',
      terminal: agent?.terminal ?? null,
      startMs: null,
      recordAtMs: (sorted[0] ?? anchorMs) - 20 * MINUTE_MS,
      lastAtMs: sorted.at(-1) ?? anchorMs,
      turns: sorted.map((atMs) => ({ atMs, durationMs: null })),
      questions: [],
    });
  }
}

// Ordinary working days, each a little different, and one day without a record.
function addOlderDays(drafts: Map<string, DayDraft>, anchorMs: number): void {
  const eveningFromMs = anchorMs - (EVENING[0]?.[0] ?? 0) * MINUTE_MS;
  for (const [age, date] of recentLocalDateKeys(anchorMs, STORED_DAYS).entries()) {
    const bounds = localDayBounds(date);
    if (bounds === null || age === UNWATCHED_DAY) continue;
    const openMs = bounds.startMs + 8 * HOUR_MS + roll(date, 90) * MINUTE_MS;
    const closeMs = bounds.startMs + 17 * HOUR_MS + roll(`${date}/close`, 200) * MINUTE_MS;
    if (closeMs >= eveningFromMs) continue;
    addWatched(drafts, openMs, closeMs);
    for (const { key } of AGENTS) {
      addChange(drafts, openMs, key, null, 'idle', 0);
      let fromMs = openMs + (10 + roll(`${date}/${key.terminal}`, 80)) * MINUTE_MS;
      let turn = 0;
      for (let block = 0; block < 4; block += 1) {
        const seed = `${date}/${key.terminal}/${block}`;
        const toMs = fromMs + (35 + roll(seed, 95)) * MINUTE_MS;
        if (toMs + 5 * MINUTE_MS >= closeMs) break;
        const turns = 1 + roll(`${seed}/turns`, 4);
        addWork(drafts, key, fromMs, toMs, turns, roll(`${seed}/wait`, 5) === 0 ? 15 : 0, turn);
        turn += turns;
        fromMs = toMs + (15 + roll(`${seed}/rest`, 100)) * MINUTE_MS;
      }
    }
  }
}

function repositoryRecord(
  factory: Pick<Factory, 'id' | 'repository' | 'refreshedAtMs'>,
  anchorMs: number,
): RepositoryActivity {
  const older: DemoMoment[] = [];
  for (let day = 2; day < STORED_DAYS - 1; day += 1) {
    const seed = `${factory.id}/${day}`;
    if (roll(seed, 3) === 0) continue;
    const minutes = day * 24 * 60 + roll(`${seed}/at`, 300);
    const title = OLDER_TITLES[roll(`${seed}/title`, OLDER_TITLES.length)] ?? '';
    const kind = roll(`${seed}/kind`, 3) === 0 ? CLOSED : MERGED;
    older.push({ minutes, kind, number: 30 - day, title });
  }
  const moments = [...(NIGHT_MOMENTS.get(factory.id) ?? []), ...older].map(
    ({ minutes, kind, number, title }): RepositoryMoment => ({
      kind,
      atMs: anchorMs - minutes * MINUTE_MS,
      repository: factory.repository,
      number,
      title,
      url: `https://github.com/${factory.repository}/${kind === MERGED ? 'pull' : 'issues'}/${number}`,
    }),
  );
  const items = moments
    .filter((moment) => moment.atMs <= factory.refreshedAtMs)
    .sort((a, b) => b.atMs - a.atMs);
  return {
    merged: countByDay(items, MERGED, factory.refreshedAtMs),
    closed: countByDay(items, CLOSED, factory.refreshedAtMs),
    readAt: factory.refreshedAtMs,
    latest: items[0]?.atMs ?? null,
    moments: { items, olderLeftOut: false },
  };
}

function countByDay(
  moments: readonly RepositoryMoment[],
  kind: RepositoryMoment['kind'],
  readAtMs: number,
): number[] {
  const counts = Array.from({ length: STORED_DAYS }, () => 0);
  const todayMs = localDayBounds(formatLocalDateKey(readAtMs))?.startMs ?? readAtMs;
  for (const moment of moments) {
    if (moment.kind !== kind) continue;
    const dayMs = localDayBounds(formatLocalDateKey(moment.atMs))?.startMs ?? moment.atMs;
    const index = STORED_DAYS - 1 - Math.round((todayMs - dayMs) / DAY_MS);
    if (index >= 0) counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

/** The same whole number below `sides` for the same seed, every time. */
function roll(seed: string, sides: number): number {
  return stableHash(seed) % sides;
}
