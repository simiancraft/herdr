/**
 * The recorded past of one agent, as read from its software's own session file: numbers and
 * times only, never text. Pure types, no I/O and no clock.
 */

/** How full the context was at one moment. */
export interface TrailContextPoint {
  readonly atMs: number;
  readonly used: number;
}

/** What happened in one stretch of time. A part the software does not report is null, never 0. */
export interface TrailBucket {
  readonly fromMs: number;
  readonly toMs: number;
  readonly written: number | null;
  readonly readNew: number | null;
  readonly readCached: number | null;
  readonly toolCalls: number | null;
  /** The part of the numbers above that its helpers account for; unset where they had none. */
  readonly helpers?: {
    readonly written: number;
    readonly readNew: number;
    readonly readCached: number;
    readonly toolCalls: number;
  };
}

/** One agent's past. Outside `knownFromMs` to `knownUntilMs` nothing is known. */
export interface AgentTrail {
  readonly knownFromMs: number;
  readonly knownUntilMs: number;
  /**
   * Set when some of its helpers' records were left out: before this time the tokens and tool
   * calls of the buckets are "at least", since then they are whole.
   */
  readonly helpersFromMs?: number;
  readonly sessionStartMs: number | null;
  readonly contextLimit: number | null;
  readonly context: readonly TrailContextPoint[];
  /** When the context was cleared or compacted. */
  readonly resets: readonly number[];
  readonly buckets: readonly TrailBucket[];
}

/** What a view may say about one agent's past now. */
export type AgentTrailState =
  /** "Read session records" is off. */
  | { readonly kind: 'off' }
  /** Its software writes no file this mod can read. */
  | { readonly kind: 'not-reported' }
  /** Not read yet, or being read for the first time. */
  | { readonly kind: 'waiting' }
  | { readonly kind: 'ready'; readonly trail: AgentTrail; readonly readAtMs: number }
  | { readonly kind: 'failed'; readonly last: AgentTrail | null };
