import { describe, expect, test } from 'bun:test';
import { BURNDOWN_BLUEPRINT } from '../../../src/mods/spaces-plus/model/blueprint.data.ts';
import { classifyIssueKind } from '../../../src/mods/spaces-plus/model/kind.ts';
import type { StationRole } from '../../../src/mods/spaces-plus/model/types.ts';

describe('classifyIssueKind', () => {
  describe('native issueType alone', () => {
    test('classifies feature synonyms case-insensitively', () => {
      for (const issueType of ['feature', 'Feature', 'ENHANCEMENT', 'Story', '  epic  ']) {
        expect(classifyIssueKind({ issueType })).toEqual({
          kind: 'feature',
          kindSource: 'issue-type',
          conflict: false,
        });
      }
    });

    test('classifies fix synonyms case-insensitively', () => {
      for (const issueType of ['bug', 'Bug', 'FIX', 'defect', 'Incident', 'regression']) {
        expect(classifyIssueKind({ issueType })).toEqual({
          kind: 'fix',
          kindSource: 'issue-type',
          conflict: false,
        });
      }
    });

    test('classifies test synonyms case-insensitively', () => {
      for (const issueType of ['test', 'Tests', 'TESTING', 'QA']) {
        expect(classifyIssueKind({ issueType })).toEqual({
          kind: 'test',
          kindSource: 'issue-type',
          conflict: false,
        });
      }
    });

    test('classifies refactor synonyms case-insensitively', () => {
      for (const issueType of ['refactor', 'Refactoring', 'cleanup', 'tech-debt', 'Tech Debt']) {
        expect(classifyIssueKind({ issueType })).toEqual({
          kind: 'refactor',
          kindSource: 'issue-type',
          conflict: false,
        });
      }
    });

    test('classifies docs synonyms case-insensitively', () => {
      for (const issueType of ['docs', 'Doc', 'Documentation']) {
        expect(classifyIssueKind({ issueType })).toEqual({
          kind: 'docs',
          kindSource: 'issue-type',
          conflict: false,
        });
      }
    });
  });

  describe('repository labels alone', () => {
    test('classifies bare and prefixed labels across all five kinds', () => {
      const cases: [string[], 'feature' | 'fix' | 'test' | 'refactor' | 'docs'][] = [
        [['feature'], 'feature'],
        [['enhancement'], 'feature'],
        [['kind/feature'], 'feature'],
        [['type:enhancement'], 'feature'],
        [['bug'], 'fix'],
        [['fix'], 'fix'],
        [['type:bug'], 'fix'],
        [['kind/regression'], 'fix'],
        [['type: bug'], 'fix'],
        [['test'], 'test'],
        [['testing'], 'test'],
        [['kind:qa'], 'test'],
        [['refactor'], 'refactor'],
        [['type/tech-debt'], 'refactor'],
        [['docs'], 'docs'],
        [['documentation'], 'docs'],
        [['category:docs'], 'docs'],
      ];

      for (const [labels, expectedKind] of cases) {
        expect(classifyIssueKind({ labels })).toEqual({
          kind: expectedKind,
          kindSource: 'label',
          conflict: false,
        });
      }
    });

    test('ignores unrelated labels and accepts multiple agreeing labels', () => {
      expect(
        classifyIssueKind({
          labels: ['priority:high', 'size:M', 'type:bug', 'regression', 'needs-triage'],
        }),
      ).toEqual({
        kind: 'fix',
        kindSource: 'label',
        conflict: false,
      });
    });

    test('marks conflicting labels as unknown with conflict true', () => {
      expect(classifyIssueKind({ labels: ['bug', 'feature'] })).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });

      expect(classifyIssueKind({ labels: ['type:bug', 'kind/docs'] })).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });
  });

  describe('title prefix alone', () => {
    test('classifies Conventional-style prefixes with optional scope and breaking marker', () => {
      const cases: [string, 'feature' | 'fix' | 'test' | 'refactor' | 'docs'][] = [
        ['feat: add station filter', 'feature'],
        ['feat(ui): highlight epic children', 'feature'],
        ['feature(board)!: replace legacy snapshot format', 'feature'],
        ['fix: guard against missing status timestamp', 'fix'],
        ['fix!: drop unverified station fallback', 'fix'],
        ['FIX(io/github)!: handle empty page cursor', 'fix'],
        ['bug: wrong counter on empty board', 'fix'],
        ['bugfix(model): preserve card ordering', 'fix'],
        ['hotfix: recover from partial refresh', 'fix'],
        ['test: cover unclassified card tray', 'test'],
        ['tests(factory): add synthetic board fixture', 'test'],
        ['refactor: split label parsing helper', 'refactor'],
        ['refactor(model/kind)!: simplify conflict detection', 'refactor'],
        ['docs: document board refresh cadence', 'docs'],
        ['doc(readme): clarify setup steps', 'docs'],
      ];

      for (const [title, expectedKind] of cases) {
        expect(classifyIssueKind({ title })).toEqual({
          kind: expectedKind,
          kindSource: 'title-prefix',
          conflict: false,
        });
      }
    });

    test('does not classify unrecognized Conventional prefixes like chore or ci', () => {
      for (const title of [
        'chore: bump dependencies',
        'ci(actions): cache build artifacts',
        'build: update compiler target',
        'Investigate slow startup',
      ]) {
        expect(classifyIssueKind({ title })).toEqual({
          kind: 'unknown',
          kindSource: null,
          conflict: false,
        });
      }
    });
  });

  describe('source priority on agreement', () => {
    test('issue-type beats label and title-prefix when all agree', () => {
      expect(
        classifyIssueKind({
          issueType: 'Feature',
          labels: ['kind/enhancement'],
          title: 'feat(ui): show phase counts',
        }),
      ).toEqual({
        kind: 'feature',
        kindSource: 'issue-type',
        conflict: false,
      });
    });

    test('issue-type beats title-prefix when label is absent or unrecognized', () => {
      expect(
        classifyIssueKind({
          issueType: 'Bug',
          labels: ['priority:p1'],
          title: 'fix(core): avoid stale count',
        }),
      ).toEqual({
        kind: 'fix',
        kindSource: 'issue-type',
        conflict: false,
      });
    });

    test('label beats title-prefix when issue-type is absent or unrecognized', () => {
      expect(
        classifyIssueKind({
          issueType: 'Task',
          labels: ['type:refactor'],
          title: 'refactor(model): extract edge lookup',
        }),
      ).toEqual({
        kind: 'refactor',
        kindSource: 'label',
        conflict: false,
      });
    });

    test('unrecognized title prefix does not conflict with recognized issueType or label', () => {
      expect(
        classifyIssueKind({
          issueType: 'Bug',
          labels: ['type:fix'],
          title: 'chore: clean up crash handler',
        }),
      ).toEqual({
        kind: 'fix',
        kindSource: 'issue-type',
        conflict: false,
      });
    });
  });

  describe('cross-source conflict detection (Architecture Rule 4)', () => {
    test('issueType vs label disagreement yields unknown conflict', () => {
      expect(
        classifyIssueKind({
          issueType: 'Bug',
          labels: ['enhancement'],
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });

    test('label vs title disagreement yields unknown conflict', () => {
      expect(
        classifyIssueKind({
          labels: ['docs'],
          title: 'feat(ui): add inspector drawer',
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });

    test('issueType vs title disagreement yields unknown conflict', () => {
      expect(
        classifyIssueKind({
          issueType: 'Refactor',
          title: 'fix: handle null status value',
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });

    test('conflicting labels yield unknown conflict even when issueType is present', () => {
      expect(
        classifyIssueKind({
          issueType: 'Bug',
          labels: ['bug', 'feature'],
          title: 'fix: resolve race condition',
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });

    test('three-way partial disagreement yields unknown conflict', () => {
      expect(
        classifyIssueKind({
          issueType: 'Feature',
          labels: ['enhancement'],
          title: 'docs: explain board stations',
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: true,
      });
    });
  });

  describe('unrecognized and empty inputs', () => {
    test('returns unknown without conflict for empty, null, or unrecognized inputs', () => {
      expect(classifyIssueKind({})).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });

      expect(
        classifyIssueKind({
          issueType: null,
          labels: [],
          title: null,
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });

      expect(
        classifyIssueKind({
          issueType: 'Task',
          labels: ['priority:high', 'size:L'],
          title: 'Board refresh takes too long on large projects',
        }),
      ).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });
    });
  });

  test('A1: Object.prototype property names never classify as a recognized kind via title prefix, issueType, or label', () => {
    const prototypeNames = [
      'constructor',
      '__proto__',
      'toString',
      'valueOf',
      'hasOwnProperty',
    ] as const;

    for (const word of prototypeNames) {
      expect(classifyIssueKind({ title: `${word}: rebuild the widget` }), `title:${word}`).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });
      expect(classifyIssueKind({ issueType: word }), `issueType:${word}`).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });
      expect(classifyIssueKind({ labels: [word] }), `label:${word}`).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });
      expect(classifyIssueKind({ labels: [`type:${word}`] }), `prefixed-label:${word}`).toEqual({
        kind: 'unknown',
        kindSource: null,
        conflict: false,
      });
    }
  });
});

describe('BURNDOWN_BLUEPRINT', () => {
  test('records the reviewed git blob IDs for machine.ts and lanes.ts', () => {
    expect(BURNDOWN_BLUEPRINT.source.machine).toMatch(/^[0-9a-f]{40}$/);
    expect(BURNDOWN_BLUEPRINT.source.lanes).toMatch(/^[0-9a-f]{40}$/);
    expect(BURNDOWN_BLUEPRINT.source.machine.startsWith('0c6ff6f6')).toBe(true);
    expect(BURNDOWN_BLUEPRINT.source.lanes.startsWith('1f221aa4')).toBe(true);
  });

  test('contains all 11 phases and 37 lanes including Panel review', () => {
    expect(BURNDOWN_BLUEPRINT.phases).toHaveLength(11);
    expect(BURNDOWN_BLUEPRINT.lanes).toHaveLength(37);

    const phaseKeys = new Set(BURNDOWN_BLUEPRINT.phases.map((phase) => phase.key));
    expect(phaseKeys).toEqual(
      new Set([
        'appraisal',
        'ready',
        'carving',
        'work',
        'review',
        'landing',
        'waits',
        'dead-letters',
        'panel',
        'human',
        'terminal',
      ]),
    );

    const laneKeys = new Set(BURNDOWN_BLUEPRINT.lanes.map((lane) => lane.key));
    expect(laneKeys.size).toBe(37);

    for (const lane of BURNDOWN_BLUEPRINT.lanes) {
      expect(phaseKeys.has(lane.phase)).toBe(true);
      expect(lane.label.endsWith(lane.name)).toBe(true);
      expect(lane.state.startsWith('ticket.')).toBe(true);
    }

    const panelReview = BURNDOWN_BLUEPRINT.lanes.find((lane) => lane.name === 'Panel review');
    expect(panelReview).toEqual({
      key: 'P1',
      phase: 'panel',
      name: 'Panel review',
      label: '⚖️ Panel review',
      state: 'ticket.panel.reviewing',
      role: 'decision',
    });
  });

  test('assigns an explicit valid StationRole to all 37 lanes (H1/H2 decision, H3 parked)', () => {
    const validRoles = new Set<StationRole>(['work', 'decision', 'parked', 'dlq', 'done']);
    expect(BURNDOWN_BLUEPRINT.lanes).toHaveLength(37);

    const roleByState = new Map<string, StationRole>();
    for (const lane of BURNDOWN_BLUEPRINT.lanes) {
      expect(validRoles.has(lane.role)).toBe(true);
      roleByState.set(lane.state, lane.role);
    }

    expect(roleByState.get('ticket.human.needsDecision')).toBe('decision');
    expect(roleByState.get('ticket.human.needsHuman')).toBe('decision');
    expect(roleByState.get('ticket.human.parked')).toBe('parked');
    expect(roleByState.get('ticket.panel.reviewing')).toBe('decision');

    for (const lane of BURNDOWN_BLUEPRINT.lanes) {
      if (lane.state.startsWith('ticket.deadLetters.')) {
        expect(lane.role).toBe('dlq');
      } else if (lane.state.startsWith('ticket.terminal.')) {
        expect(lane.role).toBe('done');
      } else if (lane.state.startsWith('ticket.panel.')) {
        expect(lane.role).toBe('decision');
      } else if (
        lane.state !== 'ticket.human.needsDecision' &&
        lane.state !== 'ticket.human.needsHuman' &&
        lane.state !== 'ticket.human.parked'
      ) {
        expect(lane.role).toBe('work');
      }
    }
  });

  test('keeps parent ticket transitions in globalEdges without multiplying them into edges', () => {
    expect(BURNDOWN_BLUEPRINT.globalEdges.length).toBeGreaterThan(0);
    expect(BURNDOWN_BLUEPRINT.globalEdges.every((edge) => edge.from === 'ticket')).toBe(true);

    expect(BURNDOWN_BLUEPRINT.edges.length).toBeGreaterThan(0);
    expect(BURNDOWN_BLUEPRINT.edges.every((edge) => edge.from !== 'ticket')).toBe(true);
    expect(BURNDOWN_BLUEPRINT.edges.every((edge) => !edge.from.startsWith('line.'))).toBe(true);

    const laneKeys = new Set(BURNDOWN_BLUEPRINT.lanes.map((lane) => lane.key));
    const laneLeavingEdges = BURNDOWN_BLUEPRINT.edges.filter((edge) => laneKeys.has(edge.from));
    expect(laneLeavingEdges).toHaveLength(201);

    const mergedGlobal = BURNDOWN_BLUEPRINT.globalEdges.find((edge) => edge.event === 'PR_MERGED');
    expect(mergedGlobal).toEqual({
      from: 'ticket',
      to: 'T1',
      event: 'PR_MERGED',
      guard: null,
    });

    const reconcileGlobal = BURNDOWN_BLUEPRINT.globalEdges.find(
      (edge) => edge.event === 'RUN_STARTED',
    );
    expect(reconcileGlobal).toEqual({
      from: 'ticket',
      to: 'ticket.reconcile',
      event: 'RUN_STARTED',
      guard: null,
    });
  });

  test('pins exact transition breakdown from the reviewed burndown statechart (257 ticket transitions; 4 line.* excluded)', () => {
    const laneKeys = new Set(BURNDOWN_BLUEPRINT.lanes.map((lane) => lane.key));
    const laneLeaving = BURNDOWN_BLUEPRINT.edges.filter((edge) => laneKeys.has(edge.from));
    const reconcileEdges = BURNDOWN_BLUEPRINT.edges.filter(
      (edge) => edge.from === 'ticket.reconcile',
    );
    const phaseCompoundEdges = BURNDOWN_BLUEPRINT.edges.filter(
      (edge) => !laneKeys.has(edge.from) && edge.from !== 'ticket.reconcile',
    );

    expect(laneLeaving).toHaveLength(201);
    expect(reconcileEdges).toHaveLength(33);
    expect(phaseCompoundEdges).toHaveLength(13);
    expect(BURNDOWN_BLUEPRINT.edges).toHaveLength(247);
    expect(BURNDOWN_BLUEPRINT.globalEdges).toHaveLength(10);
    expect(BURNDOWN_BLUEPRINT.edges.length + BURNDOWN_BLUEPRINT.globalEdges.length).toBe(257);
  });
});
