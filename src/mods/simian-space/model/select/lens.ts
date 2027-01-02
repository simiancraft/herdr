/**
 * A question asked of the whole map or of one system, and its answers: the agents that stand out.
 * The drawing asks only whether an agent is an answer and what its number is; the words for the
 * legend are here as well.
 */

import { formatShortAge } from '../format/time.ts';
import { contextShare, rateBound, totalRate } from '../format/usage.ts';
import type { Body, ScanMode, SimianSpaceSnapshot } from '../types.ts';
import { isHostUnavailable } from './availability.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

export type LensQuestion = 'attention' | 'consumption' | 'context';
/** Those that a system is asked as well, where the chart above its planets answers them too. */
export type ChartQuestion = Exclude<LensQuestion, 'attention'>;

export interface Lens {
  readonly question: LensQuestion;
  /** The number of each agent that stands out, by the id of its body, without its unit. */
  readonly answers: ReadonlyMap<string, string>;
  /** Follows every number that is drawn. In a narrow window there is none; the legend names it. */
  readonly unit: string;
  /** So many agents did not say. */
  readonly unknown: number;
}

interface LensWords {
  readonly title: string;
  readonly meaning: string;
  /** Null when every agent said it. */
  readonly unknown: string | null;
}

interface Reading {
  /** Zero is known, and no answer. */
  readonly value: number;
  readonly text: string;
}

const MAX_ANSWERS = 5;
/** Everyone who waits comes before everyone who failed, as the "Needs you" button names them. */
const WAITS = 1e15;
/** Stands for a time that is not known, which the tooltip says in words. */
const NO_TIME = '–';
const COUNTS = ['', '', 'two', 'three', 'four', 'five'];

const QUESTIONS: Readonly<
  Record<
    LensQuestion,
    {
      readonly read: (body: Body, nowMs: number) => Reading | null;
      /** Follows the number where there is room. */
      readonly unit: string;
      /** What counts for an agent that stands out already: a little more than it has. */
      readonly held: (value: number) => number;
      /** What stands out: one of them, and several. */
      readonly one: string;
      readonly several: string;
      /** The title where nobody stands out; else that of several. */
      readonly none?: string;
      readonly meaning: string;
      readonly nobody: string;
    }
  >
> = {
  attention: {
    read: ({ status, sinceMs, sinceSource }, nowMs) => {
      if (status === 'unknown') return null;
      if (status !== 'blocked' && status !== 'error') return { value: 0, text: '' };
      const age = formatShortAge(sinceMs, nowMs, sinceSource);
      const lasted = age === null || sinceMs === null ? 0 : Math.max(0, nowMs - sinceMs);
      return { value: (status === 'blocked' ? WAITS : 1) + lasted, text: age ?? NO_TIME };
    },
    unit: '',
    held: (value) => value,
    one: 'one who needs you',
    several: 'who need you first',
    none: 'needs you',
    meaning: 'Number · waiting for so long, or failed so long ago; who waits comes first',
    nobody: 'Nobody needs you',
  },
  consumption: {
    read: (body) => {
      const rate = totalRate(body);
      return rate === null ? null : { value: rate, text: rateBound(body) };
    },
    unit: '/min',
    held: (value) => value * 1.1,
    one: 'largest user',
    several: 'largest users',
    meaning: 'Number · tokens read and written per minute, over five minutes',
    nobody: 'Nobody uses tokens now',
  },
  context: {
    read: (body) => {
      const share = contextShare(body);
      return share === null ? null : { value: share, text: `${Math.floor(share * 100 + 1e-9)}%` };
    },
    unit: '',
    held: (value) => value + 0.02,
    one: 'fullest context',
    several: 'fullest contexts',
    meaning: 'Number · context in use',
    nobody: 'Every context is empty',
  },
};

export function chartQuestion(scan: ScanMode): ChartQuestion | null {
  return scan === 'consumption' || scan === 'context' ? scan : null;
}

/** Attention is a question to the map alone: a system shows everyone who needs a person anyway. */
export function lensQuestion(scan: ScanMode, onMap: boolean): LensQuestion | null {
  return onMap && scan === 'attention' ? scan : chartQuestion(scan);
}

/** The number of an agent with its unit, as the tooltips say it in every window. */
export function lensNumber(question: LensQuestion, text: string): string {
  return text === NO_TIME ? 'time not known' : `${text}${QUESTIONS[question].unit}`;
}

/** What an agent says to the question; null where it is not known, or only from before. */
export function lensReading(
  question: LensQuestion,
  body: Body,
  index: Pick<SnapshotIndex, 'machineById'>,
  nowMs: number,
): Reading | null {
  return isHostUnavailable(body, index) ? null : QUESTIONS[question].read(body, nowMs);
}

/**
 * The first five, equal ones in the order of their ids. Who stood out before keeps the place until
 * another is clearly ahead, so that two with nearly the same number do not take turns.
 */
export function askLens(
  question: LensQuestion,
  bodies: readonly Body[],
  index: Pick<SnapshotIndex, 'machineById'>,
  nowMs: number,
  before: Pick<Lens['answers'], 'has'> = new Map(),
  isNarrow = false,
): Lens {
  const { held, unit } = QUESTIONS[question];
  const ranked: { readonly id: string; readonly text: string; readonly rank: number }[] = [];
  let unknown = 0;
  for (const body of bodies) {
    const reading = lensReading(question, body, index, nowMs);
    if (reading === null) unknown++;
    else if (reading.value > 0)
      ranked.push({
        id: body.id,
        text: reading.text,
        rank: before.has(body.id) ? held(reading.value) : reading.value,
      });
  }
  ranked.sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
  return {
    question,
    answers: new Map(ranked.slice(0, MAX_ANSWERS).map(({ id, text }) => [id, text])),
    unit: isNarrow ? '' : unit,
    unknown,
  };
}

export function lensWords({
  question,
  answers,
  unknown,
}: Pick<Lens, 'question' | 'answers' | 'unknown'>): LensWords {
  const { one, several, none = several, meaning, nobody } = QUESTIONS[question];
  const count = answers.size;
  const words = count === 0 ? none : count === 1 ? one : `${COUNTS[count]} ${several}`;
  return {
    title: words.charAt(0).toUpperCase() + words.slice(1),
    meaning: count > 0 ? meaning : nobody,
    unknown: unknown > 0 ? `${unknown} not known` : null,
  };
}

/**
 * Asks once for each snapshot, however often it is drawn, and remembers who stood out. How long
 * someone waits grows without a new snapshot, so that question is asked again with each second.
 */
export class KeptLens {
  private snapshot: object | null = null;
  private systemId: string | null = null;
  private isNarrow = false;
  private second = 0;
  private last: Lens | null = null;
  /** The same object for as long as the answers stay the same. */
  ask(
    question: LensQuestion | null,
    snapshot: Pick<SimianSpaceSnapshot, 'bodies'>,
    index: Pick<SnapshotIndex, 'machineById' | 'peersBySystem'>,
    nowMs: number,
    /** Null for the whole map. */
    systemId: string | null = null,
    isNarrow = false,
  ): Lens | null {
    const same =
      question !== null && this.last?.question === question && this.systemId === systemId;
    const second = question === 'attention' ? Math.floor(nowMs / 1000) : 0;
    const drawnSame = this.isNarrow === isNarrow && this.second === second;
    if (same && drawnSame && this.snapshot === snapshot) return this.last;
    const before = same ? this.last : null;
    const next =
      question === null
        ? null
        : askLens(
            question,
            systemId === null ? snapshot.bodies : (index.peersBySystem.get(systemId) ?? []),
            index,
            nowMs,
            before?.answers,
            isNarrow,
          );
    this.snapshot = snapshot;
    this.second = second;
    this.systemId = systemId;
    this.isNarrow = isNarrow;
    if (!(before && next && isEqual(before, next))) this.last = next;
    return this.last;
  }
}

function isEqual(a: Lens, b: Lens): boolean {
  if (a.unit !== b.unit || a.unknown !== b.unknown || a.answers.size !== b.answers.size)
    return false;
  for (const [id, text] of a.answers) if (b.answers.get(id) !== text) return false;
  return true;
}
