/**
 * Pure presentation formatters for Spaces Plus.
 *
 * Imports ONLY canonical types from `./types.ts` (zero `herdr` or `gpui-kit`
 * dependencies) so every helper is unit-tested directly under `bun test`.
 *
 * Follows the on-screen glossary: Machine, System, Planet, Moon, Agents,
 * Station, Card, Selected planet, Selected moon, Kind: unknown,
 * Station: Unclassified. Never emits internal terms (`body`, `peer`,
 * `session`, or `subagent`) in user-visible strings.
 */

import type {
  Body,
  Card,
  CardFlag,
  CardItemType,
  ConnectionState,
  Station,
  StationPresence,
  System,
} from './types.ts';

/**
 * Formats an elapsed duration from `sinceMs` to `nowMs`, or returns `null` when
 * `sinceMs` is unavailable so callers can never concatenate `"unknown ago"`.
 * Negative deltas (clock skew) are clamped to `'0s'`.
 */
export function formatAge(sinceMs: number | null, nowMs: number): string | null {
  if (sinceMs === null) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Formats a human-readable age label using unknown-as-value semantics:
 * returns `'unknown'` when `sinceMs === null`, `'~<age> (est.)'` when backed by
 * the terminal fallback (`source === 'terminal'`), and `<age>` otherwise.
 */
export function formatAgeLabel(
  sinceMs: number | null,
  nowMs: number,
  source?: 'agent' | 'terminal' | null,
): string {
  const age = formatAge(sinceMs, nowMs);
  if (age === null) return 'unknown';
  if (source === 'terminal') return `~${age} (est.)`;
  return age;
}

/**
 * Formats a compact single-unit age suitable for narrow badges (`42s`, `18m`,
 * `9h`, `2d`), prefixing `~` when backed by the terminal fallback (`source === 'terminal'`).
 * Pair with `formatAgeLabel` in a tooltip for the full estimate.
 */
export function formatShortAge(
  sinceMs: number | null,
  nowMs: number,
  source?: 'agent' | 'terminal' | null,
): string | null {
  if (sinceMs === null) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  let unit: string;
  if (diffSec < 60) {
    unit = `${diffSec}s`;
  } else {
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) {
      unit = `${mins}m`;
    } else {
      const hours = Math.floor(mins / 60);
      if (hours < 24) {
        unit = `${hours}h`;
      } else {
        unit = `${Math.floor(hours / 24)}d`;
      }
    }
  }
  return source === 'terminal' ? `~${unit}` : unit;
}

/**
 * Formats a relative past duration (`'<age> ago'`), or returns `null` when
 * `sinceMs === null` so callers never render `'unknown ago'`.
 */
export function formatAgeAgo(sinceMs: number | null, nowMs: number): string | null {
  const age = formatAge(sinceMs, nowMs);
  return age === null ? null : `${age} ago`;
}

/**
 * Formats a 24-hour local clock reading (`HH:MM`) without seconds so periodic
 * refreshes never show stale seconds.
 */
export function formatClock(atMs: number): string {
  const d = new Date(atMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Formats an Events row timestamp, showing "Time not reported" when `atMs` is absent. */
export function formatEventRowTime(atMs: number | null, nowMs: number, prefix: string): string {
  if (atMs === null) return `${prefix}: not reported`;
  const ago = formatAgeAgo(atMs, nowMs);
  return ago !== null
    ? `${prefix} ${formatClock(atMs)} · ${ago}`
    : `${prefix} ${formatClock(atMs)}`;
}

/** Formats the Event inspector time field and subtitle honestly when `atMs` is null. */
export function formatEventInspectorTime(
  atMs: number | null,
  nowMs: number,
  subtitleKind: string,
): { value: string; muted: boolean; subtitle: string } {
  if (atMs === null) {
    return {
      value: 'Not reported',
      muted: true,
      subtitle: `${subtitleKind} · Time not reported`,
    };
  }
  const evAgo = formatAgeAgo(atMs, nowMs);
  const clock = formatClock(atMs);
  return {
    value: evAgo !== null ? `${clock} (${evAgo})` : clock,
    muted: false,
    subtitle: `${subtitleKind} · ${clock}`,
  };
}

/**
 * Formats a token count compactly (`1.2M`, `168k`, `512`), clamping negatives
 * to `'0'`.
 */
export function formatTokens(count: number): string {
  const clamped = Math.max(0, count);
  if (clamped >= 1_000_000) return `${(clamped / 1_000_000).toFixed(1)}M`;
  if (clamped >= 1_000) return `${Math.round(clamped / 1_000)}k`;
  return String(clamped);
}

/** Prefixes moon labels with `☾ ` and leaves planet labels bare. */
export function bodyLabel(body: Pick<Body, 'label' | 'role'>): string {
  switch (body.role) {
    case 'moon':
      return `☾ ${body.label}`;
    case 'planet':
      return body.label;
  }
}

/** Returns the glossary selection heading for a planet or moon role. */
export function formatRoleHeading(role: Body['role']): string {
  switch (role) {
    case 'planet':
      return 'Selected planet';
    case 'moon':
      return 'Selected moon';
  }
}

/**
 * Formats a reported or launch-inferred model string, returning `'unknown'`
 * when no model name is known.
 */
export function formatModel(
  body: Pick<Body, 'modelName' | 'modelSource' | 'modelSizeLabel'>,
): string {
  const modelName = body.modelName?.trim() ?? '';
  if (modelName.length === 0) return 'unknown';
  const size = body.modelSizeLabel?.trim() ?? '';
  const sizePart = size.length > 0 ? ` · ${size}` : '';
  const sourcePart =
    body.modelSource === 'launch-command'
      ? ' (launch)'
      : body.modelSource === 'foreground-command'
        ? ' (process)'
        : '';
  return `${modelName}${sizePart}${sourcePart}`;
}

/**
 * Unified software and model subtitle shared across headers, rows, and cards.
 */
export function formatSoftwareLine(
  body: Pick<Body, 'software' | 'modelName' | 'modelSource' | 'modelSizeLabel'>,
): string {
  const software = body.software?.trim() ?? '';
  const hasModel = (body.modelName?.trim() ?? '').length > 0;
  if (software.length === 0 && !hasModel) return 'unknown';
  if (software.length === 0) return `unknown · ${formatModel(body)}`;
  if (!hasModel) return `${software} · model unknown`;
  return `${software} · ${formatModel(body)}`;
}

interface PlanetCardPresentation {
  readonly heading: string;
  readonly subtitle: string;
  readonly modelLine: string;
}

/**
 * Formats the heading, software/address subtitle, and model line for a planet card:
 * - Shows the agent's title (or role/name) as heading when available, with software beneath it.
 * - Never repeats software in the subtitle or metrics plate.
 * - Keeps the model row concise ('Model unknown' when unreported) so it never clips on narrow cards.
 */
export function planetCardPresentation(
  planet: Pick<
    Body,
    | 'label'
    | 'labelKind'
    | 'title'
    | 'software'
    | 'address'
    | 'modelName'
    | 'modelSource'
    | 'modelSizeLabel'
  >,
): PlanetCardPresentation {
  const software = planet.software?.trim() ?? '';
  const title = planet.title?.trim() ?? '';
  const label = planet.label.trim();

  let heading: string;
  if (planet.labelKind === 'address') {
    heading = title.length > 0 ? title : software.length > 0 ? software : label;
  } else {
    heading = label.length > 0 ? label : title.length > 0 ? title : software || planet.address;
  }

  const softwareMatchesHeading =
    software.length > 0 && software.toLowerCase() === heading.toLowerCase();
  const addressMatchesHeading = planet.address.toLowerCase() === heading.toLowerCase();

  const subtitleParts: string[] = [];
  if (software.length > 0 && !softwareMatchesHeading) {
    subtitleParts.push(software);
  }
  if (planet.address.length > 0 && !addressMatchesHeading) {
    subtitleParts.push(planet.address);
  }
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'planet';

  const hasModel = (planet.modelName?.trim() ?? '').length > 0;
  const modelLine = hasModel ? formatModel(planet) : 'Model unknown';

  return { heading, subtitle, modelLine };
}

/** Formats a board card number (`'#101'`), `'Not visible'` for redacted items, `'Draft'` for drafts, or `'Unnumbered'` otherwise. */
export function formatCardNumber(num: number | null, itemType?: CardItemType): string {
  if (num !== null) return `#${num}`;
  if (itemType === 'redacted') return 'Not visible';
  if (itemType === 'draft') return 'Draft';
  return 'Unnumbered';
}

/** Formats the card inspector header title, distinguishing pull requests (`'PR #42'`) and never mislabelling non-drafts as Draft. */
export function formatCardHeaderTitle(num: number | null, itemType?: CardItemType): string {
  if (num !== null) {
    return itemType === 'pull-request' ? `PR #${num}` : `#${num}`;
  }
  if (itemType === 'redacted') return 'Not visible';
  if (itemType === 'draft') return 'Draft';
  return itemType === 'pull-request' ? 'PR' : 'Unnumbered';
}

/**
 * Returns true when a numberless card's title already begins with its fallback prefix
 * (for example `'Not visible to this account'` or `'Draft item'`), avoiding duplicated
 * queue rows like `'Not visible Not visible to this account'` or `'Draft Draft item'`.
 */
export function shouldHideQueueCardPrefix(
  card: Pick<Card, 'number' | 'itemType' | 'title'>,
): boolean {
  if (card.number !== null) return false;
  const lower = card.title.trim().toLowerCase();
  if (card.itemType === 'redacted') {
    return lower.startsWith('not visible');
  }
  if (card.itemType === 'draft') {
    return lower.startsWith('draft');
  }
  return false;
}

/** Honest label for a derived board-lane mark (never invents a tracker priority like "urgent"). */
export function formatCardFlagTag(flag: CardFlag | null): string | null {
  switch (flag) {
    case 'discrepancy':
      return 'discrepancy';
    case 'decision':
      return 'needs a decision';
    case 'dead-letter':
      return 'dead letter';
    case null:
      return null;
  }
}

export const CARD_AGENT_UNAVAILABLE_TOOLTIP = 'Agent link unavailable in this version';

export const WORKING_TOTAL_TOOLTIP = 'Agents reporting Working, excluding offline machines';

export const OFFLINE_LAST_KNOWN_LABEL = 'Offline · Last known';

/** Formats an attention count with agreeing verb (`'1 needs you'`, `'0 need you'`, `'3 need you'`). */
export function formatNeedsYouCount(count: number): string {
  return `${count} ${count === 1 ? 'needs' : 'need'} you`;
}

/** Formats the Factory unclassified tray heading honestly (`'Unclassified · 1 card with no matching station'`). */
export function formatUnclassifiedTrayHeading(count: number): string {
  return `Unclassified · ${formatCountNoun(count, 'card', 'cards')} with no matching station`;
}

/** Formats a card's repository: drafts have no repository, missing non-drafts are not reported. */
export function formatCardRepository(card: Pick<Card, 'itemType' | 'repository'>): string {
  if (card.repository !== null && card.repository.trim().length > 0) {
    return card.repository;
  }
  if (card.itemType === 'draft') {
    return 'No repository';
  }
  return 'Not reported';
}

/**
 * Formats the planet/moon helper pill tooltip from total descendants, direct children,
 * and blocked descendants (e.g. `'2 moons total · 1 direct · 1 needs you'`).
 */
export function formatHelperSubtreeTooltip(total: number, direct: number, blocked: number): string {
  const parts = [`${formatCountNoun(total, 'moon', 'moons')} total`, `${direct} direct`];
  if (blocked > 0) {
    parts.push(formatNeedsYouCount(blocked));
  }
  return parts.join(' · ');
}

/**
 * Formats the machine/system attention badge text, marking offline counts as `'Last known'`.
 */
export function formatAttentionBadge(count: number, offline = false): string | null {
  if (count <= 0) return null;
  if (offline) {
    return `! ${count} · Last known`;
  }
  return `! ${formatNeedsYouCount(count)}`;
}

/** Formats a count with the exact singular or plural noun (for example "1 system", "2 systems"). */
export function formatCountNoun(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Formats a machine's system count and any agents mapped into other machines' systems. */
export function formatMachineSummary(systemCount: number, mappedElsewhereCount: number): string {
  const systemsText = formatCountNoun(systemCount, 'system', 'systems');
  if (mappedElsewhereCount <= 0) return systemsText;
  return `${systemsText} · ${mappedElsewhereCount} mapped elsewhere`;
}

/** Formats the narrow-window Universe breadcrumb label for a zoomed planet or moon. */
export function formatNarrowPlanetContext(
  body: Pick<Body, 'systemName' | 'label' | 'role'>,
  placedSystem: Pick<System, 'name'> | null,
): string {
  return `${placedSystem?.name ?? body.systemName} / ${bodyLabel(body)}`;
}

interface BodyLocationSummary {
  /** Owning machine name of the system the body is placed in. */
  readonly placedMachineName: string;
  /** Name of the system the body is placed in. */
  readonly placedSystemName: string;
  /** Placed system paired with its owning machine (`<placedMachine> / <system>`). */
  readonly placedSystemLabel: string;
  /** Host machine name ONLY when it differs from the placed system's machine, else null. */
  readonly separateHostMachine: string | null;
  /** Single-line location pairing placed system with its machine, listing host separately only when different. */
  readonly inline: string;
}

/**
 * Single source of truth for a body's location across every view (Events, zoomed planet header,
 * Needs you list, Agents tab, and Body inspector):
 * - Always pairs the placed system with THAT system's owning machine.
 * - Surfaces the host machine separately ONLY when it differs from the placed system's machine.
 */
export function describeBodyLocation(
  body: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'>,
  placedSystem: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): BodyLocationSummary {
  const placedMachineName = placedSystem?.machineName ?? body.machineName;
  const placedSystemName = placedSystem?.name ?? body.systemName;
  const differs = placedSystem !== null && placedSystem.machineId !== body.machineId;
  const placedSystemLabel = `${placedMachineName} / ${placedSystemName}`;
  const separateHostMachine = differs ? body.machineName : null;
  const inline =
    separateHostMachine !== null
      ? `${placedSystemLabel} · host: ${separateHostMachine} · ${body.address}`
      : `${placedSystemLabel} / ${body.address}`;
  return {
    placedMachineName,
    placedSystemName,
    placedSystemLabel,
    separateHostMachine,
    inline,
  };
}

/**
 * Formats the compact Agents tab subtitle:
 * - Cross-host bodies lead with `Host <host> · <placedSystemLabel>` so narrow widths never clip the host
 *   (the full address remains in the row's `loc.inline` tooltip).
 * - Local/same-machine bodies keep `<address> · <placedSystemLabel>`.
 */
export function formatAgentCompactLocation(
  address: string,
  loc: Pick<BodyLocationSummary, 'placedSystemLabel' | 'separateHostMachine'>,
): string {
  if (loc.separateHostMachine !== null) {
    return `Host ${loc.separateHostMachine} · ${loc.placedSystemLabel}`;
  }
  return `${address} · ${loc.placedSystemLabel}`;
}

/**
 * Formats body location rows for the inspector, separating Host machine and Placed system
 * whenever the body runs on a different machine than the system it is placed in.
 */
export function formatBodyLocationRows(
  body: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'>,
  placedSystem: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): readonly { readonly label: string; readonly value: string }[] {
  const loc = describeBodyLocation(body, placedSystem);
  if (loc.separateHostMachine !== null) {
    return [
      { label: 'Host machine', value: `${loc.separateHostMachine} · ${body.address}` },
      { label: 'Placed system', value: loc.placedSystemLabel },
    ];
  }
  return [{ label: 'Location', value: loc.inline }];
}

/** Collapses one or more wholly absent measurement names into one availability line. */
export function formatUnavailableLine(labels: readonly string[]): string | null {
  return labels.length > 0 ? `Not reported: ${labels.join(', ')}` : null;
}

function isReportedContext(used: number | null, capacity: number | null): boolean {
  return (
    used !== null &&
    capacity !== null &&
    Number.isFinite(used) &&
    Number.isFinite(capacity) &&
    capacity > 0 &&
    used >= 0
  );
}

/** Returns true if at least one body reports context usage; false hides the CONTEXT table column. */
export function hasReportedContext(
  bodies: readonly Pick<Body, 'contextUsed' | 'contextCapacity'>[],
): boolean {
  return bodies.some((body) => isReportedContext(body.contextUsed, body.contextCapacity));
}

/** Separates reported body resource/account fields from wholly absent measurements. */
export function summarizeBodyMeasurements(
  body: Pick<Body, 'account' | 'contextUsed' | 'contextCapacity' | 'rateLabel' | 'modelSizeLabel'>,
): {
  hasAccount: boolean;
  hasContext: boolean;
  hasRate: boolean;
  hasModelSize: boolean;
  hasAnyResource: boolean;
  unavailableLine: string | null;
} {
  const hasAccount = body.account !== null && body.account.trim().length > 0;
  const hasContext = isReportedContext(body.contextUsed, body.contextCapacity);
  const hasRate = body.rateLabel !== null && body.rateLabel.trim().length > 0;
  const hasModelSize = body.modelSizeLabel !== null && body.modelSizeLabel.trim().length > 0;
  const absent: string[] = [];
  if (!hasAccount) absent.push('account');
  if (!hasContext) absent.push('context');
  if (!hasRate) absent.push('token rate');
  if (!hasModelSize) absent.push('model size');
  return {
    hasAccount,
    hasContext,
    hasRate,
    hasModelSize,
    hasAnyResource: hasContext || hasRate || hasModelSize,
    unavailableLine: formatUnavailableLine(absent),
  };
}

/** Separates reported station metrics from wholly absent measurements. */
export function summarizeStationMetrics(metrics: Station['metrics']): {
  hasFlow: boolean;
  hasRetries: boolean;
  hasWaitShare: boolean;
  hasAny: boolean;
  unavailableLine: string | null;
} {
  const hasFlow = metrics.arrivals !== null && metrics.departures !== null;
  const hasRetries = metrics.retries !== null;
  const hasWaitShare = metrics.waitingShare !== null && metrics.waitingShare.trim().length > 0;
  const absent: string[] = [];
  if (!hasFlow) absent.push('flow');
  if (!hasRetries) absent.push('retries');
  if (!hasWaitShare) absent.push('wait share');
  return {
    hasFlow,
    hasRetries,
    hasWaitShare,
    hasAny: hasFlow || hasRetries || hasWaitShare,
    unavailableLine: formatUnavailableLine(absent),
  };
}

/** Separates reported card seat/worktree fields from absent ones without inventing "unassigned" or "none". */
export function summarizeCardExecutionFields(card: Pick<Card, 'seatLabel' | 'worktreePath'>): {
  seat: string | null;
  worktree: string | null;
  unavailableLine: string | null;
} {
  const seat = card.seatLabel !== null && card.seatLabel.trim().length > 0 ? card.seatLabel : null;
  const worktree =
    card.worktreePath !== null && card.worktreePath.trim().length > 0 ? card.worktreePath : null;
  const absent: string[] = [];
  if (seat === null) absent.push('seat');
  if (worktree === null) absent.push('worktree');
  return {
    seat,
    worktree,
    unavailableLine: formatUnavailableLine(absent),
  };
}

/**
 * Formats a card's linked pull request honestly:
 * - Linked PR present -> `#N`
 * - Issue with no linked PR returned -> `None linked`
 * - Redacted item (not readable) -> `Unknown`
 * - Pull request card or draft (not an issue) -> `Not applicable`
 */
export function formatCardPullRequest(card: Pick<Card, 'itemType' | 'prNumber'>): {
  text: string;
  muted: boolean;
} {
  if (card.prNumber !== null) {
    return { text: `#${card.prNumber}`, muted: false };
  }
  if (card.itemType === 'issue') {
    return { text: 'None linked', muted: true };
  }
  if (card.itemType === 'redacted') {
    return { text: 'Unknown', muted: true };
  }
  return { text: 'Not applicable', muted: true };
}

/** Formats a single-line body location using the placed system's owning machine and separating any differing host. */
export function formatLocation(
  body: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'>,
  placedSystem?: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): string {
  return describeBodyLocation(body, placedSystem ?? null).inline;
}

/**
 * Formats machine connection status. Offline machines omit any timestamp suffix
 * when `lastSeenMs` is unavailable instead of rendering `'unknown ago'`.
 */
export function formatConnection(
  connection: ConnectionState,
  lastSeenMs: number | null,
  nowMs: number,
): string {
  switch (connection) {
    case 'connected':
      return 'Connected';
    case 'offline': {
      const ago = formatAgeAgo(lastSeenMs, nowMs);
      return ago === null ? 'Offline' : `Offline · ${ago}`;
    }
    case 'loading':
      return 'Loading layout…';
    case 'unknown':
      return 'Unknown';
  }
}

/** Formats a factory pause banner without inventing a reason when none is reported. */
export function formatPauseBanner(reason: string | null): string {
  if (reason === null) return '⏸ LINE PAUSED';
  const trimmed = reason.trim();
  return trimmed.length > 0 ? `⏸ LINE PAUSED · ${trimmed}` : '⏸ LINE PAUSED';
}

/**
 * Returns an explanatory banner when a factory station exists only on the board
 * or only in the blueprint, or `null` when both agree.
 */
export function formatPresenceNote(
  presence: StationPresence,
): { title: string; detail: string } | null {
  switch (presence) {
    case 'board-and-blueprint':
      return null;
    case 'board-only':
      return {
        title: 'UNMATCHED BY BLUEPRINT',
        detail:
          'This station exists on the board but is not defined in the current blueprint. Its role is unknown, so no discrepancy checks are applied.',
      };
    case 'blueprint-only':
      return {
        title: 'UNAVAILABLE ON BOARD',
        detail: 'This station is defined in the blueprint but has no matching column on the board.',
      };
  }
}

function isAsciiAlphaNum(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) // a-z
  );
}

function isInlineSpace(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function stripPairedCodeSpans(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '`') {
      if (text[i + 1] === '`') {
        while (i < text.length && text[i] === '`') {
          out += '`';
          i += 1;
        }
        continue;
      }
      const close = text.indexOf('`', i + 1);
      if (close > i + 1 && text[close + 1] !== '`') {
        out += text.slice(i + 1, close);
        i = close + 1;
        continue;
      }
      out += '`';
      i += 1;
      continue;
    }
    out += text[i] ?? '';
    i += 1;
  }
  return out;
}

function findClosingBold(text: string, openIdx: number): number {
  let j = openIdx + 2;
  while (j < text.length - 1) {
    if (text[j] === '`' && text[j + 1] !== '`') {
      const codeClose = text.indexOf('`', j + 1);
      if (codeClose > j + 1 && text[codeClose + 1] !== '`') {
        j = codeClose + 1;
        continue;
      }
    }
    if (text[j] === '*' && text[j + 1] === '*') {
      if (text[j + 2] === '*') {
        while (j < text.length && text[j] === '*') {
          j += 1;
        }
        continue;
      }
      const prev = text[j - 1];
      const next = text[j + 2];
      if (j > openIdx + 2 && !isInlineSpace(prev) && prev !== '*' && !isAsciiAlphaNum(next)) {
        return j;
      }
    }
    j += 1;
  }
  return -1;
}

/**
 * Cleans lightweight inline markdown from an agent's reported message for plain-text display:
 * - Drops a leading heading marker (`# ` through `###### `) at the start; list markers are kept as plain text.
 * - Removes markers of paired `**bold**` (leaving intraword bold and math like `x**y** z`, `x **y**z`, and
 *   `2**3**4` alone on purpose) and paired `` `code` `` spans.
 * - Preserves everything else verbatim: unpaired `*` or `` ` ``, single `*x*` / `_x_`, `snake_case`, and links.
 * - Runs in O(n) linear time even on repeated unclosed openers.
 * - Leaves `null` and `''` unchanged. The model always retains the raw reported text.
 */
export function cleanDisplayMessage(message: string): string;
export function cleanDisplayMessage(message: null): null;
export function cleanDisplayMessage(message: string | null): string | null;
export function cleanDisplayMessage(message: string | null): string | null {
  if (message === null || message.length === 0) return message;
  const text = message.replace(/^#{1,6}[ \t]+/, '');
  const parts: string[] = [];
  let plainStart = 0;
  let i = 0;
  let noMoreBoldClose = false;

  while (i < text.length) {
    const ch = text[i];
    if (ch === '`') {
      if (text[i + 1] === '`') {
        while (i < text.length && text[i] === '`') {
          i += 1;
        }
        continue;
      }
      const close = text.indexOf('`', i + 1);
      if (close > i + 1 && text[close + 1] !== '`') {
        if (i > plainStart) parts.push(text.slice(plainStart, i));
        parts.push(text.slice(i + 1, close));
        i = close + 1;
        plainStart = i;
        continue;
      }
      i += 1;
      continue;
    }
    if (ch === '*' && text[i + 1] === '*') {
      if (text[i + 2] === '*') {
        while (i < text.length && text[i] === '*') {
          i += 1;
        }
        continue;
      }
      if (!noMoreBoldClose) {
        const prev = i > 0 ? text[i - 1] : undefined;
        const afterOpen = text[i + 2];
        if (
          !isAsciiAlphaNum(prev) &&
          afterOpen !== undefined &&
          !isInlineSpace(afterOpen) &&
          afterOpen !== '*'
        ) {
          const close = findClosingBold(text, i);
          if (close !== -1) {
            if (i > plainStart) parts.push(text.slice(plainStart, i));
            parts.push(stripPairedCodeSpans(text.slice(i + 2, close)));
            i = close + 2;
            plainStart = i;
            continue;
          }
          noMoreBoldClose = true;
        }
      }
      i += 2;
      continue;
    }
    i += 1;
  }

  if (plainStart === 0) return text;
  if (plainStart < text.length) parts.push(text.slice(plainStart));
  return parts.join('');
}

/**
 * Unknown-as-value helper for nullable status or blocked messages: returns the
 * cleaned, trimmed message when non-empty, otherwise `fallback`.
 */
export function messageLine(message: string | null, fallback: string): string {
  if (message === null) return fallback;
  const trimmed = cleanDisplayMessage(message).trim();
  return trimmed.length > 0 ? trimmed : fallback;
}
