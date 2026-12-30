/**
 * Non-UI contract tests (layout, blueprint, and read-only GraphQL invariants):
 * - `io/github.ts`: sends no GraphQL mutation (or write gh subcommand) and requests `items(first: 100`
 * - `mods/simian-space/layouts/simian-space.json`: sidebar width 268, tab strip height 46,
 *   pane header height 32, map minimum 640, terminal minimum 300, gaps 3, Files & Changes stack
 * - `scripts/blueprint.ts`: reproduces committed `src/mods/simian-space/model/blueprint.data.ts`
 *   from its phase, lane, and transition inputs (excluding `line.*` transitions)
 */

import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  computeBlueprintContentDigest,
  extractBlueprint,
  renderBlueprintFile,
} from '../../../scripts/blueprint.ts';
import { BURNDOWN_BLUEPRINT } from '../../../src/mods/simian-space/model/blueprint.data.ts';
import type { BoardTarget } from '../../../src/mods/simian-space/model/board-url.ts';
import { formatBlueprintVersion } from '../../../src/mods/simian-space/model/factory/snapshot.ts';
import { importMod, installKitStandin } from './kit-standin.ts';

await installKitStandin();

const { fetchBoardPages } = await importMod<{
  fetchBoardPages: (
    target: BoardTarget,
    options?: {
      execFn?: (
        command: string,
        args?: string[],
      ) => Promise<{ code: number; stdout: string; stderr: string }>;
      isChecking?: () => boolean;
    },
  ) => Promise<unknown[]>;
}>('io/github.ts');

const REPO_ROOT = resolve(import.meta.dir, '../../..');

interface LayoutNode {
  id?: string;
  type?: string;
  hidden?: boolean;
  gap?: number;
  size?: { px?: number; weight?: number };
  min?: number;
  max?: number;
  active?: string;
  content?: {
    mod?: string;
    tab?: string;
    pane?: {
      gap?: number;
      header?: { height?: number; content?: { mod?: string } };
    };
  };
  children?: LayoutNode[];
}

function findLayoutNode(node: LayoutNode, id: string): LayoutNode | null {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findLayoutNode(child, id);
    if (found !== null) return found;
  }
  return null;
}

describe('Non-UI contracts', () => {
  test('io/github.ts sends read-only GraphQL queries with items(first: 100 and never sends a mutation', async () => {
    const recorded: Array<{ command: string; args: string[] }> = [];
    const execFn = (command: string, args: string[] = []) => {
      recorded.push({ command, args });
      const rootKey = args.some((a) => a.includes('organization(')) ? 'organization' : 'user';
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          data: {
            [rootKey]: {
              projectV2: {
                title: 'Board',
                url: 'https://github.com/orgs/example/projects/1',
                updatedAt: '2026-01-01T00:00:00Z',
                fields: { nodes: [] },
                items: {
                  totalCount: 0,
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [],
                },
              },
            },
          },
        }),
        stderr: '',
      });
    };

    const orgTarget: BoardTarget = {
      ownerType: 'org',
      owner: 'example',
      number: 1,
      url: 'https://github.com/orgs/example/projects/1',
    };
    const userTarget: BoardTarget = {
      ownerType: 'user',
      owner: 'me',
      number: 2,
      url: 'https://github.com/users/me/projects/2',
    };

    await fetchBoardPages(orgTarget, { execFn, isChecking: () => false });
    await fetchBoardPages(userTarget, { execFn, isChecking: () => false });

    expect(recorded).toHaveLength(2);
    for (const call of recorded) {
      expect(call.command).toBe('gh');
      expect(call.args.slice(0, 2)).toEqual(['api', 'graphql']);
      const queryArg = call.args.find((a) => a.startsWith('query=')) ?? '';
      const queryBody = queryArg.slice('query='.length).trim();
      expect(queryBody.startsWith('query(')).toBe(true);
      expect(queryBody).toContain('items(first: 100, after: $after)');
      expect(queryBody.toLowerCase()).not.toContain('mutation');
    }

    // Source-level guard: io/github.ts contains no GraphQL mutation keyword
    const source = readFileSync(
      join(REPO_ROOT, 'src', 'mods', 'simian-space', 'io', 'github.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/\bmutation\b/i);
  });

  test('simian-space.json layout enforces row order [sidebar, map, conversation, panel], dimensions, gap 3, and Files/Changes column stack', () => {
    const raw = readFileSync(
      join(REPO_ROOT, 'mods', 'simian-space', 'layouts', 'simian-space.json'),
      'utf8',
    );
    const layout = JSON.parse(raw) as LayoutNode;

    expect(layout.type).toBe('row');
    expect(layout.gap).toBe(3);
    expect((layout.children ?? []).map((c) => c.id)).toEqual([
      'sidebar',
      'map',
      'conversation',
      'panel',
    ]);

    const sidebar = findLayoutNode(layout, 'sidebar');
    expect(sidebar?.size?.px).toBe(268);
    expect(findLayoutNode(sidebar as LayoutNode, 'spaces')?.content?.mod).toBe('sheet-side');
    expect(findLayoutNode(sidebar as LayoutNode, 'agents')?.content?.mod).toBe('sheet-side');

    const conversation = findLayoutNode(layout, 'conversation');
    expect(conversation?.min).toBe(300);

    const tabs = findLayoutNode(layout, 'tabs');
    expect(tabs?.size?.px).toBe(46);

    const mainPane = findLayoutNode(layout, 'main');
    expect(mainPane?.content?.pane?.header?.height).toBe(32);

    const map = findLayoutNode(layout, 'map');
    expect(map?.min).toBe(640);
    expect(map?.content?.mod).toBe('simian-space');

    const panel = findLayoutNode(layout, 'panel');
    expect(panel?.type).toBe('column');
    expect(panel?.hidden).toBe(true);
    expect(panel?.size?.px).toBe(368);
    expect(panel?.min).toBe(280);
    expect(panel?.max).toBe(900);

    const panelBody = findLayoutNode(layout, 'panel-body');
    expect(panelBody?.type).toBe('stack');
    const stackIds = (panelBody?.children ?? []).map((c) => c.id);
    const stackMods = (panelBody?.children ?? []).map((c) => c.content?.mod);
    expect(stackIds).toEqual(['files', 'changes']);
    expect(stackMods).toEqual(['files', 'changes']);
  });

  test('scripts/blueprint.ts reproduces committed blueprint.data.ts byte-for-byte from phase, lane, and transition inputs', async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'simian-space-blueprint-test-'));
    try {
      const libDir = join(tmpDir, 'lib');
      mkdirSync(libDir, { recursive: true });

      const stateByKey = new Map(BURNDOWN_BLUEPRINT.lanes.map((l) => [l.key, l.state]));
      const phasesObj = Object.fromEntries(
        BURNDOWN_BLUEPRINT.phases.map((p) => [
          p.key,
          { label: p.label, emoji: p.emoji, color: p.color },
        ]),
      );
      const lanesArr = BURNDOWN_BLUEPRINT.lanes.map((l) => ({
        key: l.key,
        phase: l.phase,
        name: l.name,
        state: l.state,
      }));
      const labelsByKey = Object.fromEntries(BURNDOWN_BLUEPRINT.lanes.map((l) => [l.key, l.label]));

      writeFileSync(
        join(libDir, 'lanes.ts'),
        [
          `export const PHASES = ${JSON.stringify(phasesObj, null, 2)};`,
          `export const LANES = ${JSON.stringify(lanesArr, null, 2)};`,
          `const LABELS = ${JSON.stringify(labelsByKey, null, 2)};`,
          'export function laneLabel(lane: { key: string }): string {',
          '  return LABELS[lane.key];',
          '}',
        ].join('\n'),
        'utf8',
      );

      const allTransitions = [
        ...BURNDOWN_BLUEPRINT.edges.map((e) => ({
          from: stateByKey.get(e.from) ?? e.from,
          event: e.event,
          transition: {
            target: stateByKey.get(e.to) ?? e.to,
            ...(e.guard !== null ? { guard: e.guard } : {}),
          },
        })),
        ...BURNDOWN_BLUEPRINT.globalEdges.map((e) => ({
          from: e.from,
          event: e.event,
          transition: {
            target: stateByKey.get(e.to) ?? e.to,
            ...(e.guard !== null ? { guard: e.guard } : {}),
          },
        })),
        // Non-ticket line.* transitions must be ignored by extractBlueprint
        { from: 'line.idle', event: 'START', transition: { target: 'line.running' } },
        { from: 'line.running', event: 'PAUSE', transition: { target: 'line.paused' } },
      ];

      writeFileSync(
        join(libDir, 'machine.ts'),
        `export function transitions() { return ${JSON.stringify(allTransitions, null, 2)}; }\n`,
        'utf8',
      );

      const extracted = await extractBlueprint(tmpDir);
      expect(extracted.phases).toEqual([...BURNDOWN_BLUEPRINT.phases]);
      expect(extracted.lanes).toEqual([...BURNDOWN_BLUEPRINT.lanes]);
      expect(extracted.edges).toEqual([...BURNDOWN_BLUEPRINT.edges]);
      expect(extracted.globalEdges).toEqual([...BURNDOWN_BLUEPRINT.globalEdges]);
      expect(extracted.source.machine).toMatch(/^[0-9a-f]{40}$/);
      expect(extracted.source.lanes).toMatch(/^[0-9a-f]{40}$/);
      expect(extracted.contentDigest).toMatch(/^[0-9a-f]{64}$/);
      expect(BURNDOWN_BLUEPRINT.contentDigest).toMatch(/^[0-9a-f]{64}$/);

      const withCommittedSource = {
        ...extracted,
        source: BURNDOWN_BLUEPRINT.source,
      };
      const expectedDigest = computeBlueprintContentDigest(withCommittedSource);
      expect(BURNDOWN_BLUEPRINT.contentDigest).toBe(expectedDigest);

      const rendered = renderBlueprintFile({
        ...withCommittedSource,
        contentDigest: expectedDigest,
      });
      const committed = readFileSync(
        join(REPO_ROOT, 'src', 'mods', 'simian-space', 'model', 'blueprint.data.ts'),
        'utf8',
      );
      expect(rendered).toBe(committed);

      // Changing a derived lane role changes contentDigest and blueprintVersion
      // even when upstream source.machine and source.lanes hashes stay identical
      const alteredRoleData = {
        ...withCommittedSource,
        lanes: withCommittedSource.lanes.map((lane) =>
          lane.key === 'P1' ? { ...lane, role: 'decision' as const } : lane,
        ),
      };
      const alteredDigest = computeBlueprintContentDigest(alteredRoleData);
      expect(alteredDigest).not.toBe(BURNDOWN_BLUEPRINT.contentDigest);
      expect(formatBlueprintVersion({ ...alteredRoleData, contentDigest: alteredDigest })).not.toBe(
        formatBlueprintVersion(BURNDOWN_BLUEPRINT),
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
