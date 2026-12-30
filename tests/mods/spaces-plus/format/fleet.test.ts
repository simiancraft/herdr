import { describe, expect, test } from 'bun:test';
import {
  formatBodyStatusBadgeText,
  formatModel,
  formatRoleHeading,
  formatSoftwareLine,
} from '../../../../src/mods/spaces-plus/model/format/agent.ts';
import { formatCardNumber } from '../../../../src/mods/spaces-plus/model/format/card.ts';
import {
  formatAttentionBadge,
  formatConnection,
  formatCountNoun,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatSystemActivityLine,
  formatSystemWorkingPill,
  OFFLINE_LAST_KNOWN_LABEL,
  WORKING_TOTAL_TOOLTIP,
} from '../../../../src/mods/spaces-plus/model/format/fleet.ts';
import { formatPresenceNote } from '../../../../src/mods/spaces-plus/model/format/station.ts';
import { formatAgeLabel } from '../../../../src/mods/spaces-plus/model/format/time.ts';

const NOW = Date.UTC(2026, 4, 10, 12, 0, 0);
const SEC = 1_000;
const MIN = 60 * SEC;

describe('formatConnection', () => {
  test('formats all four connection states and avoids "unknown ago"', () => {
    expect(formatConnection('connected', NOW, NOW)).toBe('Connected');
    expect(formatConnection('offline', NOW - 12 * MIN, NOW)).toBe('Offline · 12m ago');
    expect(formatConnection('offline', null, NOW)).toBe('Offline');
    expect(formatConnection('offline', null, NOW)).not.toContain('unknown ago');
    expect(formatConnection('loading', null, NOW)).toBe('Loading layout…');
    expect(formatConnection('unknown', null, NOW)).toBe('Unknown');
  });
});

describe('formatCountNoun and formatMachineSummary', () => {
  test('uses singular nouns for counts of one and mapped elsewhere wording for machine summaries', () => {
    expect(formatCountNoun(0, 'system', 'systems')).toBe('0 systems');
    expect(formatCountNoun(1, 'system', 'systems')).toBe('1 system');
    expect(formatCountNoun(2, 'system', 'systems')).toBe('2 systems');
    expect(formatCountNoun(1, 'planet', 'planets')).toBe('1 planet');
    expect(formatCountNoun(3, 'planet', 'planets')).toBe('3 planets');
    expect(formatCountNoun(1, 'recorded card', 'recorded cards')).toBe('1 recorded card');
    expect(formatCountNoun(2, 'recorded card', 'recorded cards')).toBe('2 recorded cards');

    expect(formatMachineSummary(0, 0)).toBe('0 systems');
    expect(formatMachineSummary(1, 0)).toBe('1 system');
    expect(formatMachineSummary(2, 0)).toBe('2 systems');
    expect(formatMachineSummary(0, 1)).toBe('0 systems · 1 mapped elsewhere');
    expect(formatMachineSummary(1, 1)).toBe('1 system · 1 mapped elsewhere');
    expect(formatMachineSummary(2, 3)).toBe('2 systems · 3 mapped elsewhere');
  });
});

describe('Review 8 step 5 attention badges and working tooltip', () => {
  test('formats attention badge for online and offline machines and keeps exact offline/working copy', () => {
    expect(formatAttentionBadge(0, false)).toBeNull();
    expect(formatAttentionBadge(0, true)).toBeNull();
    expect(formatAttentionBadge(1, false)).toBe('! 1 needs you');
    expect(formatAttentionBadge(3, false)).toBe('! 3 need you');
    expect(formatAttentionBadge(1, true)).toBe('! 1 · Last known');
    expect(formatAttentionBadge(4, true)).toBe('! 4 · Last known');
    expect(formatAttentionBadge(0, false, { compact: true })).toBeNull();
    expect(formatAttentionBadge(1, false, { compact: true })).toBe('! 1');
    expect(formatAttentionBadge(2, false, { compact: true })).toBe('! 2');
    expect(formatAttentionBadge(1, true, { compact: true })).toBe('! 1 · Last known');
    expect(OFFLINE_LAST_KNOWN_LABEL).toBe('Offline · Last known');
    expect(WORKING_TOTAL_TOOLTIP).toBe('Agents reporting Working, excluding offline machines');
  });

  test('Review 9 step 2: formats offline machine Working/Needs-you rows and offline-host body status badges', () => {
    // Machine inspector Working agents: always 'N · Last known' on offline machines (including 0)
    expect(formatMachineWorkingValue(2, 'offline')).toBe('2 · Last known');
    expect(formatMachineWorkingValue(0, 'offline')).toBe('0 · Last known');
    expect(formatMachineWorkingValue(2, 'connected')).toBe('2');
    expect(formatMachineWorkingValue(0, 'unknown')).toBe('0');

    // Machine inspector Needs you: Last known only when nonzero & all offline; mixed gets exact tooltip
    expect(
      formatMachineNeedsYouRow(1, {
        counted: 1,
        offlineHostCount: 1,
        allOffline: true,
        mixed: false,
      }),
    ).toEqual({ value: '1 · Last known', tooltip: null });
    expect(
      formatMachineNeedsYouRow(3, {
        counted: 3,
        offlineHostCount: 1,
        allOffline: false,
        mixed: true,
      }),
    ).toEqual({ value: '3', tooltip: '1 of 3 requests from offline hosts' });
    expect(
      formatMachineNeedsYouRow(0, {
        counted: 0,
        offlineHostCount: 0,
        allOffline: false,
        mixed: false,
      }),
    ).toEqual({ value: '0', tooltip: null });

    // Body status badge: 'Working · Last known' / 'Needs you · Last known', second line when compact, before age
    expect(formatBodyStatusBadgeText('Working', { lastKnown: true })).toEqual({
      primary: 'Working · Last known',
      secondary: null,
    });
    expect(formatBodyStatusBadgeText('Needs you', { lastKnown: true, suffix: '5m' })).toEqual({
      primary: 'Needs you · Last known · 5m',
      secondary: null,
    });
    expect(formatBodyStatusBadgeText('Working', { compact: true, lastKnown: true })).toEqual({
      primary: 'Working',
      secondary: 'Last known',
    });
    expect(
      formatBodyStatusBadgeText('Needs you', { compact: true, lastKnown: true, suffix: '5m' }),
    ).toEqual({
      primary: 'Needs you',
      secondary: 'Last known · 5m',
    });
    expect(formatBodyStatusBadgeText('Needs you', { compact: true, suffix: '5m' })).toEqual({
      primary: 'Needs you · 5m',
      secondary: null,
    });

    // System working pill and activity line (Review 9 step 2b + 2e two-line Last known)
    expect(formatSystemWorkingPill({ live: 0, lastKnown: 2 })).toEqual({
      value: '2',
      label: 'working',
      secondary: 'Last known',
      text: '2 working · Last known',
    });
    expect(formatSystemWorkingPill({ live: 1, lastKnown: 1 })).toEqual({
      value: '1',
      label: 'working',
      secondary: null,
      text: '1 working',
    });
    expect(formatSystemWorkingPill({ live: 0, lastKnown: 0 })).toEqual({
      value: '0',
      label: 'working',
      secondary: null,
      text: '0 working',
    });

    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 2 },
        bodyCount: 2,
      }),
    ).toBe('2 working · Last known');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 1, lastKnown: 1 },
        bodyCount: 2,
      }),
    ).toBe('1 working');
    expect(
      formatSystemActivityLine({
        attentionCount: 1,
        attentionLastKnown: true,
        working: { live: 0, lastKnown: 1 },
        bodyCount: 2,
      }),
    ).toBe('1 needing input · Last known');
    expect(
      formatSystemActivityLine({
        attentionCount: 2,
        attentionLastKnown: false,
        working: { live: 1, lastKnown: 0 },
        bodyCount: 3,
      }),
    ).toBe('2 needing input');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        bodyCount: 2,
      }),
    ).toBe('quiet');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        bodyCount: 0,
      }),
    ).toBe('no agents');
  });
});

describe('glossary hygiene', () => {
  test('never emits forbidden internal terms or "unknown ago"', () => {
    const outputs = [
      formatAgeLabel(null, NOW),
      formatAgeLabel(NOW - 4 * MIN, NOW, 'terminal'),
      formatRoleHeading('planet'),
      formatRoleHeading('moon'),
      formatModel({ modelName: null, modelSource: null, modelSizeLabel: null }),
      formatSoftwareLine({
        software: null,
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
      formatCardNumber(null),
      formatConnection('connected', NOW, NOW),
      formatConnection('offline', null, NOW),
      formatConnection('offline', NOW - 3 * MIN, NOW),
      formatConnection('loading', null, NOW),
      formatConnection('unknown', null, NOW),
      formatPresenceNote('board-only')?.title ?? '',
      formatPresenceNote('board-only')?.detail ?? '',
      formatPresenceNote('blueprint-only')?.title ?? '',
      formatPresenceNote('blueprint-only')?.detail ?? '',
    ];

    const forbidden = /\b(body|peer|session|subagent)\b|unknown ago/i;
    for (const out of outputs) {
      expect(forbidden.test(out)).toBe(false);
    }
  });
});
