/**
 * The recorded past of one agent, as read from its software's own session file: numbers and
 * times only, never text. The only names are of repositories the mod knew before. Pure types, no
 * I/O and no clock.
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

/** A pull request the session is linked to, in a repository of one of the factories. */
export interface TrailPullRequest {
  /** As the factory names it. */
  readonly repository: string;
  readonly number: number;
  /** When the record first names it, which is not when it was opened or merged. */
  readonly firstMs: number;
}

/**
 * The pull requests a record names, each once, oldest first. Empty with `elsewhere` 0 means that
 * this record names none: an older Claude Code that never noted them looks the same, so a view
 * says "No pull request in this record" and not that the agent made none.
 */
export interface TrailPullRequests {
  readonly links: readonly TrailPullRequest[];
  /** How many more there are in repositories of no factory; nothing else is known of them. */
  readonly elsewhere: number;
  /**
   * True when older ones may be missing from both: the record names more than are kept, was not
   * read back to its start, or began before the time a trail reaches back to.
   */
  readonly atLeast: boolean;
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
  /** Null when the software writes no pull requests into its record (Codex), whatever it did. */
  readonly pullRequests: TrailPullRequests | null;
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
