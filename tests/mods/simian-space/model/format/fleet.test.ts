import { describe, expect, test } from 'bun:test';
import { ICONS } from '../../../../../src/mods/simian-space/model/assets.ts';
import {
  formatBodyStatusBadgeText,
  formatModel,
  formatRoleHeading,
  formatSoftwareLine,
} from '../../../../../src/mods/simian-space/model/format/agent.ts';
import { formatCardNumber } from '../../../../../src/mods/simian-space/model/format/card.ts';
import {
  AGENTS_UNSEEN_TOOLTIP,
  attentionWords,
  formatAgentsSummary,
  formatConnection,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatSystemActivityLine,
  formatSystemWorkingPill,
  UNAVAILABLE_LAST_KNOWN_LABEL,
  WORKING_TOTAL_TOOLTIP,
} from '../../../../../src/mods/simian-space/model/format/fleet.ts';
import { formatPresenceNote } from '../../../../../src/mods/simian-space/model/format/station.ts';
import { formatAgeLabel } from '../../../../../src/mods/simian-space/model/format/time.ts';

const NOW = Date.UTC(2026, 4, 10, 12, 0, 0);
const SEC = 1_000;
const MIN = 60 * SEC;

describe('what a system says of itself', () => {
  const none = { unseen: 0, finished: 0, idle: 0, unknown: 0, reported: true };
  test.each([
    ['2 need you · 1 failed', 2, 1, 3, { ...none, unseen: 1 }],
    ['1 failed', 0, 1, 3, { ...none, unseen: 1 }],
    ['3 working', 0, 0, 3, { ...none, unseen: 1 }],
    ['1 finished · unseen', 0, 0, 0, { ...none, unseen: 1, idle: 2 }],
    ['1 finished · 2 idle', 0, 0, 0, { ...none, finished: 1, idle: 2 }],
    ['2 idle · 1 unknown', 0, 0, 0, { ...none, idle: 2, unknown: 1 }],
    ['2 idle · Last known', 0, 0, 0, { ...none, idle: 2, reported: false }],
    ['no agents', 0, 0, 0, undefined],
  ])('"%s"', (line, attentionCount, failed, live, rest) => {
    expect(
      formatSystemActivityLine({
        attentionCount,
        attentionLastKnown: false,
        failed,
        working: { live, lastKnown: 0 },
        rest,
        machineConnection: 'connected',
      }),
    ).toBe(line);
  });
});

describe('formatConnection', () => {
  test('formats all four connection states and avoids "unknown ago"', () => {
    expect(formatConnection('connected', NOW, NOW)).toBe('Connected');
    expect(formatConnection('unavailable', NOW - 12 * MIN, NOW)).toBe('Unavailable · 12m ago');
    expect(formatConnection('unavailable', null, NOW)).toBe('Unavailable');
    expect(formatConnection('unavailable', null, NOW)).not.toContain('unknown ago');
    expect(formatConnection('loading', null, NOW)).toBe('Loading layout…');
    expect(formatConnection('unknown', null, NOW)).toBe('Unknown');
  });
});

describe('formatMachineSummary', () => {
  test('uses singular nouns for counts of one and mapped elsewhere wording for machine summaries', () => {
    expect(formatMachineSummary(0, 0)).toBe('0 systems');
    expect(formatMachineSummary(1, 0)).toBe('1 system');
    expect(formatMachineSummary(2, 0)).toBe('2 systems');
    expect(formatMachineSummary(0, 1)).toBe('0 systems · 1 mapped elsewhere');
    expect(formatMachineSummary(1, 1)).toBe('1 system · 1 mapped elsewhere');
    expect(formatMachineSummary(2, 3)).toBe('2 systems · 3 mapped elsewhere');
  });
});

describe('attention badges and working tooltip', () => {
  test('formats attention badge for online and unavailable machines and keeps exact unavailable/working copy', () => {
    expect(attentionWords(0, false)).toBeNull();
    expect(attentionWords(0, true)).toBeNull();
    expect(attentionWords(1, false)).toEqual({ icon: ICONS.attention, text: '1 needs you' });
    expect(attentionWords(3, false)?.text).toBe('3 need you');
    expect(attentionWords(1, true)?.text).toBe('1 needs you · Last known');
    expect(attentionWords(4, true)?.text).toBe('4 need you · Last known');
    expect(attentionWords(0, false, { compact: true })).toBeNull();
    expect(attentionWords(1, false, { compact: true })?.text).toBe('1');
    expect(attentionWords(2, false, { compact: true })?.text).toBe('2');
    expect(attentionWords(1, true, { compact: true })?.text).toBe('1 · Last known');
    expect(attentionWords(2, false, { failed: 1 })).toEqual({
      icon: ICONS.attention,
      text: '2 need you · 1 failed',
    });
    expect(attentionWords(0, false, { failed: 1 })).toEqual({
      icon: ICONS.failed,
      text: '1 failed',
    });
    expect(UNAVAILABLE_LAST_KNOWN_LABEL).toBe('Unavailable · Last known');
    expect(WORKING_TOTAL_TOOLTIP).toBe('Agents reporting Working, excluding unavailable machines');
    expect(AGENTS_UNSEEN_TOOLTIP).toBe(
      "Finished results you haven't viewed. Excludes results with no reported read status.",
    );
  });

  test('formatAgentsSummary formats wide and compact Agents summary lines with N unseen and zero-unseen', () => {
    expect(
      formatAgentsSummary({
        total: 48,
        blocked: 2,
        unseen: 21,
        pinned: 0,
        showContextCol: false,
        compact: false,
      }),
    ).toEqual({
      leading: '48 total · 2 need you',
      unseen: '21 unseen',
      trailing: '0 pinned · Context not reported',
    });

    // Compact omits 'Context not reported' first while keeping 'N unseen'
    expect(
      formatAgentsSummary({
        total: 48,
        blocked: 2,
        unseen: 21,
        pinned: 0,
        showContextCol: false,
        compact: true,
      }),
    ).toEqual({
      leading: '48 total · 2 need you',
      unseen: '21 unseen',
      trailing: '0 pinned',
    });

    // Prints '0 unseen' at zero and singular '1 needs you'
    expect(
      formatAgentsSummary({
        total: 5,
        blocked: 1,
        unseen: 0,
        pinned: 1,
        showContextCol: true,
        compact: false,
      }),
    ).toEqual({
      leading: '5 total · 1 needs you',
      unseen: '0 unseen',
      trailing: '1 pinned',
    });

    // Empty list omits 'Context not reported'
    expect(
      formatAgentsSummary({
        total: 0,
        blocked: 0,
        unseen: 0,
        pinned: 0,
        showContextCol: false,
        compact: false,
      }),
    ).toEqual({
      leading: '0 total · 0 need you',
      unseen: '0 unseen',
      trailing: '0 pinned',
    });
  });

  test('formats unavailable machine Working/Needs-you rows and unavailable-host body status badges', () => {
    // Machine inspector Working agents: always 'N · Last known' on unavailable machines (including 0)
    expect(
      formatMachineWorkingValue({
        liveWorkingCount: 0,
        lastKnownWorkingCount: 2,
        connection: 'unavailable',
      }),
    ).toBe('2 · Last known');
    expect(
      formatMachineWorkingValue({
        liveWorkingCount: 0,
        lastKnownWorkingCount: 0,
        connection: 'unavailable',
      }),
    ).toBe('0 · Last known');
    expect(
      formatMachineWorkingValue({
        liveWorkingCount: 2,
        lastKnownWorkingCount: 0,
        connection: 'connected',
      }),
    ).toBe('2');
    expect(
      formatMachineWorkingValue({
        liveWorkingCount: 0,
        lastKnownWorkingCount: 0,
        connection: 'unknown',
      }),
    ).toBe('0');

    // Machine inspector Needs you: Last known only when nonzero & all unavailable; mixed gets exact tooltip
    expect(
      formatMachineNeedsYouRow(1, {
        counted: 1,
        unavailableHostCount: 1,
        allUnavailable: true,
        mixed: false,
      }),
    ).toEqual({ value: '1 · Last known', tooltip: null });
    expect(
      formatMachineNeedsYouRow(3, {
        counted: 3,
        unavailableHostCount: 1,
        allUnavailable: false,
        mixed: true,
      }),
    ).toEqual({ value: '3', tooltip: '1 of 3 requests from unavailable hosts' });
    expect(
      formatMachineNeedsYouRow(0, {
        counted: 0,
        unavailableHostCount: 0,
        allUnavailable: false,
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

    // System working pill and activity line (two-line Last known)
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
        failed: 0,
        rest: undefined,
        machineConnection: 'unavailable',
      }),
    ).toBe('2 working · Last known');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 1, lastKnown: 1 },
        failed: 0,
        rest: undefined,
        machineConnection: 'connected',
      }),
    ).toBe('1 working');
    expect(
      formatSystemActivityLine({
        attentionCount: 1,
        attentionLastKnown: true,
        working: { live: 0, lastKnown: 1 },
        failed: 0,
        rest: undefined,
        machineConnection: 'unavailable',
      }),
    ).toBe('1 needs you · Last known');
    expect(
      formatSystemActivityLine({
        attentionCount: 2,
        attentionLastKnown: false,
        working: { live: 1, lastKnown: 0 },
        failed: 0,
        rest: undefined,
        machineConnection: 'connected',
      }),
    ).toBe('2 need you');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        failed: 0,
        rest: { unseen: 0, finished: 0, idle: 2, unknown: 0, reported: false },
        machineConnection: 'unavailable',
      }),
    ).toBe('2 idle · Last known');
    // Zero bodies reads 'no agents reported' ONLY on an unavailable machine; all other states keep 'no agents'
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        failed: 0,
        rest: undefined,
        machineConnection: 'connected',
      }),
    ).toBe('no agents');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        failed: 0,
        rest: undefined,
        machineConnection: 'loading',
      }),
    ).toBe('no agents');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        failed: 0,
        rest: undefined,
        machineConnection: 'unknown',
      }),
    ).toBe('no agents');
    expect(
      formatSystemActivityLine({
        attentionCount: 0,
        attentionLastKnown: false,
        working: { live: 0, lastKnown: 0 },
        failed: 0,
        rest: undefined,
        machineConnection: 'unavailable',
      }),
    ).toBe('no agents reported');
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
      formatConnection('unavailable', null, NOW),
      formatConnection('unavailable', NOW - 3 * MIN, NOW),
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
