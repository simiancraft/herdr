/**
 * Pure Events timeline wording helpers for Spaces Plus.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type { Body, System, TimelineEvent } from '../types.ts';
import { formatLocation } from './agent.ts';

/**
 * Returns an event's title and detail for Events rows, the Event inspector, and footer pips.
 * Explicit `ev.detail` strings (demo/custom events) stay verbatim; when `ev.detail` is null
 * (live events), the detail line is formatted from the linked body's location where drawn.
 */
export function formatEventDisplay(
  ev: Pick<TimelineEvent, 'title' | 'detail'>,
  body?: Pick<Body, 'machineId' | 'machineName' | 'systemName' | 'address'> | null,
  placedSystem?: Pick<System, 'machineId' | 'machineName' | 'name'> | null,
): {
  title: string;
  detail: string;
} {
  const detail =
    ev.detail !== null
      ? ev.detail
      : body !== undefined && body !== null
        ? formatLocation(body, placedSystem ?? null)
        : '';
  return { title: ev.title, detail };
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
