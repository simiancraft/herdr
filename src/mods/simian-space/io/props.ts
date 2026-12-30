/**
 * Mod props reader and pure parser for Simian Space.
 * Reads `props()` from `'herdr'` (untyped in `herdr.d.ts`) and validates
 * demo, overlay, initialTab, and initialScale into a strict `ParsedModProps`.
 */

import * as herdr from 'herdr';
import type { TopTab, UniverseScale } from '../model/types.ts';

export interface ParsedModProps {
  demo: boolean;
  overlay: string | null;
  initialTab: TopTab | null;
  initialScale: UniverseScale | null;
}

const DEFAULT_MOD_PROPS: ParsedModProps = {
  demo: false,
  overlay: null,
  initialTab: null,
  initialScale: null,
};

function parseTopTab(raw: unknown): TopTab | null {
  if (raw === 'universe' || raw === 'factories' || raw === 'agents' || raw === 'events') {
    return raw;
  }
  return null;
}

function parseUniverseScale(raw: unknown): UniverseScale | null {
  if (raw === 'all' || raw === 'universe') {
    return 'all';
  }
  if (raw === 'galaxy' || raw === 'system' || raw === 'planet') {
    return raw;
  }
  return null;
}

/** Pure parser for raw Herdr mod props. Maps `'universe'` scale alias to `'all'`. */
export function parseModProps(raw: unknown): ParsedModProps {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_MOD_PROPS };
  }
  const rec = raw as Record<string, unknown>;
  const demo = rec.demo === true;
  const overlay =
    typeof rec.overlay === 'string' && rec.overlay.trim().length > 0 ? rec.overlay : null;
  const initialTab = parseTopTab(rec.tab);
  const initialScale = parseUniverseScale(rec.scale);
  return { demo, overlay, initialTab, initialScale };
}

/** Reads and validates the current mod copy's props from Herdr. */
export function readModProps(): ParsedModProps {
  return parseModProps(herdr.props());
}
