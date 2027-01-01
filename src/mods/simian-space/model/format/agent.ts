/**
 * Pure agent (planet/moon) wording helpers for Simian Space: labels, role headings,
 * model/software lines, planet card presentation and task preview, status badge text,
 * Agents Now cell, resource measurements, and body location rows.
 *
 * Imports ONLY canonical types from `../types.ts`, `./fleet.ts`, and `./request.ts`.
 */

import type { Body, BodyRole, ScanMode, System } from '../types.ts';
import { formatNeedsYouCount } from './fleet.ts';
import { formatCountNoun, formatUnavailableLine } from './grammar.ts';
import {
  cleanPreviewBold,
  formatReportedRequest,
  isWaitingOnPerson,
  NO_TASK_REPORTED,
} from './request.ts';

export const TERMINAL_AGE_TOOLTIP = 'Age of the terminal, not of the conversation';

export function hasTokenRate({ rates }: Pick<Body, 'rates'>): boolean {
  return (
    !!rates &&
    (rates.readPerMin !== null || rates.writtenPerMin !== null) &&
    !!(rates.rateCovered || rates.readPerMin || rates.writtenPerMin)
  );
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

/** The name in text that cannot hold an icon: a tooltip, a screen reader's label, or a log. */
export function bodyWords(body: Pick<Body, 'label' | 'role'>): string {
  return body.role === 'moon' ? `Moon ${body.label}` : body.label;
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

/** Returns the glossary selection heading for a planet, moon, or missing (`null`) role. */
export function formatRoleHeading(role: BodyRole | null): string {
  switch (role) {
    case 'planet':
      return 'Selected planet';
    case 'moon':
      return 'Selected moon';
    case null:
      return 'Selection';
  }
}

/**
 * Formats a reported or launch-inferred model string, returning `'Unknown'`
 * when no model name is known.
 */
export function formatModel(
  body: Pick<Body, 'modelName' | 'modelSource' | 'modelSizeLabel'>,
): string {
  const modelName = body.modelName?.trim() ?? '';
  if (modelName.length === 0) return 'Unknown';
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
  if (software.length === 0 && !hasModel) return 'Unknown';
  if (software.length === 0) return `Unknown · ${formatModel(body)}`;
  if (!hasModel) return `${software} · Unknown model`;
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
 * so sibling cards in a row stay aligned:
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

/**
 * Formats the planet/moon helper pill tooltip from total descendants, direct children,
 * and blocked descendants (e.g. `'2 moons total · 1 direct · 1 needs you'`, with
 * `' · Last known'` when every blocked descendant is hosted on an unavailable machine).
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
 * Formats a body's status badge text, adding `'Last known'` when its host machine is unavailable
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

/** Returns true if at least one body reports context usage; false hides the CONTEXT table column. */
export function hasReportedContext(
  bodies: readonly Pick<Body, 'contextUsed' | 'contextCapacity'>[],
): boolean {
  return bodies.some((body) => isReportedContext(body.contextUsed, body.contextCapacity));
}

/** Separates reported body resource/account fields from wholly absent measurements. */
export function summarizeBodyMeasurements(
  body: Pick<Body, 'account' | 'contextUsed' | 'contextCapacity' | 'rates' | 'modelSizeLabel'>,
  usage: 'off' | 'on' = 'on',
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
  const hasRate = hasTokenRate(body);
  const hasModelSize = body.modelSizeLabel !== null && body.modelSizeLabel.trim().length > 0;
  const absent: string[] = [];
  if (!hasAccount) absent.push('account');
  if (!hasContext && usage !== 'off') absent.push('context');
  if (!hasRate && usage !== 'off') absent.push('token rate');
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

/** Formats a single-line body location using the placed system's owning machine and separating any differing host. */
export function formatLocation(
  body: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'>,
  placedSystem?: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): string {
  return describeBodyLocation(body, placedSystem ?? null).inline;
}

interface PlanetCardTaskPreview {
  readonly text: string;
  readonly quiet: boolean;
}

/**
 * Formats the compact task preview on a planet card:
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

/** Formats the descendant-waiting count phrase for a moon whose helpers need input, or null when zero. */
export function formatMoonWaitingDescendants(waitingDescendants: number): string | null {
  if (waitingDescendants <= 0) return null;
  return waitingDescendants === 1 ? '1 helper needs you' : `${waitingDescendants} helpers need you`;
}

/** Formats an orbiting moon satellite's hover tooltip, naming both its own status and any waiting descendants. */
export function formatMoonSatelliteTooltip(
  label: string,
  statusLabel: string,
  waitingDescendants: number,
): string {
  const waiting = formatMoonWaitingDescendants(waitingDescendants);
  return waiting !== null ? `${label} · ${statusLabel} · ${waiting}` : `${label} · ${statusLabel}`;
}

function isReportedContext(used: number | null, capacity: number | null): boolean {
  if (used === null || !Number.isFinite(used) || used < 0) {
    return false;
  }
  if (capacity === null) {
    return true;
  }
  return Number.isFinite(capacity) && capacity > 0;
}
