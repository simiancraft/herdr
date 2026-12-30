import { describe, expect, test } from 'bun:test';
import {
  hasReportedContext,
  summarizeBodyMeasurements,
} from '../../../../src/mods/spaces-plus/model/format/agent.ts';
import { formatUnavailableLine } from '../../../../src/mods/spaces-plus/model/format/fleet.ts';
import {
  formatPauseBanner,
  formatPresenceNote,
  formatStationMetricCells,
  summarizeStationMetrics,
} from '../../../../src/mods/spaces-plus/model/format/station.ts';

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
        'This board status has no blueprint match. Its role is unknown, so discrepancy checks are skipped.',
    });

    const blueprintOnly = formatPresenceNote('blueprint-only');
    expect(blueprintOnly).toEqual({
      title: 'UNAVAILABLE ON BOARD',
      detail: 'This station is defined in the blueprint but has no matching column on the board.',
    });
  });
});

describe('station metrics and unavailable lines', () => {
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
});
