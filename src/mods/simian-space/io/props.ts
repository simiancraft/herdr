/**
 * Mod props reader and pure parser for Simian Space.
 * Reads `props()` from `'herdr'` (untyped in `herdr.d.ts`) and validates
 * demo, overlay, initialTab, initialSettingsSection, and initialScale into a strict `ParsedModProps`.
 */

import * as herdr from 'herdr';
import { isRecord } from '../model/guards.ts';
import { parseSettingsSection } from '../model/nav/settings.ts';
import type { SettingsSection, TopTab, UniverseScale } from '../model/types.ts';

export interface ParsedModProps {
  demo: boolean;
  overlay: string | null;
  initialTab: TopTab | null;
  initialSettingsSection: SettingsSection | null;
  initialScale: UniverseScale | null;
  /** This copy only holds the keyboard under a terminal window; it shows no map. */
  keyboardHold: boolean;
}

const DEFAULT_MOD_PROPS: ParsedModProps = {
  demo: false,
  overlay: null,
  initialTab: null,
  initialSettingsSection: null,
  initialScale: null,
  keyboardHold: false,
};

/**
 * Pure parser for raw Herdr mod props.
 * Maps `'universe'` scale alias to `'all'` and redirects legacy `'debug'` and
 * `'components'` tabs to Settings -> Components.
 */
export function parseModProps(raw: unknown): ParsedModProps {
  if (!isRecord(raw)) {
    return { ...DEFAULT_MOD_PROPS };
  }
  const demo = raw.demo === true;
  const overlay =
    typeof raw.overlay === 'string' && raw.overlay.trim().length > 0 ? raw.overlay : null;
  const parsedTab = parseInitialTab(raw.tab, raw.section);
  const initialScale = parseUniverseScale(raw.scale);
  return {
    demo,
    overlay,
    initialTab: parsedTab.tab,
    initialSettingsSection: parsedTab.section,
    initialScale,
    keyboardHold: typeof raw.keyboardHold === 'number',
  };
}

/** Reads and validates the current mod copy's props from Herdr. */
export function readModProps(): ParsedModProps {
  return parseModProps(herdr.props());
}

function parseInitialTab(
  rawTab: unknown,
  rawSection: unknown,
): { readonly tab: TopTab | null; readonly section: SettingsSection | null } {
  if (rawTab === 'debug' || rawTab === 'components') {
    return { tab: 'settings', section: 'components' };
  }
  if (rawTab === 'settings') {
    return { tab: 'settings', section: parseSettingsSection(rawSection) };
  }
  if (
    rawTab === 'universe' ||
    rawTab === 'tree' ||
    rawTab === 'factories' ||
    rawTab === 'agents' ||
    rawTab === 'events'
  ) {
    return { tab: rawTab, section: null };
  }
  return { tab: null, section: null };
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
