import { describe, expect, test } from 'bun:test';
import { BURNDOWN_BLUEPRINT } from '../../../../../src/mods/simian-space/model/blueprint.data.ts';
import {
  hasReportedContext,
  summarizeBodyMeasurements,
} from '../../../../../src/mods/simian-space/model/format/agent.ts';
import {
  formatExitCondition,
  formatExitConditionTooltip,
  formatOldestPlacement,
  formatPauseBanner,
  formatPeoplePhase,
  formatPresenceNote,
  formatStationInspectorSubtitle,
  formatStationMetricCells,
  formatStationQueueSummary,
  summarizeStationMetrics,
} from '../../../../../src/mods/simian-space/model/format/station.ts';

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
        modelSizeLabel: '200k ctx',
        rates: { writtenPerMin: 2520, readPerMin: null, readCachedPerMin: null, rateCovered: true },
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

    // Compact side-by-side station metric cells use 'Arrivals / exits' (never 'Flow (arr / exit)')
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

describe('formatStationQueueSummary', () => {
  test('reports zero family matches explicitly when a family is active and no shown rows match', () => {
    expect(
      formatStationQueueSummary({ shown: 10, total: 10, familyActive: true, familyMatches: 0 }),
    ).toBe('0 family matches · 10 shown');
    expect(
      formatStationQueueSummary({ shown: 4, total: 10, familyActive: true, familyMatches: 0 }),
    ).toBe('0 family matches · 4 of 10 shown');
  });

  test('keeps normal shown-of-total wording when no family is active or matches exist', () => {
    expect(
      formatStationQueueSummary({ shown: 10, total: 10, familyActive: false, familyMatches: 0 }),
    ).toBe('10 of 10 shown');
    expect(
      formatStationQueueSummary({ shown: 10, total: 10, familyActive: true, familyMatches: 2 }),
    ).toBe('10 of 10 shown');
    expect(
      formatStationQueueSummary({ shown: 4, total: 10, familyActive: true, familyMatches: 1 }),
    ).toBe('4 of 10 shown');
  });
});

describe('formatExitCondition', () => {
  test('humanizes known blueprint events and compound guard expressions', () => {
    expect(formatExitCondition('CODED')).toBe('Coded');
    expect(formatExitCondition('PROOF_ONLY')).toBe('Proof only');
    expect(formatExitCondition('AGENT_FAILED')).toBe('Agent failed');
    expect(formatExitCondition('FINGERPRINT_CHANGED (lineActive)')).toBe(
      'Fingerprint changed · line active',
    );
    expect(formatExitCondition('ALL_CHILDREN_CLOSED (lineActive)')).toBe(
      'All children closed · line active',
    );
    expect(formatExitCondition('CHECKS (checksGreen and behindBase)')).toBe(
      'Checks · checks green and behind base',
    );
    expect(
      formatExitCondition(
        'TRIAGED (decisionRetry and redrivesUnderCap and prExists and behindBase)',
      ),
    ).toBe('Triaged · retry, redrives under cap, PR exists, behind base');
    expect(
      formatExitCondition(
        'KNIFE_VERDICT (verdictIndivisible or verdictSmallEnough or verdictNothingLeft)',
      ),
    ).toBe('Knife verdict · indivisible or small enough or nothing left');
    // Proposal/bypass close guards never claim an unconfirmed closure already happened
    expect(formatExitCondition('APPRAISED (verdictIsClose and closesUnconfirmed)')).toBe(
      'Appraised · close verdict and no confirmation required',
    );
    expect(formatExitCondition('DISPUTED (closeByAppraiser and firstDisputedClose)')).toBe(
      'Disputed · appraiser proposed closure and first disputed close',
    );
    expect(
      formatExitCondition('AGENT_FAILED (closeByWorker and attemptsUnderCap and noOpenPr)'),
    ).toBe('Agent failed · worker proposed closure, attempts under cap, no open PR');
  });

  test('never invents wording: unknown codes and already-human strings stay verbatim', () => {
    expect(formatExitCondition('UNMAPPED_EVENT')).toBe('UNMAPPED_EVENT');
    expect(formatExitCondition('UNMAPPED_EVENT (lineActive)')).toBe('UNMAPPED_EVENT (lineActive)');
    expect(formatExitCondition('APPRAISED (unmappedGuard)')).toBe('APPRAISED (unmappedGuard)');
    expect(formatExitCondition('APPRAISED (verdictIsClose and unmappedGuard)')).toBe(
      'APPRAISED (verdictIsClose and unmappedGuard)',
    );
    expect(formatExitCondition('Cut confirmed')).toBe('Cut confirmed');
    expect(formatExitCondition('')).toBe('');
  });

  test('Object.prototype property names return unchanged strings for both event and guard positions', () => {
    const prototypeNames = [
      'constructor',
      '__proto__',
      'toString',
      'valueOf',
      'hasOwnProperty',
    ] as const;

    for (const word of prototypeNames) {
      const asEvent = formatExitCondition(word);
      expect(typeof asEvent).toBe('string');
      expect(asEvent).toBe(word);

      const asEventWithGuard = `${word} (lineActive)`;
      expect(formatExitCondition(asEventWithGuard)).toBe(asEventWithGuard);

      const asGuard = `MERGED (${word})`;
      expect(formatExitCondition(asGuard)).toBe(asGuard);

      const asCompoundGuard = `APPRAISED (verdictIsClose and ${word})`;
      expect(formatExitCondition(asCompoundGuard)).toBe(asCompoundGuard);
    }
  });

  test('humanizes every BURNDOWN_BLUEPRINT edge and keeps same-destination exits distinct', () => {
    const byFromTo = new Map<string, Set<string>>();
    const rawCountByFromTo = new Map<string, number>();

    for (const edge of BURNDOWN_BLUEPRINT.edges) {
      const raw =
        edge.guard !== null && edge.guard.length > 0 ? `${edge.event} (${edge.guard})` : edge.event;
      const formatted = formatExitCondition(raw);
      expect(formatted, raw).not.toBe(raw);
      expect(formatted, raw).not.toMatch(/[A-Z]{2,}_[A-Z]{2,}/);

      const key = `${edge.from}->${edge.to}`;
      rawCountByFromTo.set(key, (rawCountByFromTo.get(key) ?? 0) + 1);
      const seen = byFromTo.get(key) ?? new Set<string>();
      seen.add(formatted);
      byFromTo.set(key, seen);
    }

    for (const [key, total] of rawCountByFromTo) {
      if (total > 1) {
        expect(byFromTo.get(key)?.size, `distinct humanized labels for ${key}`).toBe(total);
      }
    }
  });

  test('formatExitConditionTooltip puts full wording before raw expression and avoids duplicating unknown expressions', () => {
    expect(formatExitConditionTooltip('APPRAISED (verdictIsClose and closesUnconfirmed)')).toBe(
      'Appraised · close verdict and no confirmation required\nAPPRAISED (verdictIsClose and closesUnconfirmed)',
    );
    expect(formatExitConditionTooltip('MERGED')).toBe('Merged\nMERGED');
    expect(formatExitConditionTooltip('CUSTOM_UNKNOWN (rawGuard)')).toBe(
      'CUSTOM_UNKNOWN (rawGuard)',
    );
    expect(formatExitConditionTooltip('')).toBe('');
  });

  test('formatOldestPlacement omits empty queues, formats short age, and shows unknown when timestamp is absent', () => {
    const now = Date.UTC(2026, 4, 10, 12, 0, 0);
    expect(formatOldestPlacement(now - 3 * 86_400_000, 0, now)).toBeNull();
    expect(formatOldestPlacement(null, 0, now)).toBeNull();
    expect(formatOldestPlacement(now - 3 * 86_400_000, 4, now)).toBe('Oldest placement 3d');
    expect(formatOldestPlacement(now - 90 * 60_000, 2, now)).toBe('Oldest placement 1h');
    expect(formatOldestPlacement(null, 2, now)).toBe('Oldest placement unknown');
    expect(formatOldestPlacement(Number.NaN, 1, now)).toBe('Oldest placement unknown');
  });

  test('formatStationInspectorSubtitle leads with card count and oldest placement and puts board name in hover', () => {
    const now = Date.UTC(2026, 4, 10, 12, 0, 0);
    expect(
      formatStationInspectorSubtitle({
        boardName: 'Very Long Factory Board Title',
        cardCount: 10,
        oldestPlacedAtMs: now - 3 * 86_400_000,
        nowMs: now,
        unavailable: false,
      }),
    ).toEqual({
      text: '10 cards · Oldest placement 3d',
      tooltip: 'Very Long Factory Board Title · 10 cards · Oldest placement 3d',
    });

    expect(
      formatStationInspectorSubtitle({
        boardName: 'Very Long Factory Board Title',
        cardCount: 1,
        oldestPlacedAtMs: null,
        nowMs: now,
        unavailable: false,
      }),
    ).toEqual({
      text: '1 card · Oldest placement unknown',
      tooltip: 'Very Long Factory Board Title · 1 card · Oldest placement unknown',
    });

    expect(
      formatStationInspectorSubtitle({
        boardName: 'Very Long Factory Board Title',
        cardCount: 0,
        oldestPlacedAtMs: null,
        nowMs: now,
        unavailable: false,
      }),
    ).toEqual({
      text: '0 cards',
      tooltip: 'Very Long Factory Board Title · 0 cards',
    });

    expect(
      formatStationInspectorSubtitle({
        boardName: 'Very Long Factory Board Title',
        cardCount: 0,
        oldestPlacedAtMs: null,
        nowMs: now,
        unavailable: true,
      }),
    ).toEqual({
      text: 'Unavailable on board',
      tooltip: 'Very Long Factory Board Title · Unavailable on board',
    });
  });
});

test('a phase where people act names its cards, and each number only once', () => {
  expect(formatPeoplePhase(1, 0)).toBe('1 card');
  expect(formatPeoplePhase(7, 0)).toBe('7 cards');
  expect(formatPeoplePhase(5, 5)).toBe('5 to decide');
  expect(formatPeoplePhase(9, 2)).toBe('2 of 9 to decide');
  expect(formatPeoplePhase(7, 0, true)).toBe('7');
  expect(formatPeoplePhase(5, 5, true)).toBe('5');
  expect(formatPeoplePhase(9, 2, true)).toBe('2 of 9');
});
