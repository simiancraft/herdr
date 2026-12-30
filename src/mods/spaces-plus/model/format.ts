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
  ScanMode,
  Station,
  StationPresence,
  System,
  TimelineEvent,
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
  readonly modelLine: string | null;
}

/**
 * Formats the heading, software/address subtitle, and optional model line for a planet card:
 * - Shows the agent's title (or role/name) as heading when available, with software beneath it.
 * - Never repeats software in the subtitle or metrics plate.
 * - Shows a model label only when a model is known (`null` when unreported; the inspector states
 *   `Model: unknown`).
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
  const modelLine = hasModel ? formatModel(planet) : null;

  return { heading, subtitle, modelLine };
}

/**
 * True when planet cards drawn in the same system should reserve the model/ownership line height
 * so sibling cards in a row stay aligned (D2):
 * - Always true under `'ownership'` scan (every card renders its account line).
 * - Otherwise true iff at least one drawn peer in the system has a known model label.
 * - False when no drawn peer has a known model (keeps the compact all-unknown plate).
 */
export function shouldReservePlanetModelSlot(
  peers: readonly Pick<Body, 'modelName'>[],
  scan: ScanMode,
): boolean {
  if (scan === 'ownership') return true;
  return peers.some((p) => (p.modelName?.trim() ?? '').length > 0);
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

/**
 * Formats the hover tooltip for a Factory station-queue or card row: full reference and full
 * title (`'#42 · Decision: retention policy #1'`, or `'owner/repo#42 · ...'` when qualified).
 * Avoids repeating a draft/redacted prefix already present at the start of `card.title`.
 */
export function formatCardRowTooltip(
  card: Pick<Card, 'number' | 'itemType' | 'title'>,
  refLabel: string,
): string {
  const title = card.title.trim();
  const ref = refLabel.trim();
  if (title.length === 0) return ref;
  if (ref.length === 0 || shouldHideQueueCardPrefix(card)) {
    return title;
  }
  return `${ref} · ${title}`;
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
 * and blocked descendants (e.g. `'2 moons total · 1 direct · 1 needs you'`, with
 * `' · Last known'` when every blocked descendant is hosted on an offline machine).
 */
export function formatHelperSubtreeTooltip(
  total: number,
  direct: number,
  blocked: number,
  blockedLastKnown = false,
): string {
  const parts = [`${formatCountNoun(total, 'moon', 'moons')} total`, `${direct} direct`];
  if (blocked > 0) {
    parts.push(
      blockedLastKnown
        ? `${formatNeedsYouCount(blocked)} · Last known`
        : formatNeedsYouCount(blocked),
    );
  }
  return parts.join(' · ');
}

/**
 * Formats a machine/system attention badge (or compact miniature system row badge),
 * marking counts entirely from offline hosts as `'! N · Last known'`.
 */
export function formatAttentionBadge(
  count: number,
  offline = false,
  options?: { compact?: boolean },
): string | null {
  if (count <= 0) return null;
  if (offline) {
    return `! ${count} · Last known`;
  }
  return options?.compact === true ? `! ${count}` : `! ${formatNeedsYouCount(count)}`;
}

/**
 * Formats the machine inspector's `'Working agents'` value: always `'N · Last known'`
 * (including zero) on an offline machine since every body counted there is hosted on it.
 */
export function formatMachineWorkingValue(
  workingCount: number,
  connection: ConnectionState,
): string {
  return connection === 'offline' ? `${workingCount} · Last known` : String(workingCount);
}

interface SystemWorkingPillText {
  readonly value: string;
  readonly label: string;
  readonly secondary: string | null;
  readonly text: string;
}

/**
 * Formats a system's Working pill text from live (non-offline host) and last-known (offline host) counts:
 * - `live > 0` -> `'N working'` (live only, `secondary: null`)
 * - `live === 0 && lastKnown > 0` -> `'N working'` + `secondary: 'Last known'` (two lines on cards;
 *   one-line `text: 'N working · Last known'` for the machine inspector activity line)
 * - both 0 -> `'0 working'` (`secondary: null`)
 */
export function formatSystemWorkingPill(counts: {
  readonly live: number;
  readonly lastKnown: number;
}): SystemWorkingPillText {
  if (counts.live > 0) {
    const value = String(counts.live);
    return { value, label: 'working', secondary: null, text: `${value} working` };
  }
  if (counts.lastKnown > 0) {
    const value = String(counts.lastKnown);
    return {
      value,
      label: 'working',
      secondary: 'Last known',
      text: `${value} working · Last known`,
    };
  }
  return { value: '0', label: 'working', secondary: null, text: '0 working' };
}

/**
 * Formats a system's activity summary line using the same host-based rule as the system card:
 * 1. Requests first: `'N needing input'`, with `' · Last known'` when every counted request is offline-hosted.
 * 2. Otherwise working via `formatSystemWorkingPill`.
 * 3. Otherwise `'quiet'` when bodies exist, or `'no agents'`.
 */
export function formatSystemActivityLine(opts: {
  readonly attentionCount: number;
  readonly attentionLastKnown: boolean;
  readonly working: { readonly live: number; readonly lastKnown: number };
  readonly bodyCount: number;
}): string {
  if (opts.attentionCount > 0) {
    return opts.attentionLastKnown
      ? `${opts.attentionCount} needing input · Last known`
      : `${opts.attentionCount} needing input`;
  }
  if (opts.working.live > 0 || opts.working.lastKnown > 0) {
    return formatSystemWorkingPill(opts.working).text;
  }
  if (opts.bodyCount > 0) {
    return 'quiet';
  }
  return 'no agents';
}

/**
 * Formats the machine inspector's `'Needs you'` row to match the machine badge rule:
 * - Nonzero count entirely from offline hosts -> `'N · Last known'`.
 * - Mixed offline + live hosts -> plain `'N'` with tooltip `'K of N requests from offline hosts'`.
 * - Zero or all live -> plain `'N'`, no tooltip.
 */
export function formatMachineNeedsYouRow(
  attentionCount: number,
  summary: {
    readonly counted: number;
    readonly offlineHostCount: number;
    readonly allOffline: boolean;
    readonly mixed: boolean;
  },
): { value: string; tooltip: string | null } {
  if (summary.allOffline && attentionCount > 0) {
    return { value: `${attentionCount} · Last known`, tooltip: null };
  }
  if (summary.mixed) {
    return {
      value: String(attentionCount),
      tooltip: `${summary.offlineHostCount} of ${summary.counted} requests from offline hosts`,
    };
  }
  return { value: String(attentionCount), tooltip: null };
}

/**
 * Formats a body's status badge text, adding `'Last known'` when its host machine is offline
 * (on a second line in compact badges, always before any optional age suffix).
 */
export function formatBodyStatusBadgeText(
  statusLabel: string,
  options?: { compact?: boolean; lastKnown?: boolean; suffix?: string },
): { primary: string; secondary: string | null } {
  const lastKnown = options?.lastKnown === true;
  const suffix = options?.suffix;
  if (!lastKnown) {
    return {
      primary: suffix ? `${statusLabel} · ${suffix}` : statusLabel,
      secondary: null,
    };
  }
  if (options?.compact === true) {
    return {
      primary: statusLabel,
      secondary: suffix ? `Last known · ${suffix}` : 'Last known',
    };
  }
  const parts = [statusLabel, 'Last known'];
  if (suffix) parts.push(suffix);
  return {
    primary: parts.join(' · '),
    secondary: null,
  };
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

interface StationMetricCell {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/**
 * Formats reported station metrics as compact side-by-side cells (P6 / P8):
 * `'Arrivals / exits'`, `'Retries'`, and `'Wait share'`. Unreported metrics are omitted
 * and reported via `summarizeStationMetrics().unavailableLine`.
 */
export function formatStationMetricCells(
  metrics: Station['metrics'],
): readonly StationMetricCell[] {
  const summary = summarizeStationMetrics(metrics);
  const cells: StationMetricCell[] = [];
  if (summary.hasFlow) {
    cells.push({
      id: 'flow',
      label: 'Arrivals / exits',
      value: `${metrics.arrivals} / ${metrics.departures}`,
    });
  }
  if (summary.hasRetries) {
    cells.push({
      id: 'retries',
      label: 'Retries',
      value: String(metrics.retries),
    });
  }
  if (summary.hasWaitShare) {
    cells.push({
      id: 'wait-share',
      label: 'Wait share',
      value: metrics.waitingShare ?? '',
    });
  }
  return cells;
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

const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
const BOLD_CLOSE_AFTER = new Set(['.', ',', ';', ':', '!', '?', ')', ']']);

function isWhitespaceChar(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function isLetterOrDigitAt(text: string, idx: number): boolean {
  const cp = text.codePointAt(idx);
  return cp !== undefined && LETTER_OR_DIGIT.test(String.fromCodePoint(cp));
}

function isValidBoldCloserFollow(ch: string | undefined): boolean {
  return ch === undefined || isWhitespaceChar(ch) || BOLD_CLOSE_AFTER.has(ch);
}

/**
 * Removes paired `**bold**` markers at word boundaries for compact non-request previews only.
 * Strictly O(n) linear time and idempotent:
 * - Opener `**` must be at the start or after whitespace, and followed by a letter or digit.
 * - Inner text may contain no `*`; its last character may not be whitespace, `/` or `\`.
 * - Closer `**` must be followed by the end, whitespace, or one of `. , ; : ! ? ) ]`.
 * - Never strips backticks, headings, globs, quoted strings, or unpaired markers.
 */
export function cleanPreviewBold(text: string): string {
  if (text.length < 5) return text;
  const parts: string[] = [];
  let plainStart = 0;
  let i = 0;

  while (i < text.length - 1) {
    if (text[i] === '*' && text[i + 1] === '*') {
      if (text[i + 2] === '*') {
        while (i < text.length && text[i] === '*') {
          i += 1;
        }
        continue;
      }
      const beforeOpen = i > 0 ? text[i - 1] : undefined;
      if (
        (beforeOpen === undefined || isWhitespaceChar(beforeOpen)) &&
        isLetterOrDigitAt(text, i + 2)
      ) {
        const k = text.indexOf('*', i + 2);
        if (k === -1) break;
        if (text[k + 1] === '*' && text[k + 2] !== '*') {
          const lastInner = text[k - 1];
          const afterClose = text[k + 2];
          if (
            lastInner !== undefined &&
            !isWhitespaceChar(lastInner) &&
            lastInner !== '/' &&
            lastInner !== '\\' &&
            isValidBoldCloserFollow(afterClose)
          ) {
            if (i > plainStart) parts.push(text.slice(plainStart, i));
            parts.push(text.slice(i + 2, k));
            i = k + 2;
            plainStart = i;
            continue;
          }
          i = k;
          continue;
        }
        let runEnd = k;
        while (runEnd < text.length && text[runEnd] === '*') {
          runEnd += 1;
        }
        i = runEnd;
        continue;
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
 * Unknown-as-value helper for nullable inspector messages: returns the trimmed
 * reported text verbatim (never cleaned) when non-empty, otherwise `fallback`.
 */
export function messageLine(message: string | null, fallback: string): string {
  if (message === null) return fallback;
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Returns the final directory component of a reported filesystem path (e.g. `'/work/alpha/'` -> `'alpha'`),
 * or `null` when no path is reported so callers omit the line instead of inventing a placeholder.
 */
export function formatPathBasename(path: string | null | undefined): string | null {
  if (path === null || path === undefined) return null;
  const trimmed = path.trim();
  if (trimmed.length === 0) return null;
  const segments = trimmed.split(/[\\/]+/).filter((part) => part.length > 0);
  if (segments.length === 0) {
    return trimmed[0] === '\\' ? '\\' : '/';
  }
  return segments[segments.length - 1] ?? null;
}

/**
 * Conservative character budget for `formatPathEnd` given an available horizontal text width
 * in pixels and font size, sized for proportional wide glyphs so GPUI's `.truncate()` does
 * not clip the preserved trailing end of a shortened path.
 */
export function pathCharBudget(availablePx: number, fontSizePx = 12): number {
  if (!(Number.isFinite(availablePx) && Number.isFinite(fontSizePx)) || fontSizePx <= 0) {
    return 12;
  }
  const safeCharPx = fontSizePx * 0.7;
  return Math.max(8, Math.floor(Math.max(0, availablePx) / safeCharPx));
}

/**
 * Shortens a reported path while keeping its END (the distinguishing trailing directory components),
 * prefixed with `'…/'` (or `'…\\'` for backslash-only paths). Short paths are returned unchanged;
 * missing or blank paths return `null`.
 */
export function formatPathEnd(path: string | null | undefined, maxChars = 32): string | null {
  if (path === null || path === undefined) return null;
  const trimmed = path.trim();
  if (trimmed.length === 0) return null;
  const limit = Math.max(4, Math.floor(maxChars));
  if (trimmed.length <= limit) return trimmed;

  const sep = trimmed.includes('\\') && !trimmed.includes('/') ? '\\' : '/';
  const segments = trimmed.split(/[\\/]+/).filter((part) => part.length > 0);
  if (segments.length === 0) {
    return trimmed.slice(-limit);
  }

  const last = segments[segments.length - 1] ?? '';
  const prefix = `…${sep}`;
  if (prefix.length + last.length > limit) {
    return `…${last.slice(-(limit - 1))}`;
  }

  const kept: string[] = [last];
  let currentLen = prefix.length + last.length;
  for (let i = segments.length - 2; i >= 0; i -= 1) {
    const seg = segments[i];
    if (seg === undefined) continue;
    const nextLen = currentLen + 1 + seg.length;
    if (nextLen > limit) break;
    kept.unshift(seg);
    currentLen = nextLen;
  }
  return `${prefix}${kept.join(sep)}`;
}

/**
 * Formats the directory line shown under an agent's blocked request: takes the final directory
 * component and keeps its distinguishing end within the narrowest request-card budget so
 * unusually long single folder names are never right-truncated. Returns `null` when absent.
 */
export function formatRequestDirectory(
  path: string | null | undefined,
  maxChars = pathCharBudget(296, 11.5),
): string | null {
  const base = formatPathBasename(path);
  if (base === null) return null;
  return formatPathEnd(base, maxChars);
}

export const NO_MESSAGE_REPORTED = 'No message reported';
export const NO_TASK_REPORTED = 'No task reported';

/** True when a body is explicitly waiting on a person (shared by Agents row and planet card). */
export function isWaitingOnPerson(body: Pick<Body, 'status'>): boolean {
  return body.status === 'blocked';
}

/**
 * Formats an agent's blocked request verbatim for every view (Needs you list,
 * body inspector). Requests are what a person approves and are never cleaned.
 */
export function formatReportedRequest(
  request: string | null,
  fallback = NO_MESSAGE_REPORTED,
): { text: string; known: boolean } {
  if (request !== null) {
    const trimmed = request.trim();
    if (trimmed.length > 0) {
      return { text: trimmed, known: true };
    }
  }
  return { text: fallback, known: false };
}

interface PlanetCardTaskPreview {
  readonly text: string;
  readonly quiet: boolean;
}

/**
 * Formats the compact task preview on a planet card (P7 / D2):
 * - Blocked requests are shown verbatim (never cleaned, `quiet: false`).
 * - Non-request task/action previews clean word-boundary bold markers only (`quiet: false`).
 * - When request, task, and last action are all null or blank:
 *   - Waiting on a person (`isWaitingOnPerson`): `{ text: 'No message reported', quiet: true }`
 *     (shared with Agents row via `formatReportedRequest`).
 *   - Otherwise: `{ text: 'No task reported', quiet: true }`.
 */
export function formatPlanetCardTask(
  body: Pick<Body, 'status' | 'blockedRequest' | 'currentTask' | 'lastAction'>,
): PlanetCardTaskPreview {
  const req = formatReportedRequest(body.blockedRequest);
  if (req.known && body.blockedRequest !== null) {
    return { text: body.blockedRequest, quiet: false };
  }
  if (body.currentTask !== null && body.currentTask.trim().length > 0) {
    return { text: cleanPreviewBold(body.currentTask), quiet: false };
  }
  if (body.lastAction !== null && body.lastAction.trim().length > 0) {
    return { text: cleanPreviewBold(body.lastAction), quiet: false };
  }
  if (isWaitingOnPerson(body)) {
    return { text: req.text, quiet: true };
  }
  return { text: NO_TASK_REPORTED, quiet: true };
}

/**
 * Formats the Agents tab "now" cell:
 * - Blocked requests and terminal titles are shown verbatim (never cleaned).
 * - Non-request `currentTask` previews clean word-boundary bold markers only.
 */
export function formatAgentNowCell(
  body: Pick<Body, 'status' | 'blockedKind' | 'blockedRequest' | 'currentTask' | 'title'>,
): { text: string; muted: boolean } {
  if (isWaitingOnPerson(body)) {
    const kindPrefix = body.blockedKind !== null ? `[${body.blockedKind}] ` : '';
    const req = formatReportedRequest(body.blockedRequest);
    return { text: `${kindPrefix}${req.text}`, muted: !req.known };
  }
  if (body.currentTask !== null) {
    const trimmed = body.currentTask.trim();
    if (trimmed.length > 0) {
      return { text: cleanPreviewBold(trimmed), muted: false };
    }
  }
  if (body.title !== null) {
    return { text: `Title: ${body.title}`, muted: true };
  }
  return { text: 'No status reported', muted: true };
}

/**
 * Returns an event's title and detail verbatim for Events rows, the Event inspector,
 * and footer pips. Agent names, titles, and location lines are never cleaned.
 */
export function formatEventDisplay(ev: Pick<TimelineEvent, 'title' | 'detail'>): {
  title: string;
  detail: string;
} {
  return { title: ev.title, detail: ev.detail };
}

export const EVENTS_COMPACT_BREAKPOINT_W = 900;

/**
 * Extracts the short terminal id from a Herdr address (`'t6qd'` -> `'t6qd'`, `'ash/t3'` -> `'t3'`,
 * `'long-workstation-07/t14'` -> `'t14'`). Returns `null` when address is absent or blank.
 */
export function formatShortTerminalId(address: string | null | undefined): string | null {
  if (address === null || address === undefined) return null;
  const trimmed = address.trim();
  if (trimmed.length === 0) return null;
  const slash = trimmed.lastIndexOf('/');
  const tail = slash >= 0 ? trimmed.slice(slash + 1).trim() : trimmed;
  return tail.length > 0 ? tail : trimmed;
}

interface EventRowHeader {
  readonly shortTerminalId: string | null;
  readonly title: string;
  readonly titleTooltip: string;
}

/**
 * Formats an Events row's header fields from a `TimelineEvent` and optional body address (P5):
 * - Keeps `title` and `titleTooltip` verbatim via `formatEventDisplay`.
 * - On compact rows (`canvasWidth < EVENTS_COMPACT_BREAKPOINT_W`), places the short terminal id
 *   beside the state badge unless it would duplicate an address-only title.
 * - On wide rows (`!compact`) or when no body address is attached, `shortTerminalId` is `null`.
 */
export function formatEventRowHeader(
  ev: Pick<TimelineEvent, 'title' | 'detail'>,
  bodyAddress: string | null | undefined,
  compact: boolean,
): EventRowHeader {
  const display = formatEventDisplay(ev);
  let shortTerminalId: string | null = null;
  if (compact) {
    const trimmedAddr = bodyAddress?.trim() ?? '';
    const shortId = formatShortTerminalId(trimmedAddr);
    const titleLower = display.title.trim().toLowerCase();
    if (
      shortId !== null &&
      shortId.toLowerCase() !== titleLower &&
      trimmedAddr.toLowerCase() !== titleLower
    ) {
      shortTerminalId = shortId;
    }
  }
  return {
    shortTerminalId,
    title: display.title,
    titleTooltip: display.title,
  };
}
