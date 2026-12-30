import { describe, expect, test } from 'bun:test';
import {
  bodyLabel,
  CARD_AGENT_UNAVAILABLE_TOOLTIP,
  cleanPreviewBold,
  describeBodyLocation,
  EVENTS_COMPACT_BREAKPOINT_W,
  formatAge,
  formatAgeAgo,
  formatAgeLabel,
  formatAgentCompactLocation,
  formatAgentNowCell,
  formatAttentionBadge,
  formatBodyLocationRows,
  formatBodyStatusBadgeText,
  formatCardFlagTag,
  formatCardHeaderTitle,
  formatCardNumber,
  formatCardPullRequest,
  formatCardRepository,
  formatCardRowTooltip,
  formatClock,
  formatConnection,
  formatCountNoun,
  formatEventDisplay,
  formatEventInspectorTime,
  formatEventRowHeader,
  formatEventRowTime,
  formatHelperSubtreeTooltip,
  formatLocation,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatMachineWorkingValue,
  formatModel,
  formatNarrowPlanetContext,
  formatNeedsYouCount,
  formatPathBasename,
  formatPathEnd,
  formatPauseBanner,
  formatPlanetCardTask,
  formatPresenceNote,
  formatReportedRequest,
  formatRequestDirectory,
  formatRoleHeading,
  formatShortAge,
  formatShortTerminalId,
  formatSoftwareLine,
  formatStationMetricCells,
  formatSystemActivityLine,
  formatSystemWorkingPill,
  formatTokens,
  formatUnavailableLine,
  formatUnclassifiedTrayHeading,
  hasReportedContext,
  isWaitingOnPerson,
  messageLine,
  NO_MESSAGE_REPORTED,
  NO_TASK_REPORTED,
  OFFLINE_LAST_KNOWN_LABEL,
  pathCharBudget,
  planetCardPresentation,
  shouldHideQueueCardPrefix,
  shouldReservePlanetModelSlot,
  summarizeBodyMeasurements,
  summarizeCardExecutionFields,
  summarizeStationMetrics,
  WORKING_TOTAL_TOOLTIP,
} from '../../../src/mods/spaces-plus/model/format.ts';

const NOW = Date.UTC(2026, 4, 10, 12, 0, 0);
const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('formatAge', () => {
  test('returns null when sinceMs is null', () => {
    expect(formatAge(null, NOW)).toBeNull();
  });

  test('clamps negative deltas to 0s', () => {
    expect(formatAge(NOW + 15 * SEC, NOW)).toBe('0s');
    expect(formatAge(NOW + 5 * MIN, NOW)).toBe('0s');
  });

  test('formats seconds, minutes, hours, and days across boundaries', () => {
    expect(formatAge(NOW, NOW)).toBe('0s');
    expect(formatAge(NOW - 59 * SEC - 999, NOW)).toBe('59s');
    expect(formatAge(NOW - 1 * MIN, NOW)).toBe('1m');
    expect(formatAge(NOW - 59 * MIN - 59 * SEC, NOW)).toBe('59m');
    expect(formatAge(NOW - 1 * HOUR, NOW)).toBe('1h 0m');
    expect(formatAge(NOW - (23 * HOUR + 59 * MIN), NOW)).toBe('23h 59m');
    expect(formatAge(NOW - 1 * DAY, NOW)).toBe('1d');
    // Review 8 step 7 (gap 10): floor days, never round 36h or 47h up to 2d
    expect(formatAge(NOW - 36 * HOUR, NOW)).toBe('1d');
    expect(formatAge(NOW - 47 * HOUR, NOW)).toBe('1d');
    expect(formatAge(NOW - 48 * HOUR, NOW)).toBe('2d');
    expect(formatAge(NOW - 4 * DAY, NOW)).toBe('4d');
  });
});

describe('formatAgeLabel', () => {
  test('returns unknown when sinceMs is null regardless of source', () => {
    expect(formatAgeLabel(null, NOW)).toBe('unknown');
    expect(formatAgeLabel(null, NOW, null)).toBe('unknown');
    expect(formatAgeLabel(null, NOW, 'agent')).toBe('unknown');
    expect(formatAgeLabel(null, NOW, 'terminal')).toBe('unknown');
  });

  test('marks terminal-sourced ages as estimated', () => {
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, 'terminal')).toBe('~4m (est.)');
    expect(formatAgeLabel(NOW - (1 * HOUR + 15 * MIN), NOW, 'terminal')).toBe('~1h 15m (est.)');
  });

  test('returns bare age for agent, null, or omitted source', () => {
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, 'agent')).toBe('4m');
    expect(formatAgeLabel(NOW - 4 * MIN, NOW, null)).toBe('4m');
    expect(formatAgeLabel(NOW - 4 * MIN, NOW)).toBe('4m');
  });
});

describe('formatShortAge', () => {
  test('returns null when sinceMs is null', () => {
    expect(formatShortAge(null, NOW)).toBeNull();
    expect(formatShortAge(null, NOW, 'terminal')).toBeNull();
  });

  test('formats compact single-unit ages without rounding up (90m -> 1h, 36h -> 1d)', () => {
    expect(formatShortAge(NOW - 45_000, NOW)).toBe('45s');
    expect(formatShortAge(NOW - 18 * 60_000, NOW)).toBe('18m');
    expect(formatShortAge(NOW - 90 * 60_000, NOW)).toBe('1h');
    expect(formatShortAge(NOW - (2 * 60 + 10) * 60_000, NOW)).toBe('2h');
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW)).toBe('8h');
    expect(formatShortAge(NOW - (23 * 60 + 40) * 60_000, NOW)).toBe('23h');
    expect(formatShortAge(NOW - 36 * 3_600_000, NOW)).toBe('1d');
    expect(formatShortAge(NOW - 50 * 3_600_000, NOW)).toBe('2d');
  });

  test('prefixes ~ for terminal-sourced estimates without long (est.) suffix', () => {
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW, 'terminal')).toBe('~8h');
    expect(formatShortAge(NOW - (8 * 60 + 59) * 60_000, NOW, 'agent')).toBe('8h');
  });
});

describe('formatAgeAgo', () => {
  test('returns null when sinceMs is null (never "unknown ago")', () => {
    expect(formatAgeAgo(null, NOW)).toBeNull();
  });

  test('appends ago suffix for valid timestamps', () => {
    expect(formatAgeAgo(NOW + 5 * SEC, NOW)).toBe('0s ago');
    expect(formatAgeAgo(NOW - 42 * SEC, NOW)).toBe('42s ago');
    expect(formatAgeAgo(NOW - 7 * MIN, NOW)).toBe('7m ago');
    expect(formatAgeAgo(NOW - (2 * HOUR + 5 * MIN), NOW)).toBe('2h 5m ago');
    expect(formatAgeAgo(NOW - 3 * DAY, NOW)).toBe('3d ago');
  });
});

describe('formatClock', () => {
  test('formats 24-hour HH:MM without seconds', () => {
    const midnight = new Date(2026, 0, 15, 0, 0, 47).getTime();
    const morning = new Date(2026, 0, 15, 9, 5, 59).getTime();
    const evening = new Date(2026, 0, 15, 23, 59, 12).getTime();

    expect(formatClock(midnight)).toBe('00:00');
    expect(formatClock(morning)).toBe('09:05');
    expect(formatClock(evening)).toBe('23:59');
    expect(formatClock(morning)).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe('formatTokens', () => {
  test('formats millions, thousands, small integers, and clamps negatives', () => {
    expect(formatTokens(-25)).toBe('0');
    expect(formatTokens(0)).toBe('0');
    expect(formatTokens(512)).toBe('512');
    expect(formatTokens(999)).toBe('999');
    expect(formatTokens(1_000)).toBe('1k');
    expect(formatTokens(168_000)).toBe('168k');
    expect(formatTokens(168_600)).toBe('169k');
    expect(formatTokens(1_000_000)).toBe('1.0M');
    expect(formatTokens(1_200_000)).toBe('1.2M');
    expect(formatTokens(12_340_000)).toBe('12.3M');
  });
});

describe('bodyLabel and formatRoleHeading', () => {
  test('prefixes moons with crescent glyph and keeps planets bare', () => {
    expect(bodyLabel({ label: 'Helios', role: 'planet' })).toBe('Helios');
    expect(bodyLabel({ label: 'Relay', role: 'moon' })).toBe('☾ Relay');
  });

  test('uses glossary selection headings', () => {
    expect(formatRoleHeading('planet')).toBe('Selected planet');
    expect(formatRoleHeading('moon')).toBe('Selected moon');
  });
});

describe('formatModel and formatSoftwareLine', () => {
  test('formats unknown, bare, sized, and launch-command models', () => {
    expect(formatModel({ modelName: null, modelSource: null, modelSizeLabel: null })).toBe(
      'unknown',
    );
    expect(formatModel({ modelName: '   ', modelSource: 'reported', modelSizeLabel: '32B' })).toBe(
      'unknown',
    );
    expect(
      formatModel({ modelName: 'Coder-M', modelSource: 'reported', modelSizeLabel: null }),
    ).toBe('Coder-M');
    expect(
      formatModel({ modelName: 'Coder-M', modelSource: 'reported', modelSizeLabel: '32B active' }),
    ).toBe('Coder-M · 32B active');
    expect(
      formatModel({
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('Local-7B (launch)');
    expect(
      formatModel({
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: '7B total',
      }),
    ).toBe('Local-7B · 7B total (launch)');
    expect(
      formatModel({
        modelName: 'Coder-M',
        modelSource: 'foreground-command',
        modelSizeLabel: null,
      }),
    ).toBe('Coder-M (process)');
    expect(
      formatModel({
        modelName: 'Coder-M',
        modelSource: 'foreground-command',
        modelSizeLabel: '32B active',
      }),
    ).toBe('Coder-M · 32B active (process)');
  });

  test('formats unified software/model line across all presence combinations', () => {
    expect(
      formatSoftwareLine({
        software: 'Codex',
        modelName: 'Coder-M',
        modelSource: 'reported',
        modelSizeLabel: '32B active',
      }),
    ).toBe('Codex · Coder-M · 32B active');

    expect(
      formatSoftwareLine({
        software: 'Pi',
        modelName: 'Local-14B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('Pi · Local-14B (launch)');

    expect(
      formatSoftwareLine({
        software: 'Claude Code',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toBe('Claude Code · model unknown');

    expect(
      formatSoftwareLine({
        software: null,
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('unknown · Local-7B (launch)');

    expect(
      formatSoftwareLine({
        software: null,
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toBe('unknown');
  });
});

describe('formatCardNumber and formatLocation', () => {
  test('formats numbered cards, drafts, and redacted items without calling redacted items Draft', () => {
    expect(formatCardNumber(101)).toBe('#101');
    expect(formatCardNumber(0)).toBe('#0');
    expect(formatCardNumber(null)).toBe('Unnumbered');
    expect(formatCardNumber(null, 'issue')).toBe('Unnumbered');
    expect(formatCardNumber(null, 'pull-request')).toBe('Unnumbered');
    expect(formatCardNumber(null, 'draft')).toBe('Draft');
    expect(formatCardNumber(null, 'redacted')).toBe('Not visible');
    expect(formatCardNumber(42, 'pull-request')).toBe('#42');
  });

  test('Polish P4: formatCardRowTooltip combines reference and full title without duplicating hidden prefixes', () => {
    expect(
      formatCardRowTooltip(
        {
          number: 101,
          itemType: 'issue',
          title: 'Decision: retention policy for event bodies #1',
        },
        '#101',
      ),
    ).toBe('#101 · Decision: retention policy for event bodies #1');

    // Ambiguous repository-qualified reference
    expect(
      formatCardRowTooltip(
        { number: 42, itemType: 'pull-request', title: 'Clarify token refresh policy' },
        'example-org/api#42',
      ),
    ).toBe('example-org/api#42 · Clarify token refresh policy');

    // Draft without 'Draft' prefix keeps ref; draft/redacted with matching prefix omits duplicate
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'draft', title: 'Decide rollout order' },
        'Draft',
      ),
    ).toBe('Draft · Decide rollout order');
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'draft', title: 'Draft: rollout order' },
        'Draft',
      ),
    ).toBe('Draft: rollout order');
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'redacted', title: 'Not visible to this account' },
        'Not visible',
      ),
    ).toBe('Not visible to this account');

    // Unnumbered issue and blank edges
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'issue', title: 'Track migration' },
        'Unnumbered',
      ),
    ).toBe('Unnumbered · Track migration');
    expect(formatCardRowTooltip({ number: 7, itemType: 'issue', title: '   ' }, '#7')).toBe('#7');
    expect(formatCardRowTooltip({ number: 7, itemType: 'issue', title: 'Only title' }, '  ')).toBe(
      'Only title',
    );
  });

  test('card inspector field formatters never invent unassigned, none, or No live agent assigned', () => {
    expect(summarizeCardExecutionFields({ seatLabel: null, worktreePath: null })).toEqual({
      seat: null,
      worktree: null,
      unavailableLine: 'Not reported: seat, worktree',
    });
    expect(summarizeCardExecutionFields({ seatLabel: 'worker-2', worktreePath: null })).toEqual({
      seat: 'worker-2',
      worktree: null,
      unavailableLine: 'Not reported: worktree',
    });
    expect(
      summarizeCardExecutionFields({ seatLabel: 'worker-2', worktreePath: '/work/repo' }),
    ).toEqual({
      seat: 'worker-2',
      worktree: '/work/repo',
      unavailableLine: null,
    });

    expect(formatCardHeaderTitle(42, 'issue')).toBe('#42');
    expect(formatCardHeaderTitle(42, 'pull-request')).toBe('PR #42');
    expect(formatCardHeaderTitle(null, 'issue')).toBe('Unnumbered');
    expect(formatCardHeaderTitle(null, 'pull-request')).toBe('PR');
    expect(formatCardHeaderTitle(null, 'draft')).toBe('Draft');
    expect(formatCardHeaderTitle(null, 'redacted')).toBe('Not visible');

    // Queue prefix deduplication for fallback titles
    expect(
      shouldHideQueueCardPrefix({
        number: null,
        itemType: 'redacted',
        title: 'Not visible to this account',
      }),
    ).toBe(true);
    expect(
      shouldHideQueueCardPrefix({ number: null, itemType: 'draft', title: 'Draft item' }),
    ).toBe(true);
    expect(
      shouldHideQueueCardPrefix({
        number: null,
        itemType: 'draft',
        title: 'docs: release checklist',
      }),
    ).toBe(false);
    expect(
      shouldHideQueueCardPrefix({ number: 12, itemType: 'issue', title: 'Draft PR cleanup' }),
    ).toBe(false);

    expect(formatCardPullRequest({ itemType: 'issue', prNumber: 77 })).toEqual({
      text: '#77',
      muted: false,
    });
    expect(formatCardPullRequest({ itemType: 'issue', prNumber: null })).toEqual({
      text: 'None linked',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'pull-request', prNumber: null })).toEqual({
      text: 'Not applicable',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'draft', prNumber: null })).toEqual({
      text: 'Not applicable',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'redacted', prNumber: null })).toEqual({
      text: 'Unknown',
      muted: true,
    });

    expect(CARD_AGENT_UNAVAILABLE_TOOLTIP.toLowerCase()).not.toContain('assigned');

    // S2: derived board-lane flags use honest labels, never "urgent"
    expect(formatCardFlagTag('decision')).toBe('needs a decision');
    expect(formatCardFlagTag('discrepancy')).toBe('discrepancy');
    expect(formatCardFlagTag('dead-letter')).toBe('dead letter');
    expect(formatCardFlagTag(null)).toBeNull();
    for (const flag of ['decision', 'discrepancy', 'dead-letter'] as const) {
      expect(formatCardFlagTag(flag)?.toLowerCase()).not.toContain('urgent');
    }
  });

  test('Audit 7: collapses wholly absent measurements into one availability line and hides all-absent context column', () => {
    expect(formatUnavailableLine([])).toBeNull();
    expect(formatUnavailableLine(['GPU'])).toBe('Not reported: GPU');
    expect(formatUnavailableLine(['folder', 'branch'])).toBe('Not reported: folder, branch');

    // Agents table CONTEXT column visibility
    expect(hasReportedContext([])).toBe(false);
    expect(
      hasReportedContext([
        { contextUsed: null, contextCapacity: null },
        { contextUsed: 100, contextCapacity: 0 },
        { contextUsed: -5, contextCapacity: 200 },
      ]),
    ).toBe(false);
    expect(
      hasReportedContext([
        { contextUsed: null, contextCapacity: null },
        { contextUsed: 40_000, contextCapacity: 200_000 },
      ]),
    ).toBe(true);

    // Body measurements: wholly absent collapses into one line; partial keeps reported only
    expect(
      summarizeBodyMeasurements({
        account: null,
        contextUsed: null,
        contextCapacity: null,
        rateLabel: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      hasAccount: false,
      hasContext: false,
      hasRate: false,
      hasModelSize: false,
      hasAnyResource: false,
      unavailableLine: 'Not reported: account, context, token rate, model size',
    });

    expect(
      summarizeBodyMeasurements({
        account: 'acct@example.com',
        contextUsed: 100_000,
        contextCapacity: 200_000,
        rateLabel: '42 tok/s',
        modelSizeLabel: '200k ctx',
      }),
    ).toEqual({
      hasAccount: true,
      hasContext: true,
      hasRate: true,
      hasModelSize: true,
      hasAnyResource: true,
      unavailableLine: null,
    });

    // Station metrics: wholly absent collapses into one line; full demo keeps all rows
    expect(
      summarizeStationMetrics({
        arrivals: null,
        departures: null,
        retries: null,
        waitingShare: null,
      }),
    ).toEqual({
      hasFlow: false,
      hasRetries: false,
      hasWaitShare: false,
      hasAny: false,
      unavailableLine: 'Not reported: flow, retries, wait share',
    });

    expect(
      summarizeStationMetrics({
        arrivals: 14,
        departures: 12,
        retries: 1,
        waitingShare: '18%',
      }),
    ).toEqual({
      hasFlow: true,
      hasRetries: true,
      hasWaitShare: true,
      hasAny: true,
      unavailableLine: null,
    });

    // P6 / P8: compact side-by-side station metric cells use 'Arrivals / exits' (never 'Flow (arr / exit)')
    expect(
      formatStationMetricCells({
        arrivals: 4,
        departures: 1,
        retries: 0,
        waitingShare: '100% wait',
      }),
    ).toEqual([
      { id: 'flow', label: 'Arrivals / exits', value: '4 / 1' },
      { id: 'retries', label: 'Retries', value: '0' },
      { id: 'wait-share', label: 'Wait share', value: '100% wait' },
    ]);
    expect(
      formatStationMetricCells({
        arrivals: null,
        departures: null,
        retries: 2,
        waitingShare: null,
      }),
    ).toEqual([{ id: 'retries', label: 'Retries', value: '2' }]);
    expect(
      formatStationMetricCells({
        arrivals: null,
        departures: null,
        retries: null,
        waitingShare: null,
      }),
    ).toEqual([]);
  });

  test('formats machine / system / address location', () => {
    expect(
      formatLocation({
        machineId: 'machine:orion',
        machineName: 'Orion-Host',
        systemName: 'Nebula',
        address: 't4',
      }),
    ).toBe('Orion-Host / Nebula / t4');
  });
});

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

describe('formatPauseBanner', () => {
  test('returns plain LINE PAUSED with no invented reason when reason is null or blank', () => {
    expect(formatPauseBanner(null)).toBe('⏸ LINE PAUSED');
    expect(formatPauseBanner('')).toBe('⏸ LINE PAUSED');
    expect(formatPauseBanner('   ')).toBe('⏸ LINE PAUSED');
  });

  test('appends trimmed reason when supplied', () => {
    expect(formatPauseBanner('  Deploy freeze  ')).toBe('⏸ LINE PAUSED · Deploy freeze');
  });
});

describe('formatPresenceNote', () => {
  test('returns null when board and blueprint match', () => {
    expect(formatPresenceNote('board-and-blueprint')).toBeNull();
  });

  test('returns station glossary notes for board-only and blueprint-only', () => {
    const boardOnly = formatPresenceNote('board-only');
    expect(boardOnly).toEqual({
      title: 'UNMATCHED BY BLUEPRINT',
      detail:
        'This station exists on the board but is not defined in the current blueprint. Its role is unknown, so no discrepancy checks are applied.',
    });

    const blueprintOnly = formatPresenceNote('blueprint-only');
    expect(blueprintOnly).toEqual({
      title: 'UNAVAILABLE ON BOARD',
      detail: 'This station is defined in the blueprint but has no matching column on the board.',
    });
  });
});

describe('messageLine', () => {
  test('returns trimmed message or fallback when null or blank', () => {
    expect(messageLine('Building release package', 'No status reported')).toBe(
      'Building release package',
    );
    expect(messageLine('  Approve file write?  ', 'No message reported')).toBe(
      'Approve file write?',
    );
    expect(messageLine(null, 'No status reported')).toBe('No status reported');
    expect(messageLine('', 'No status reported')).toBe('No status reported');
    expect(messageLine('   \t\n ', 'No message reported')).toBe('No message reported');
  });
});

describe('Polish P1: formatPathBasename, pathCharBudget, and formatPathEnd', () => {
  test('formatPathBasename returns final directory component or null when absent', () => {
    expect(formatPathBasename('/home/me/workspace/organization/service-alpha')).toBe(
      'service-alpha',
    );
    expect(formatPathBasename('/home/me/workspace/organization/service-beta/')).toBe(
      'service-beta',
    );
    expect(formatPathBasename('  /work/alpha  ')).toBe('alpha');
    expect(formatPathBasename('C:\\work\\repo-gamma\\')).toBe('repo-gamma');
    expect(formatPathBasename('solo-dir')).toBe('solo-dir');
    expect(formatPathBasename('/')).toBe('/');
    expect(formatPathBasename('\\')).toBe('\\');
    expect(formatPathBasename(null)).toBeNull();
    expect(formatPathBasename(undefined)).toBeNull();
    expect(formatPathBasename('')).toBeNull();
    expect(formatPathBasename('   ')).toBeNull();
  });

  test('pathCharBudget derives a safe character budget from column pixel width and font size', () => {
    // Compact 650 dock column text area (117px at 11.5px font) -> 14 chars so .truncate() never clips the end
    expect(pathCharBudget(117, 11.5)).toBe(14);
    // Wide 1600 dock column text area (415px at 11.5px font) -> 51 chars
    expect(pathCharBudget(415, 11.5)).toBe(51);
    // Inspector Directory value area (251px at 12px font) -> 29 chars
    expect(pathCharBudget(251, 12)).toBe(29);
    // Galaxy system card (242px at 12px font) -> 28 chars
    expect(pathCharBudget(242, 12)).toBe(28);
    // Working directories narrowest 244px card (222px text area at 13px font) -> 24 chars
    expect(pathCharBudget(222, 13)).toBe(24);
    // Very narrow or invalid widths clamp safely
    expect(pathCharBudget(20, 12)).toBe(8);
    expect(pathCharBudget(Number.NaN, 12)).toBe(12);
    expect(pathCharBudget(200, 0)).toBe(12);
  });

  test('formatPathEnd keeps short paths intact and keeps the trailing end when shortening long paths', () => {
    expect(formatPathEnd('/work/alpha')).toBe('/work/alpha');
    expect(formatPathEnd('/home/me/workspace/organization/service-alpha')).toBe(
      '…/organization/service-alpha',
    );
    expect(formatPathEnd('/home/me/workspace/organization/service-beta/')).toBe(
      '…/organization/service-beta',
    );
    expect(formatPathEnd('C:\\work\\workspace\\organization\\service-alpha')).toBe(
      '…\\organization\\service-alpha',
    );
    // Codex 650 compact dock repro: R:\Projects\...\review-ledger-build-2026 at 14-char budget keeps the distinguishing end
    expect(
      formatPathEnd('R:\\Projects\\Navigation\\shared\\worktrees\\review-ledger-build-2026', 14),
    ).toBe('…er-build-2026');
    // Single final segment longer than maxChars keeps the distinguishing tail
    const longTail = formatPathEnd('/work/extremely-long-repository-directory-name-alpha', 24);
    expect(longTail).toBe('…ry-directory-name-alpha');
    expect(longTail?.length).toBe(24);
    // Exact boundary: 32-char path stays untouched; 33-char path keeps its end
    expect(formatPathEnd('/work/dev/org/repo-alpha-0123456', 32)).toBe(
      '/work/dev/org/repo-alpha-0123456',
    );
    expect(formatPathEnd('/work/dev/org/repo-alpha-01234567', 32)).toBe(
      '…/dev/org/repo-alpha-01234567',
    );
    expect(formatPathEnd('/////', 4)).toBe('////');
    expect(formatPathEnd(null)).toBeNull();
    expect(formatPathEnd('   ')).toBeNull();
  });

  test('formatRequestDirectory extracts final component and keeps its end when a single component exceeds row budget', () => {
    expect(formatRequestDirectory('/home/me/workspace/organization/service-alpha/')).toBe(
      'service-alpha',
    );
    const longSingle = '/work/review-project-shared-infrastructure-2026-maintenance-branch-042';
    const shortened = formatRequestDirectory(longSingle);
    expect(shortened).toBe('…ructure-2026-maintenance-branch-042');
    expect(shortened?.length).toBe(36);
    expect(formatRequestDirectory(null)).toBeNull();
    expect(formatRequestDirectory('   ')).toBeNull();
  });
});

describe('formatCountNoun, formatMachineSummary, narrow planet context, and body location rows', () => {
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

  test('formats narrow planet breadcrumb with placed system name and separates host vs placed system in inspector', () => {
    const remotePlanet = {
      machineId: 'machine:vps',
      machineName: 'vps',
      systemName: 'Alpha',
      address: 'vps/t8',
      label: 'Runner',
      role: 'planet' as const,
    };
    const localSystem = {
      machineId: 'machine:local',
      machineName: 'This computer',
      name: 'Alpha',
    };
    const vpsSystem = {
      machineId: 'machine:vps',
      machineName: 'vps',
      name: 'Remote Space',
    };

    expect(formatNarrowPlanetContext(remotePlanet, localSystem)).toBe('Alpha / Runner');
    expect(formatNarrowPlanetContext(remotePlanet, null)).toBe('Alpha / Runner');

    // Cross-machine placement separates Host machine and Placed system
    expect(formatBodyLocationRows(remotePlanet, localSystem)).toEqual([
      { label: 'Host machine', value: 'vps · vps/t8' },
      { label: 'Placed system', value: 'This computer / Alpha' },
    ]);

    // Same-machine placement keeps compact single Location row
    expect(formatBodyLocationRows(remotePlanet, vpsSystem)).toEqual([
      { label: 'Location', value: 'vps / Remote Space / vps/t8' },
    ]);

    // S1: describeBodyLocation & formatLocation always pair placed system with its owning machine
    // and surface host separately only when it differs (never "beta / S")
    const crossHelper = {
      machineId: 'machine:beta',
      machineName: 'beta',
      systemName: 'S',
      address: 'beta/t2',
    };
    const alphaSystem = {
      machineId: 'machine:alpha',
      machineName: 'alpha',
      name: 'S',
    };
    expect(describeBodyLocation(crossHelper, alphaSystem)).toEqual({
      placedMachineName: 'alpha',
      placedSystemName: 'S',
      placedSystemLabel: 'alpha / S',
      separateHostMachine: 'beta',
      inline: 'alpha / S · host: beta · beta/t2',
    });
    expect(formatLocation(crossHelper, alphaSystem)).toBe('alpha / S · host: beta · beta/t2');

    const localBody = {
      machineId: 'machine:alpha',
      machineName: 'alpha',
      systemName: 'S',
      address: 'alpha/t1',
    };
    expect(describeBodyLocation(localBody, alphaSystem)).toEqual({
      placedMachineName: 'alpha',
      placedSystemName: 'S',
      placedSystemLabel: 'alpha / S',
      separateHostMachine: null,
      inline: 'alpha / S / alpha/t1',
    });
    expect(formatLocation(localBody, alphaSystem)).toBe('alpha / S / alpha/t1');
  });
});

describe('formatEventRowTime and formatEventInspectorTime', () => {
  test('formats unreported event timestamps honestly without crashing or inventing a clock', () => {
    expect(formatEventRowTime(null, NOW, 'State since')).toBe('State since: not reported');
    expect(formatEventRowTime(NOW - 5 * MIN, NOW, 'State since')).toBe(
      `State since ${formatClock(NOW - 5 * MIN)} · 5m ago`,
    );

    expect(formatEventInspectorTime(null, NOW, 'Reported state')).toEqual({
      value: 'Not reported',
      muted: true,
      subtitle: 'Reported state · Time not reported',
    });
    expect(formatEventInspectorTime(NOW - 5 * MIN, NOW, 'Reported state')).toEqual({
      value: `${formatClock(NOW - 5 * MIN)} (5m ago)`,
      muted: false,
      subtitle: `Reported state · ${formatClock(NOW - 5 * MIN)}`,
    });
  });
});

describe('planetCardPresentation', () => {
  test('shows agent title with software beneath, never repeats software, and shows modelLine only when model is known (P7)', () => {
    // Live planet with terminal title and unknown model -> omits modelLine on card
    expect(
      planetCardPresentation({
        label: 'release-docs',
        labelKind: 'title',
        title: 'release-docs',
        software: 'claude-code',
        address: 't1',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'release-docs',
      subtitle: 'claude-code · t1',
      modelLine: null,
    });

    // Named/role planet with reported model
    expect(
      planetCardPresentation({
        label: 'Lead Builder',
        labelKind: 'role',
        title: null,
        software: 'Claude Code',
        address: 't2',
        modelName: 'Coder-M',
        modelSource: 'reported',
        modelSizeLabel: '32B active',
      }),
    ).toEqual({
      heading: 'Lead Builder',
      subtitle: 'Claude Code · t2',
      modelLine: 'Coder-M · 32B active',
    });

    // Title identical to software does not repeat software in subtitle; blank modelName still omits modelLine
    expect(
      planetCardPresentation({
        label: 'codex',
        labelKind: 'title',
        title: 'codex',
        software: 'codex',
        address: 't3',
        modelName: '   ',
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'codex',
      subtitle: 't3',
      modelLine: null,
    });

    // Address-only fallback with software uses software once as heading
    expect(
      planetCardPresentation({
        label: 't9',
        labelKind: 'address',
        title: null,
        software: 'codex',
        address: 't9',
        modelName: 'o3',
        modelSource: 'foreground-command',
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'codex',
      subtitle: 't9',
      modelLine: 'o3 (process)',
    });

    // Address-only fallback without title or software
    expect(
      planetCardPresentation({
        label: 't10',
        labelKind: 'address',
        title: null,
        software: null,
        address: 't10',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 't10',
      subtitle: 'planet',
      modelLine: null,
    });
  });

  test('D2: shouldReservePlanetModelSlot reserves model line height across mixed systems and ownership scan, compact when all unknown', () => {
    const known = { modelName: 'Coder-M' };
    const unknown = { modelName: null };
    const blank = { modelName: '   ' };

    // All-unknown system stays compact under non-ownership scans
    expect(shouldReservePlanetModelSlot([unknown, blank], 'activity')).toBe(false);
    expect(shouldReservePlanetModelSlot([], 'activity')).toBe(false);
    expect(shouldReservePlanetModelSlot([unknown], 'attention')).toBe(false);

    // Mixed system (any drawn peer has a known model) reserves height on every card
    expect(shouldReservePlanetModelSlot([unknown, known], 'activity')).toBe(true);
    expect(shouldReservePlanetModelSlot([known, known], 'consumption')).toBe(true);

    // Ownership scan always shows account line on every card
    expect(shouldReservePlanetModelSlot([unknown, blank], 'ownership')).toBe(true);
    expect(shouldReservePlanetModelSlot([], 'ownership')).toBe(true);
  });
});

describe('Review 8 step 5 helper subtree tooltip, attention badges, and working tooltip', () => {
  test('formats planet/moon subtree tooltip with total, direct, and needs-you counts', () => {
    expect(formatHelperSubtreeTooltip(2, 1, 1)).toBe('2 moons total · 1 direct · 1 needs you');
    expect(formatHelperSubtreeTooltip(2, 1, 1, true)).toBe(
      '2 moons total · 1 direct · 1 needs you · Last known',
    );
    expect(formatHelperSubtreeTooltip(3, 1, 2, false)).toBe(
      '3 moons total · 1 direct · 2 need you',
    );
    expect(formatHelperSubtreeTooltip(3, 1, 2, true)).toBe(
      '3 moons total · 1 direct · 2 need you · Last known',
    );
    expect(formatHelperSubtreeTooltip(2, 1, 0)).toBe('2 moons total · 1 direct');
    expect(formatHelperSubtreeTooltip(1, 1, 0)).toBe('1 moon total · 1 direct');
  });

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

describe('Review 8 step 6 wording (M3, M4, M5) and Agents compact location', () => {
  test('formats Unclassified tray heading, card repository for drafts vs non-drafts, and agreeing needs-you count', () => {
    // M3: Unclassified tray heading
    expect(formatUnclassifiedTrayHeading(1)).toBe('Unclassified · 1 card with no matching station');
    expect(formatUnclassifiedTrayHeading(5)).toBe(
      'Unclassified · 5 cards with no matching station',
    );

    // M4: Draft has no repository; missing non-draft is Not reported
    expect(formatCardRepository({ itemType: 'draft', repository: null })).toBe('No repository');
    expect(formatCardRepository({ itemType: 'draft', repository: '   ' })).toBe('No repository');
    expect(formatCardRepository({ itemType: 'issue', repository: null })).toBe('Not reported');
    expect(formatCardRepository({ itemType: 'pull-request', repository: null })).toBe(
      'Not reported',
    );
    expect(formatCardRepository({ itemType: 'redacted', repository: null })).toBe('Not reported');
    expect(formatCardRepository({ itemType: 'issue', repository: 'acme/app' })).toBe('acme/app');

    // M5: Agreeing needs-you count
    expect(formatNeedsYouCount(0)).toBe('0 need you');
    expect(formatNeedsYouCount(1)).toBe('1 needs you');
    expect(formatNeedsYouCount(2)).toBe('2 need you');
  });

  test('formats Agents compact location with host first for cross-host rows and address first for local rows', () => {
    const crossLoc = describeBodyLocation(
      {
        machineId: 'machine:ash',
        machineName: 'Ash',
        systemName: 'Group 0',
        address: 'Ash/t3',
      },
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        name: 'Group 0',
      },
    );
    expect(formatAgentCompactLocation('Ash/t3', crossLoc)).toBe(
      'Host Ash · This computer / Group 0',
    );
    expect(crossLoc.inline).toBe('This computer / Group 0 · host: Ash · Ash/t3');

    const localLoc = describeBodyLocation(
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        systemName: 'Alpha',
        address: 't1',
      },
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        name: 'Alpha',
      },
    );
    expect(formatAgentCompactLocation('t1', localLoc)).toBe('t1 · This computer / Alpha');
    expect(localLoc.inline).toBe('This computer / Alpha / t1');
  });
});

describe('Review 9 step 1: cleanPreviewBold and view-text selectors (requests, inspectors, events verbatim)', () => {
  test('cleanPreviewBold strips only word-boundary bold markers and leaves globs, quotes, backticks, headings, and unpaired markers untouched', () => {
    // MF1 glob sentences stay verbatim
    expect(cleanPreviewBold('Approve write to src/**/index.ts and src/**/types.ts?')).toBe(
      'Approve write to src/**/index.ts and src/**/types.ts?',
    );
    expect(cleanPreviewBold('Checking src/**/*.ts and tests/**/*.ts')).toBe(
      'Checking src/**/*.ts and tests/**/*.ts',
    );
    expect(cleanPreviewBold('see **/foo/** and bar')).toBe('see **/foo/** and bar');
    expect(cleanPreviewBold('path C:\\**\\x and D:\\**\\y')).toBe('path C:\\**\\x and D:\\**\\y');
    expect(cleanPreviewBold('**foo/** bar')).toBe('**foo/** bar');
    expect(cleanPreviewBold('**foo\\** bar')).toBe('**foo\\** bar');

    // Quoted bold stays verbatim
    expect(cleanPreviewBold('grep -r "**TODO**" .')).toBe('grep -r "**TODO**" .');
    expect(cleanPreviewBold('"**TODO**"')).toBe('"**TODO**"');

    // Glob followed by real word-boundary bold cleans ONLY the real bold
    expect(cleanPreviewBold('write src/**/*.ts **now**')).toBe('write src/**/*.ts now');

    // Real word-boundary bold (including accented letters and closing punctuation)
    expect(cleanPreviewBold('**Guard false positives.** When')).toBe('Guard false positives. When');
    expect(cleanPreviewBold('**Élan** and **123**')).toBe('Élan and 123');
    for (const punct of ['.', ',', ';', ':', '!', '?', ')', ']']) {
      expect(cleanPreviewBold(`Run **ok**${punct} next`)).toBe(`Run ok${punct} next`);
    }

    // No backtick rule, no heading rule
    expect(cleanPreviewBold('`bun run gate` passed')).toBe('`bun run gate` passed');
    expect(cleanPreviewBold('# of failing tests: 3')).toBe('# of failing tests: 3');
    expect(cleanPreviewBold('## Heading stays')).toBe('## Heading stays');

    // Unpaired, whitespace-flanked (including tab/CR/LF), asterisk-containing, and intraword cases stay untouched
    expect(cleanPreviewBold('a ** b')).toBe('a ** b');
    expect(cleanPreviewBold('**a ** b')).toBe('**a ** b');
    expect(cleanPreviewBold('**a\t** b')).toBe('**a\t** b');
    expect(cleanPreviewBold('**a\n** b')).toBe('**a\n** b');
    expect(cleanPreviewBold('**a\r** b')).toBe('**a\r** b');
    expect(cleanPreviewBold('** x**')).toBe('** x**');
    expect(cleanPreviewBold('**\nx**')).toBe('**\nx**');
    expect(cleanPreviewBold('line1\n**bold**\nnext')).toBe('line1\nbold\nnext');
    expect(cleanPreviewBold('col1\t**bold**\r\nnext')).toBe('col1\tbold\r\nnext');
    expect(cleanPreviewBold('**a * b**')).toBe('**a * b**');
    expect(cleanPreviewBold('**a *** b**')).toBe('**a *** b**');
    expect(cleanPreviewBold('***triple***')).toBe('***triple***');
    expect(cleanPreviewBold('2**3**4')).toBe('2**3**4');
    expect(cleanPreviewBold('x**y** z')).toBe('x**y** z');
    expect(cleanPreviewBold('x **y**z')).toBe('x **y**z');
    expect(cleanPreviewBold('snake_case_name')).toBe('snake_case_name');
    expect(cleanPreviewBold('2*3 and *italic* and _under_')).toBe('2*3 and *italic* and _under_');
    expect(cleanPreviewBold('')).toBe('');

    // M4: an earlier invalid opener does not disable cleaning of a later valid bold span
    expect(cleanPreviewBold('**a ** b **real bold**')).toBe('**a ** b real bold');

    // Idempotent
    const sample = '**Guard false positives.** Checking src/**/*.ts **now** and `bun test`';
    expect(cleanPreviewBold(cleanPreviewBold(sample))).toBe(cleanPreviewBold(sample));
  });

  test('cleanPreviewBold stays linear on 100,000 repeated unclosed bold openers (under 1s)', () => {
    const pathological = '**a '.repeat(100_000);
    const start = performance.now();
    const cleaned = cleanPreviewBold(pathological);
    const elapsedMs = performance.now() - start;
    expect(cleaned).toBe(pathological);
    expect(elapsedMs).toBeLessThan(1_000);
  });

  test('requests, inspector messages, and event title/detail always stay verbatim; only compact non-request previews clean bold', () => {
    const rawRequest =
      '**Approve** write to `src/**/index.ts` and src/**/types.ts? # of failing tests: 3';

    // formatReportedRequest & messageLine (inspectors + Needs you): 100% verbatim
    expect(formatReportedRequest(rawRequest)).toEqual({ text: rawRequest, known: true });
    expect(formatReportedRequest(null)).toEqual({ text: 'No message reported', known: false });
    expect(messageLine(rawRequest, 'No status')).toBe(rawRequest);
    expect(messageLine('**Guard false positives.** When', 'No status')).toBe(
      '**Guard false positives.** When',
    );

    // Planet card task (P7 / D2): blockedRequest verbatim; non-request currentTask/lastAction cleans bold only;
    // blank waiting planet uses shared 'No message reported' (quiet); non-waiting uses 'No task reported' (quiet)
    expect(NO_MESSAGE_REPORTED).toBe('No message reported');
    expect(NO_TASK_REPORTED).toBe('No task reported');
    expect(isWaitingOnPerson({ status: 'blocked' })).toBe(true);
    expect(isWaitingOnPerson({ status: 'working' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'idle' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'done' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'error' })).toBe(false);
    expect(isWaitingOnPerson({ status: 'unknown' })).toBe(false);

    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: rawRequest,
        currentTask: '**Ignored while blocked**',
        lastAction: null,
      }),
    ).toEqual({ text: rawRequest, quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: '**Guard false positives.** Run `bun run gate` on src/**/*.ts',
        lastAction: null,
      }),
    ).toEqual({
      text: 'Guard false positives. Run `bun run gate` on src/**/*.ts',
      quiet: false,
    });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: null,
        lastAction: '**Finished** check',
      }),
    ).toEqual({ text: 'Finished check', quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: '   ',
        lastAction: '**Fallback** action',
      }),
    ).toEqual({ text: 'Fallback action', quiet: false });
    expect(
      formatPlanetCardTask({
        status: 'working',
        blockedRequest: null,
        currentTask: null,
        lastAction: null,
      }),
    ).toEqual({ text: 'No task reported', quiet: true });
    expect(
      formatPlanetCardTask({
        status: 'idle',
        blockedRequest: '  ',
        currentTask: '',
        lastAction: ' \t ',
      }),
    ).toEqual({ text: 'No task reported', quiet: true });
    // D2: Waiting on a person with request, task, and lastAction all blank reads 'No message reported' (quiet)
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: null,
        currentTask: null,
        lastAction: null,
      }),
    ).toEqual({ text: 'No message reported', quiet: true });
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: '  ',
        currentTask: '',
        lastAction: ' ',
      }),
    ).toEqual({ text: 'No message reported', quiet: true });
    // Blocked planet with blank request but non-blank currentTask still shows the reported task
    expect(
      formatPlanetCardTask({
        status: 'blocked',
        blockedRequest: null,
        currentTask: 'Waiting on **review**',
        lastAction: null,
      }),
    ).toEqual({ text: 'Waiting on review', quiet: false });

    // Agents "now" cell: blockedRequest and title verbatim; non-request currentTask cleans bold only
    expect(
      formatAgentNowCell({
        status: 'blocked',
        blockedKind: 'permission',
        blockedRequest: rawRequest,
        currentTask: null,
        title: null,
      }),
    ).toEqual({ text: `[permission] ${rawRequest}`, muted: false });
    expect(
      formatAgentNowCell({
        status: 'working',
        blockedKind: null,
        blockedRequest: null,
        currentTask: '**Guard false positives.** When',
        title: null,
      }),
    ).toEqual({ text: 'Guard false positives. When', muted: false });
    expect(
      formatAgentNowCell({
        status: 'idle',
        blockedKind: null,
        blockedRequest: null,
        currentTask: null,
        title: '**Lead** # 2 reviewer',
      }),
    ).toEqual({ text: 'Title: **Lead** # 2 reviewer', muted: true });

    // MF2: Event title and detail come back verbatim (never cleaned)
    expect(
      formatEventDisplay({
        title: 'Fix `auth` in src/**/a.ts and src/**/b.ts **Lead**',
        detail: 'This computer / `api` **v2** / t1',
      }),
    ).toEqual({
      title: 'Fix `auth` in src/**/a.ts and src/**/b.ts **Lead**',
      detail: 'This computer / `api` **v2** / t1',
    });
    expect(
      formatEventDisplay({
        title: '# 2 reviewer',
        detail: 'This computer / Alpha / t2',
      }),
    ).toEqual({
      title: '# 2 reviewer',
      detail: 'This computer / Alpha / t2',
    });
  });

  test('Polish P5: formatShortTerminalId and formatEventRowHeader put short terminal id beside state on compact rows with verbatim title tooltip', () => {
    expect(EVENTS_COMPACT_BREAKPOINT_W).toBe(900);
    expect(formatShortTerminalId('t6')).toBe('t6');
    expect(formatShortTerminalId('t6qd')).toBe('t6qd');
    expect(formatShortTerminalId('ash/t3')).toBe('t3');
    expect(formatShortTerminalId('  long-workstation-07/t14  ')).toBe('t14');
    expect(formatShortTerminalId('machine/')).toBe('machine/');
    expect(formatShortTerminalId(null)).toBeNull();
    expect(formatShortTerminalId(undefined)).toBeNull();
    expect(formatShortTerminalId('')).toBeNull();
    expect(formatShortTerminalId('   ')).toBeNull();

    const sharedEv = {
      title: 'Shared clipped prefix: **review** src/**/a.ts',
      detail: 'This computer / Alpha / ash/t3',
    };

    // Compact row with remote address -> short terminal id 't3', verbatim title & tooltip
    expect(formatEventRowHeader(sharedEv, 'ash/t3', true)).toEqual({
      shortTerminalId: 't3',
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Compact row with local address -> short terminal id 't6qd'
    expect(formatEventRowHeader(sharedEv, 't6qd', true)).toEqual({
      shortTerminalId: 't6qd',
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Wide row omits shortTerminalId while keeping verbatim title & tooltip
    expect(formatEventRowHeader(sharedEv, 'ash/t3', false)).toEqual({
      shortTerminalId: null,
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });

    // Missing body address or address-only title omits duplicate shortTerminalId
    expect(formatEventRowHeader(sharedEv, null, true)).toEqual({
      shortTerminalId: null,
      title: sharedEv.title,
      titleTooltip: sharedEv.title,
    });
    expect(formatEventRowHeader({ title: 't6', detail: 'loc' }, 't6', true)).toEqual({
      shortTerminalId: null,
      title: 't6',
      titleTooltip: 't6',
    });
    expect(formatEventRowHeader({ title: 'ash/t3', detail: 'loc' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 'ash/t3',
      titleTooltip: 'ash/t3',
    });
    // Remote address whose title is already the bare short id (case-insensitive) omits duplicate chip
    expect(formatEventRowHeader({ title: 't3', detail: 'loc' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 't3',
      titleTooltip: 't3',
    });
    expect(formatEventRowHeader({ title: 'T3', detail: 'loc' }, 'ash/t3', true)).toEqual({
      shortTerminalId: null,
      title: 'T3',
      titleTooltip: 'T3',
    });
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
