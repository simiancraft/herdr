import { describe, expect, test } from 'bun:test';
import { ICONS } from '../../../../src/mods/simian-space/model/assets.ts';
import {
  callSign,
  callsPerson,
  EVENT_KIND_PRESENTATION,
  FACTORY_KIND_ORDER,
  factoryCardTone,
  ISSUE_KIND_PRESENTATION,
  issueKindWords,
  KIND_SOURCE_LABEL,
  LINE_STATE_PRESENTATION,
  planetDiameter,
  SCAN_MODES,
  STATUS_PRESENTATION,
  TRACKER_STATE_LABEL,
  viewTitleFor,
} from '../../../../src/mods/simian-space/model/presentation.ts';
import type {
  AgentStatus,
  Card,
  Factory,
  IssueKind,
  SizeBand,
  TimelineEvent,
  TopTab,
  UniverseScale,
} from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();

const { toneColor, toneFillColor, uiTokens } = await importMod<{
  toneColor: (t: Record<string, string>, tone: string) => string;
  toneFillColor: (t: Record<string, string>, tone: string) => string;
  uiTokens: () => Record<string, string>;
}>('ui/tokens.ts');

describe('model/presentation', () => {
  test('planetDiameter maps every SizeBand to its pixel diameter', () => {
    const cases: [SizeBand, number][] = [
      ['small', 74],
      ['medium', 92],
      ['large', 112],
      ['unknown', 88],
    ];
    for (const [band, expected] of cases) {
      expect(planetDiameter(band)).toBe(expected);
    }
  });

  test('STATUS_PRESENTATION covers every AgentStatus with its icon, label, and concrete token colors', () => {
    const t = uiTokens();
    const cases: [AgentStatus, string | null, string, string | undefined, string | undefined][] = [
      ['working', ICONS.working, 'Working', t.working, t.workingFill],
      ['blocked', ICONS.attention, 'Needs you', t.blocked, t.blockedFill],
      ['done', ICONS.finished, 'Finished', t.done, t.doneFill],
      ['idle', ICONS.idle, 'Idle', t.idle, t.cardBg],
      ['error', ICONS.failed, 'Failed', t.error, t.errorFill],
      ['unknown', null, 'Unknown', t.textDim, t.cardBg],
    ];
    for (const [status, icon, label, expectedColor, expectedFill] of cases) {
      const meta = STATUS_PRESENTATION[status];
      expect(meta.icon).toBe(icon);
      expect(meta.label).toBe(label);
      expect(toneColor(t, meta.tone)).toBe(expectedColor ?? '');
      expect(toneFillColor(t, meta.fillTone)).toBe(expectedFill ?? '');
    }
  });

  test('a filled disc means there is something for the person; a line runs by itself', () => {
    const cases: [AgentStatus, boolean | null, string | null, boolean][] = [
      ['blocked', null, ICONS.attention, false],
      ['error', null, ICONS.failed, false],
      ['done', true, ICONS.finished, true],
    ];
    for (const [status, unreadCompletion, icon, quiet] of cases)
      expect(callSign({ status, unreadCompletion })).toEqual({ icon: icon ?? '', quiet });
    for (const [status, unreadCompletion] of [
      ['done', false],
      ['done', null], // nobody reported whether the result was seen, so nothing is claimed
      ['working', true],
      ['idle', null],
      ['unknown', true],
    ] as const) {
      expect(callsPerson({ status, unreadCompletion })).toBe(false);
      expect(callSign({ status, unreadCompletion })).toBeUndefined();
    }
  });

  test('FACTORY_KIND_ORDER lists every IssueKind once and ISSUE_KIND_PRESENTATION resolves to token colors', () => {
    const t = uiTokens();
    expect(FACTORY_KIND_ORDER).toEqual(['feature', 'fix', 'test', 'refactor', 'docs', 'unknown']);
    const expected: Record<IssueKind, [string | null, string, string | undefined]> = {
      feature: ['kind-feature', 'Feature', t.link],
      fix: ['kind-fix', 'Fix', t.working],
      test: ['kind-test', 'Test', t.done],
      refactor: ['kind-refactor', 'Refactor', t.kindRefactor],
      docs: ['kind-docs', 'Docs', t.textMuted],
      unknown: [null, 'Unknown', t.textDim],
    };
    for (const kind of FACTORY_KIND_ORDER) {
      const meta = ISSUE_KIND_PRESENTATION[kind];
      const [icon, label, color] = expected[kind];
      expect(meta.icon).toBe(icon === null ? null : `mods/simian-space/${icon}.svg`);
      expect(issueKindWords(kind)).toBe(kind === 'unknown' ? 'Kind unknown' : label);
      expect(meta.label).toBe(label);
      expect(toneColor(t, meta.tone)).toBe(color ?? '');
    }
  });

  test('factoryCardTone applies discrepancy > flag > family > kind precedence', () => {
    const t = uiTokens();
    const base: Pick<Card, 'kind' | 'discrepancy' | 'flag'> = {
      kind: 'feature',
      discrepancy: null,
      flag: null,
    };

    expect(factoryCardTone(base, false)).toBe('link');
    expect(toneColor(t, factoryCardTone(base, false))).toBe(t.link ?? '');

    expect(factoryCardTone(base, true)).toBe('family');
    expect(toneColor(t, factoryCardTone(base, true))).toBe(t.familyHighlight ?? '');

    expect(factoryCardTone({ ...base, flag: 'decision' }, true)).toBe('cardFlag');
    expect(toneColor(t, factoryCardTone({ ...base, flag: 'decision' }, true))).toBe(
      t.cardFlag ?? '',
    );

    expect(
      factoryCardTone({ ...base, flag: 'decision', discrepancy: 'Closed while in Work' }, true),
    ).toBe('discrepancy');
    expect(
      toneColor(
        t,
        factoryCardTone({ ...base, flag: 'decision', discrepancy: 'Closed while in Work' }, true),
      ),
    ).toBe(t.discrepancy ?? '');
  });

  test('EVENT_KIND_PRESENTATION and LINE_STATE_PRESENTATION resolve every variant to labels and token colors', () => {
    const t = uiTokens();
    const eventCases: [TimelineEvent['kind'], string, string | undefined][] = [
      ['attention', 'NEEDS YOU', t.blocked],
      ['completion', 'COMPLETION', t.done],
      ['exchange', 'EXCHANGE', t.link],
      ['transition', 'TRANSITION', t.textMuted],
      ['gap', 'GAP', t.error],
    ];
    for (const [kind, label, color] of eventCases) {
      const meta = EVENT_KIND_PRESENTATION[kind];
      expect(meta.label).toBe(label);
      expect(toneColor(t, meta.tone)).toBe(color ?? '');
    }

    const lineCases: [Factory['lineState'], string, string | undefined][] = [
      ['active', 'ACTIVE', t.working],
      ['finishing', 'FINISHING', t.done],
      ['paused', 'PAUSED', t.paused],
      ['unknown', 'UNKNOWN', t.textMuted],
    ];
    for (const [state, label, color] of lineCases) {
      const meta = LINE_STATE_PRESENTATION[state];
      expect(meta.label).toBe(label);
      expect(toneColor(t, meta.tone)).toBe(color ?? '');
    }
  });

  test('SCAN_MODES, TRACKER_STATE_LABEL, KIND_SOURCE_LABEL, and viewTitleFor provide complete display labels', () => {
    expect(SCAN_MODES.map((m) => m.id)).toEqual([
      'activity',
      'attention',
      'communication',
      'consumption',
      'context',
      'ownership',
    ]);
    for (const mode of SCAN_MODES) {
      expect(mode.label.length).toBeGreaterThan(0);
      expect(mode.legend.length).toBeGreaterThan(0);
    }

    expect(TRACKER_STATE_LABEL).toEqual({
      open: 'Open',
      closed: 'Closed',
      unknown: 'Unknown',
    });

    expect(KIND_SOURCE_LABEL).toEqual({
      'issue-type': 'issue type',
      label: 'label',
      'title-prefix': 'title prefix',
    });

    const titleCases: [TopTab, UniverseScale, string][] = [
      ['universe', 'all', 'UNIVERSE'],
      ['universe', 'galaxy', 'GALAXY'],
      ['universe', 'system', 'SYSTEM'],
      ['universe', 'planet', 'PLANET'],
      ['factories', 'all', 'FACTORY'],
      ['agents', 'system', 'AGENTS'],
      ['events', 'planet', 'EVENTS'],
      ['settings', 'all', 'SETTINGS'],
    ];
    for (const [tab, scale, expected] of titleCases) {
      expect(viewTitleFor(tab, scale)).toBe(expected);
    }
  });
});
