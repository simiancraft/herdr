/**
 * Closed section registry for the Settings screen.
 * Declares every planned section in design order; sections without content yet
 * (`backgrounds`) stay hidden until their feature sets `available: true`.
 *
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import type { SettingsSection } from '../types.ts';

export interface SettingsSectionSpec {
  readonly id: SettingsSection;
  readonly label: string;
  readonly summary: string;
  readonly available: boolean;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionSpec[] = [
  {
    id: 'factories',
    label: 'Factories',
    summary: 'Registered boards and GitHub repositories',
    available: true,
  },
  {
    id: 'backgrounds',
    label: 'Backgrounds',
    summary: 'Screen skies and motion',
    available: false,
  },
  {
    id: 'components',
    label: 'Components',
    summary: 'UI component kit catalogue and search',
    available: true,
  },
  {
    id: 'data',
    label: 'Data',
    summary: 'Token and context numbers from agent session records',
    available: true,
  },
  {
    id: 'guide',
    label: 'Guide',
    summary: 'How to use Simian Space',
    available: true,
  },
  {
    id: 'about',
    label: 'About',
    summary: 'Credits and links for Simian Space',
    available: true,
  },
] as const;

const VISIBLE_SECTIONS: readonly SettingsSectionSpec[] = SETTINGS_SECTIONS.filter(
  (section) => section.available,
);

const AVAILABLE_SECTION_SET: ReadonlySet<SettingsSection> = new Set(
  VISIBLE_SECTIONS.map((section) => section.id),
);

/** Default section opened when navigating to Settings without an explicit section. */
export const DEFAULT_SETTINGS_SECTION: SettingsSection = 'components';

/** Returns the ordered sections that currently have content to display. */
export function visibleSettingsSections(): readonly SettingsSectionSpec[] {
  return VISIBLE_SECTIONS;
}

/** Resolves any requested section to an available section, falling back to the default. */
export function resolveSettingsSection(
  section: SettingsSection | null | undefined,
): SettingsSection {
  if (section !== null && section !== undefined && AVAILABLE_SECTION_SET.has(section)) {
    return section;
  }
  return DEFAULT_SETTINGS_SECTION;
}

/** Parses an untrusted string into a known SettingsSection, or null if unrecognized. */
export function parseSettingsSection(raw: unknown): SettingsSection | null {
  if (
    raw === 'factories' ||
    raw === 'backgrounds' ||
    raw === 'components' ||
    raw === 'data' ||
    raw === 'guide' ||
    raw === 'about'
  ) {
    return raw;
  }
  return null;
}
