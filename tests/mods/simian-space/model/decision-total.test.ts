import { describe, expect, test } from 'bun:test';
import { decisionTotal } from '../../../../src/mods/simian-space/model/factory/totals.ts';
import type { Factory } from '../../../../src/mods/simian-space/model/types.ts';

const CARD = {} as Factory['cards'][number];

function emptyFactory(overrides: Partial<Factory> = {}): Factory {
  return {
    id: 'factory-a',
    name: 'Factory A',
    repository: 'simian/factory-a',
    boardLabel: 'Simian Board',
    blueprintVersion: 'v1',
    blueprintMismatchNote: null,
    sourceLabel: 'GitHub',
    refreshedAtMs: 0,
    boardUpdatedAtMs: null,
    staleError: null,
    lineState: 'unknown',
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases: [],
    stations: [],
    cards: [],
    unclassifiedCardIds: [],
    decisionCount: 0,
    discrepancyCount: 0,
    ...overrides,
  };
}

describe('decisionTotal', () => {
  test('uses the current factory and ignores unread ones', () => {
    const current = emptyFactory({ id: 'factory-b', decisionCount: 4 });
    expect(
      decisionTotal(
        [
          emptyFactory({ id: 'factory-a', decisionCount: 9, summary: null }),
          current,
          emptyFactory({ id: 'factory-c', decisionCount: 2 }),
        ],
        current,
      ),
    ).toEqual({ count: 4, unread: 0 });
  });

  test('sums every factory when none is current', () => {
    expect(
      decisionTotal(
        [
          emptyFactory({ id: 'factory-a', decisionCount: 3 }),
          emptyFactory({ id: 'factory-b', decisionCount: 5 }),
          emptyFactory({ id: 'factory-c', decisionCount: 4 }),
        ],
        null,
      ),
    ).toEqual({ count: 12, unread: 0 });
  });

  test('counts only summary-less factories without cards as unread', () => {
    expect(
      decisionTotal(
        [
          emptyFactory({ id: 'factory-a', decisionCount: 2, summary: null }),
          emptyFactory({
            id: 'factory-b',
            decisionCount: 1,
            summary: null,
            cards: [CARD],
          }),
          emptyFactory({ id: 'factory-c', decisionCount: 1 }),
        ],
        null,
      ),
    ).toEqual({ count: 4, unread: 1 });
  });

  test('is zero without factories', () => {
    expect(decisionTotal([], null)).toEqual({ count: 0, unread: 0 });
  });
});
