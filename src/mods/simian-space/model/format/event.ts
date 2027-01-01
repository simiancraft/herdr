/**
 * Pure Events timeline wording helpers for Simian Space.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type { AttentionItem, Body, System, TimelineEvent } from '../types.ts';
import { formatLocation } from './agent.ts';
import { formatBlockedKindLabel, formatReportedRequest, isWaitingOnPerson } from './request.ts';

/** Returns an event's display title verbatim (used where only the title is shown, e.g. footer pips and row headers). */
export function formatEventTitle(ev: Pick<TimelineEvent, 'title'>): string {
  return ev.title;
}

/**
 * Returns an event's title and detail for Events rows and the Event inspector.
 * Explicit `ev.detail` strings (demo/custom events) stay verbatim; when `ev.detail` is null
 * (live events), the detail line is formatted from the linked body's location where drawn.
 */
export function formatEventDisplay(
  ev: Pick<TimelineEvent, 'title' | 'detail'>,
  body: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'> | null,
  placedSystem?: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): {
  title: string;
  detail: string;
} {
  const detail =
    ev.detail !== null
      ? ev.detail
      : body !== null
        ? formatLocation(body, placedSystem ?? null)
        : '';
  return { title: formatEventTitle(ev), detail };
}

export interface EventRequestDisplay {
  /** Reported question verbatim (via `formatReportedRequest`), blocked-kind label, or null. */
  readonly text: string | null;
  /** True when `text` came from the agent's reported request text rather than a kind fallback. */
  readonly isReportedText: boolean;
}

const NO_EVENT_REQUEST: EventRequestDisplay = { text: null, isReportedText: false };

/**
 * Resolves the current blocked request for an Events entry using the same `requestSummary`
 * and `formatReportedRequest` source as "Needs you". Returns `{ text: null, isReportedText: false }`
 * for non-attention events, agents no longer waiting, older events whose timestamp does not match
 * the current request, or requests with neither text nor kind.
 */
export function formatEventRequest(
  ev: Pick<TimelineEvent, 'kind' | 'atMs' | 'bodyId'>,
  body: Pick<Body, 'status' | 'sinceMs' | 'blockedKind' | 'blockedRequest'> | null,
  attentionItem?: Pick<AttentionItem, 'waitingSinceMs' | 'blockedKind' | 'requestSummary'> | null,
): EventRequestDisplay {
  if (ev.kind !== 'attention' || ev.bodyId === null) {
    return NO_EVENT_REQUEST;
  }
  if (body !== null && !isWaitingOnPerson(body)) {
    return NO_EVENT_REQUEST;
  }
  const source =
    attentionItem ??
    (body !== null && isWaitingOnPerson(body)
      ? {
          waitingSinceMs: body.sinceMs,
          blockedKind: body.blockedKind,
          requestSummary: body.blockedRequest,
        }
      : null);
  if (source === null || ev.atMs !== source.waitingSinceMs) {
    return NO_EVENT_REQUEST;
  }
  const req = formatReportedRequest(source.requestSummary);
  if (req.known) {
    return { text: req.text, isReportedText: true };
  }
  if (source.blockedKind !== null) {
    return { text: formatBlockedKindLabel(source.blockedKind), isReportedText: false };
  }
  return NO_EVENT_REQUEST;
}

/** Formats the single-line subtitle for an Events row, placing the request before the location. */
export function formatEventRowSubtitle(eventDetail: string, request: EventRequestDisplay): string {
  if (request.text === null) {
    return eventDetail;
  }
  return eventDetail.length > 0 ? `${request.text} · ${eventDetail}` : request.text;
}

export const EVENTS_COMPACT_BREAKPOINT_W = 900;
/** Below this the time of a row has no room beside its badge and name. */
export const EVENTS_STACKED_BREAKPOINT_W = 440;

/**
 * Extracts the short terminal id from a Herdr address (`'t9ab'` -> `'t9ab'`, `'ash/t3'` -> `'t3'`,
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
 * Formats an Events row's header fields from a `TimelineEvent` and optional body address:
 * - Keeps `title` and `titleTooltip` verbatim via `formatEventTitle`.
 * - On compact rows (`canvasWidth < EVENTS_COMPACT_BREAKPOINT_W`), places the short terminal id
 *   beside the state badge unless it would duplicate an address-only title.
 * - On wide rows (`!compact`) or when no body address is attached, `shortTerminalId` is `null`.
 */
export function formatEventRowHeader(
  ev: Pick<TimelineEvent, 'title'>,
  bodyAddress: string | null | undefined,
  compact: boolean,
): EventRowHeader {
  const title = formatEventTitle(ev);
  let shortTerminalId: string | null = null;
  if (compact) {
    const trimmedAddr = bodyAddress?.trim() ?? '';
    const shortId = formatShortTerminalId(trimmedAddr);
    const titleLower = title.trim().toLowerCase();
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
    title,
    titleTooltip: title,
  };
}
