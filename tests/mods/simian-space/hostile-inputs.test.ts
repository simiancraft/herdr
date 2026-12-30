/**
 * H10 hostile-input tests: one table-driven test per external entry point feeding
 * empty strings, whitespace, 10,000-character strings, control characters/newlines,
 * RTL + combining marks, wrong primitive types, numeric extremes (NaN, Infinity,
 * negative, 1e21), future timestamps, duplicate IDs, 5,000 rows, and wrong container
 * types through the public parser and snapshot builder.
 */

import { describe, expect, test } from 'bun:test';
import type { Blueprint } from '../../../src/mods/simian-space/model/blueprint.data.ts';
import { BURNDOWN_BLUEPRINT } from '../../../src/mods/simian-space/model/blueprint.data.ts';
import { phaseRoutes } from '../../../src/mods/simian-space/model/factory/routes.ts';
import { buildFactorySnapshot } from '../../../src/mods/simian-space/model/factory/snapshot.ts';
import {
  formatAge,
  formatAgeAgo,
  formatClock,
  formatEventRowTime,
} from '../../../src/mods/simian-space/model/format/time.ts';
import { parseRawMachine } from '../../../src/mods/simian-space/model/live/parse.ts';
import { buildLiveSnapshot } from '../../../src/mods/simian-space/model/live/snapshot.ts';
import { indexSnapshot } from '../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Factory,
  LiveInput,
  SimianSpaceSnapshot,
} from '../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from './kit-standin.ts';

await installKitStandin();

const { readHerdrInput } = await importMod<{
  readHerdrInput: (deps?: Record<string, () => unknown>) => LiveInput;
}>('io/herdr.ts');
const { BOARD_CONFIG_VERSION, FACTORY_CACHE_VERSION, loadBoardConfigDetailed, loadCachedFactory } =
  await importMod<{
    BOARD_CONFIG_VERSION: number;
    FACTORY_CACHE_VERSION: number;
    loadBoardConfigDetailed: (deps: {
      appHome: () => string;
      readTextFile: () => Promise<string | null>;
    }) => Promise<{ config: { url: string; machine: string | null } | null; unreadable: boolean }>;
    loadCachedFactory: (
      url: string,
      machine: string | null,
      deps: {
        appHome: () => string;
        readTextFile: () => Promise<string | null>;
      },
    ) => Promise<{
      url: string;
      machine: string | null;
      fetchedAtMs: number;
      factory: Factory;
    } | null>;
  }>('io/cache.ts');

const NOW = 1_760_000_000_000;
const FUTURE = NOW + 3 * 86_400_000;
const HUGE_STR = 'x'.repeat(10_000);
const CTRL_STR = 'line1\nline2\r\t\u0000\u0007\u001b[31mred';
const RTL_STR = '\u202eאבג\u0301\u0302\u200fمرحبا';
const BOARD_URL = 'https://github.com/orgs/example/projects/1';

function emptyHerdrDeps(
  overrides: Record<string, () => unknown> = {},
): Record<string, () => unknown> {
  return {
    machines: () => [],
    spaces: () => [],
    agents: () => [],
    panes: () => [],
    terminals: () => [],
    ...overrides,
  };
}

function makeBoardPage(
  items: unknown[],
  opts?: {
    options?: unknown[];
    totalCount?: unknown;
    updatedAt?: unknown;
    title?: unknown;
    url?: unknown;
  },
): Record<string, unknown> {
  return {
    data: {
      organization: {
        projectV2: {
          title: opts?.title ?? 'Fictional Board',
          url: opts?.url ?? BOARD_URL,
          updatedAt: opts?.updatedAt ?? '2026-10-10T08:00:00Z',
          fields: {
            nodes: [
              {
                name: 'Status',
                options: opts?.options ?? [{ name: '📏 Inbox' }],
              },
            ],
          },
          items: {
            totalCount: opts?.totalCount ?? items.length,
            nodes: items,
          },
        },
      },
    },
  };
}

function makeBoardItem(
  id: unknown,
  contentOverrides: Record<string, unknown> = {},
  statusOverrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    fieldValueByName: {
      name: '📏 Inbox',
      updatedAt: '2026-10-10T08:00:00Z',
      ...statusOverrides,
    },
    content: {
      __typename: 'Issue',
      number: 1,
      title: 'feat: fictional item',
      url: 'https://github.com/example/fictional/issues/1',
      repository: { nameWithOwner: 'example/fictional' },
      state: 'OPEN',
      ...contentOverrides,
    },
  };
}

function wrapFactorySnap(factory: Factory): SimianSpaceSnapshot {
  return {
    mode: 'live',
    capturedAtMs: NOW,
    machines: [],
    systems: [],
    bodies: [],
    exchanges: [],
    workstations: [],
    attentionQueue: [],
    factories: [factory],
    events: [],
  };
}

describe('H10 hostile inputs across all external entry points', () => {
  test('1. terminals(): hostile values never throw, drop bad rows, and reject invalid timestamps', () => {
    const cases: readonly {
      name: string;
      rows: unknown;
      check: (snap: SimianSpaceSnapshot) => void;
    }[] = [
      {
        name: 'empty string address & fields',
        rows: [
          {
            address: '',
            state: 'live',
            status: 'working',
            title: '',
            name: '',
            report: { msg: '', app: '' },
          },
        ],
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
      {
        name: 'whitespace-only address & fields',
        rows: [
          { address: '   \t ', state: 'live', status: 'working' },
          {
            address: 't1',
            state: 'live',
            status: 'working',
            title: '   ',
            name: '\t',
            cwd: '   ',
            report: { msg: '  ', app: '  ' },
          },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.label).toBe('t1');
          expect(snap.bodies[0]?.title).toBeNull();
          expect(snap.bodies[0]?.currentTask).toBeNull();
          expect(snap.bodies[0]?.cwd).toBeNull();
        },
      },
      {
        name: '10,000-character title & message preserved without throw',
        rows: [
          {
            address: 't1',
            state: 'live',
            status: 'working',
            title: HUGE_STR,
            report: { msg: HUGE_STR },
          },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.title).toBe(HUGE_STR);
        },
      },
      {
        name: 'control characters and newlines preserved without throw',
        rows: [
          {
            address: 't1',
            state: 'live',
            status: 'working',
            title: CTRL_STR,
            report: { msg: CTRL_STR },
          },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.title).toBe(CTRL_STR);
        },
      },
      {
        name: 'RTL and combining marks preserved without throw',
        rows: [{ address: 't1', state: 'live', status: 'working', title: RTL_STR }],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.title).toBe(RTL_STR);
        },
      },
      {
        name: 'wrong primitive types (numbers for strings, strings for numbers)',
        rows: [
          { address: 123, state: 456, status: 789, status_ms: '1234', argv: 'bad', labels: 42 },
          { address: 't1', state: 'live', status: 'working', status_ms: '999', title: 42 },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.sinceMs).toBeNull();
          expect(snap.bodies[0]?.title).toBeNull();
        },
      },
      {
        name: 'numeric extremes (NaN, Infinity, -Infinity, negative, 1e21) reject invalid status_ms',
        rows: [
          { address: 't-nan', state: 'live', status: 'working', status_ms: Number.NaN },
          {
            address: 't-inf',
            state: 'live',
            status: 'working',
            status_ms: Number.POSITIVE_INFINITY,
          },
          {
            address: 't-ninf',
            state: 'live',
            status: 'working',
            status_ms: Number.NEGATIVE_INFINITY,
          },
          { address: 't-neg', state: 'live', status: 'working', status_ms: -5000 },
          { address: 't-huge', state: 'live', status: 'working', status_ms: 1e21 },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(5);
          for (const b of snap.bodies) {
            expect(b.sinceMs).toBeNull();
            expect(formatEventRowTime(b.sinceMs, NOW, 'Updated')).toBe('Updated: Not reported');
          }
        },
      },
      {
        name: 'future timestamp clamps age to 0s without negative or future wording',
        rows: [{ address: 't1', state: 'live', status: 'working', status_ms: FUTURE }],
        check: (snap) => {
          const ms = snap.bodies[0]?.sinceMs ?? null;
          expect(ms).toBe(FUTURE);
          expect(formatAge(ms, NOW)).toBe('0s');
          expect(formatClock(ms ?? 0)).toMatch(/^\d{2}:\d{2}$/);
        },
      },
      {
        name: 'duplicate addresses keep first row deterministically',
        rows: [
          { address: 't1', state: 'live', status: 'working', name: 'First' },
          { address: 't1', state: 'live', status: 'blocked', name: 'Second' },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.label).toBe('First');
        },
      },
      {
        name: '5,000 rows build and index cleanly',
        rows: Array.from({ length: 5000 }, (_, i) => ({
          address: `t${i}`,
          state: 'live',
          status: 'working',
          status_ms: NOW - i * 1000,
        })),
        check: (snap) => expect(snap.bodies).toHaveLength(5000),
      },
      {
        name: 'wrong container types (array/null elements and non-array store)',
        rows: { notAnArray: true },
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
      {
        name: 'wrong element containers inside array',
        rows: [['arr'], null, 123, 'str'],
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
    ];

    for (const row of cases) {
      const input = readHerdrInput(emptyHerdrDeps({ terminals: () => row.rows }));
      const snap = buildLiveSnapshot(input, NOW);
      const idx = indexSnapshot(snap);
      expect(idx.bodyById.size, row.name).toBe(snap.bodies.length);
      row.check(snap);
    }
  });

  test('2. agents(): hostile values never throw, drop bad rows, and reject invalid timestamps', () => {
    const cases: readonly {
      name: string;
      rows: unknown;
      check: (snap: SimianSpaceSnapshot) => void;
    }[] = [
      {
        name: 'empty string address or status',
        rows: [
          { address: '', status: 'working' },
          { address: 't1', status: '' },
        ],
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
      {
        name: 'whitespace-only address & optional fields',
        rows: [
          { address: '  ', status: 'working' },
          { address: 't1', status: 'working', title: '  ', pane_name: '  ' },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.label).toBe('t1');
          expect(snap.bodies[0]?.title).toBeNull();
        },
      },
      {
        name: '10,000-character pane_name',
        rows: [{ address: 't1', status: 'working', pane_name: HUGE_STR }],
        check: (snap) => expect(snap.bodies[0]?.label).toBe(HUGE_STR),
      },
      {
        name: 'control chars and RTL preserved without throw',
        rows: [
          { address: 't1', status: 'working', pane_name: CTRL_STR },
          { address: 't2', status: 'working', pane_name: RTL_STR },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(2);
          expect(snap.bodies[1]?.label).toBe(RTL_STR);
        },
      },
      {
        name: 'wrong primitive types',
        rows: [
          { address: 123, status: 456 },
          { address: 't1', status: 'working', since: '1234', pinned: 'true', focused: 1 },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.sinceMs).toBeNull();
          expect(snap.bodies[0]?.pinned).toBe(false);
          expect(snap.bodies[0]?.focused).toBe(false);
        },
      },
      {
        name: 'numeric extremes reject invalid sinceMs',
        rows: [
          { address: 'a1', status: 'working', since: Number.NaN },
          { address: 'a2', status: 'working', since: Number.POSITIVE_INFINITY },
          { address: 'a3', status: 'working', since: -5000 },
          { address: 'a4', status: 'working', since: 1e21 },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(4);
          for (const b of snap.bodies) {
            expect(b.sinceMs).toBeNull();
          }
        },
      },
      {
        name: 'future timestamp clamps age to 0s',
        rows: [{ address: 't1', status: 'working', since: FUTURE }],
        check: (snap) => {
          expect(formatAge(snap.bodies[0]?.sinceMs ?? null, NOW)).toBe('0s');
        },
      },
      {
        name: 'duplicate addresses keep first row',
        rows: [
          { address: 't1', status: 'working', pane_name: 'First' },
          { address: 't1', status: 'blocked', pane_name: 'Second' },
        ],
        check: (snap) => {
          expect(snap.bodies).toHaveLength(1);
          expect(snap.bodies[0]?.label).toBe('First');
        },
      },
      {
        name: '5,000 rows build and index cleanly',
        rows: Array.from({ length: 5000 }, (_, i) => ({
          address: `a${i}`,
          status: 'working',
          since: NOW - i * 1000,
        })),
        check: (snap) => expect(snap.bodies).toHaveLength(5000),
      },
      {
        name: 'wrong container types',
        rows: { notAnArray: true },
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
      {
        name: 'wrong element containers inside array',
        rows: [['arr'], null, 123],
        check: (snap) => expect(snap.bodies).toHaveLength(0),
      },
    ];

    for (const row of cases) {
      const input = readHerdrInput(emptyHerdrDeps({ agents: () => row.rows }));
      const snap = buildLiveSnapshot(input, NOW);
      const idx = indexSnapshot(snap);
      expect(idx.bodyById.size, row.name).toBe(snap.bodies.length);
      row.check(snap);
    }
  });

  test('3. spaces(): hostile values never throw, drop blank/wrong-type rows, and keep valid spaces', () => {
    const cases: readonly {
      name: string;
      rows: unknown;
      check: (snap: SimianSpaceSnapshot) => void;
    }[] = [
      {
        name: 'empty string id dropped',
        rows: [
          { id: '', name: '', named: false, folder: '', machine: '', branch: '', active: false },
        ],
        check: (snap) => expect(snap.systems).toHaveLength(0),
      },
      {
        name: 'whitespace-only id dropped; blank name falls back to id',
        rows: [
          { id: '   ', name: '   ', named: true, folder: '  ', machine: '  ', branch: '  ' },
          { id: 's1', name: '   ', named: true, folder: '  ', machine: null, branch: '  ' },
        ],
        check: (snap) => {
          expect(snap.systems).toHaveLength(1);
          expect(snap.systems[0]?.name).toBe('s1');
          expect(snap.systems[0]?.folder).toBeNull();
          expect(snap.systems[0]?.branch).toBeNull();
        },
      },
      {
        name: '10,000-char, control chars, and RTL names preserved without throw',
        rows: [
          { id: 's1', name: HUGE_STR, named: true, folder: HUGE_STR, machine: null, branch: null },
          { id: 's2', name: CTRL_STR, named: true, folder: '', machine: null, branch: null },
          { id: 's3', name: RTL_STR, named: true, folder: '', machine: null, branch: null },
        ],
        check: (snap) => {
          expect(snap.systems).toHaveLength(3);
          expect(snap.systems[0]?.name).toBe(HUGE_STR);
          expect(snap.systems[2]?.name).toBe(RTL_STR);
        },
      },
      {
        name: 'wrong primitive types drop non-string id or machine and coerce booleans safely',
        rows: [
          { id: 123, name: 456, named: 'yes', folder: 789, machine: null, branch: 202, active: 1 },
          { id: 's-bad-mach', name: 'Bad Mach', machine: 999 },
          { id: 's-ok', name: 456, named: 'yes', active: 'yes', machine: null },
        ],
        check: (snap) => {
          expect(snap.systems).toHaveLength(1);
          expect(snap.systems[0]?.name).toBe('s-ok');
          expect(snap.systems[0]?.named).toBe(false);
          expect(snap.systems[0]?.active).toBe(false);
        },
      },
      {
        name: 'duplicate space ids keep first row',
        rows: [
          { id: 's1', name: 'First', named: true, folder: '', machine: null, branch: null },
          { id: 's1', name: 'Second', named: true, folder: '', machine: null, branch: null },
        ],
        check: (snap) => {
          expect(snap.systems).toHaveLength(1);
          expect(snap.systems[0]?.name).toBe('First');
        },
      },
      {
        name: '5,000 rows build and index cleanly',
        rows: Array.from({ length: 5000 }, (_, i) => ({
          id: `s${i}`,
          name: `Space ${i}`,
          named: true,
          folder: '',
          machine: null,
          branch: null,
          active: false,
        })),
        check: (snap) => expect(snap.systems).toHaveLength(5000),
      },
      {
        name: 'wrong container types (non-array store and bad array elements)',
        rows: { notAnArray: true },
        check: (snap) => expect(snap.systems).toHaveLength(0),
      },
      {
        name: 'null/array elements in spaces()',
        rows: [null, ['arr'], 123, 'str'],
        check: (snap) => expect(snap.systems).toHaveLength(0),
      },
    ];

    for (const row of cases) {
      const input = readHerdrInput(emptyHerdrDeps({ spaces: () => row.rows }));
      const snap = buildLiveSnapshot(input, NOW);
      const idx = indexSnapshot(snap);
      expect(idx.systemById.size, row.name).toBe(snap.systems.length);
      row.check(snap);
    }
  });

  test('4. panes(): hostile values never throw, drop bad rows, and normalize fields cleanly', () => {
    const baseTerminals = () => [{ address: 't1', state: 'live', status: 'working' }];
    const cases: readonly {
      name: string;
      rows: unknown;
      check: (input: LiveInput, snap: SimianSpaceSnapshot) => void;
    }[] = [
      {
        name: 'empty string pane id dropped',
        rows: [
          {
            pane: '',
            terminal: 't1',
            tab: '',
            title: '',
            name: '',
            cwd: '',
            branch: '',
            focused: false,
          },
        ],
        check: (input, snap) => {
          expect(input.panes).toHaveLength(0);
          expect(snap.bodies[0]?.paneId).toBeNull();
        },
      },
      {
        name: 'whitespace-only pane id dropped and whitespace cwd nulled',
        rows: [
          {
            pane: '  ',
            terminal: 't1',
            tab: '  ',
            title: '  ',
            name: '  ',
            cwd: '  ',
            branch: '  ',
          },
          {
            pane: 'p1',
            terminal: 't1',
            tab: 'tab1',
            title: '  ',
            name: '  ',
            cwd: '  ',
            branch: '  ',
          },
        ],
        check: (input, snap) => {
          expect(input.panes).toHaveLength(1);
          expect(snap.bodies[0]?.paneId).toBe('p1');
          expect(snap.bodies[0]?.cwd).toBeNull();
          expect(snap.bodies[0]?.branch).toBeNull();
        },
      },
      {
        name: '10,000-char, control chars, and RTL pane names',
        rows: [
          {
            pane: 'p1',
            terminal: 't1',
            tab: 'tab1',
            name: HUGE_STR,
            cwd: CTRL_STR,
            branch: RTL_STR,
          },
        ],
        check: (_input, snap) => {
          expect(snap.bodies[0]?.label).toBe(HUGE_STR);
          expect(snap.bodies[0]?.branch).toBe(RTL_STR);
        },
      },
      {
        name: 'wrong primitive types',
        rows: [
          {
            pane: 123,
            terminal: 't1',
            tab: 456,
            title: 789,
            name: 101,
            cwd: 202,
            branch: 303,
            focused: 'yes',
          },
          {
            pane: 'p1',
            terminal: 't1',
            tab: 456,
            title: 789,
            name: 101,
            cwd: 202,
            branch: 303,
            focused: 'yes',
          },
        ],
        check: (input, snap) => {
          expect(input.panes).toHaveLength(1);
          expect(snap.bodies[0]?.paneId).toBe('p1');
          expect(snap.bodies[0]?.focused).toBe(false);
          expect(snap.bodies[0]?.cwd).toBeNull();
        },
      },
      {
        name: 'duplicate terminal bindings keep first pane',
        rows: [
          {
            pane: 'p1',
            terminal: 't1',
            tab: 'tab1',
            name: 'First',
            cwd: '/a',
            branch: 'a',
            focused: true,
          },
          {
            pane: 'p2',
            terminal: 't1',
            tab: 'tab1',
            name: 'Second',
            cwd: '/b',
            branch: 'b',
            focused: false,
          },
        ],
        check: (_input, snap) => {
          expect(snap.bodies[0]?.label).toBe('First');
          expect(snap.bodies[0]?.cwd).toBe('/a');
        },
      },
      {
        name: '5,000 pane rows parse cleanly',
        rows: Array.from({ length: 5000 }, (_, i) => ({
          pane: `p${i}`,
          terminal: `t${i}`,
          tab: 'tab1',
          title: `Pane ${i}`,
          name: null,
          cwd: '/work',
          branch: 'main',
          focused: false,
        })),
        check: (input) => expect(input.panes).toHaveLength(5000),
      },
      {
        name: 'wrong container types (non-array store and null/array elements)',
        rows: { notAnArray: true },
        check: (input) => expect(input.panes).toHaveLength(0),
      },
      {
        name: 'null/array elements in panes()',
        rows: [null, ['arr'], 123],
        check: (input) => expect(input.panes).toHaveLength(0),
      },
    ];

    for (const row of cases) {
      const input = readHerdrInput(
        emptyHerdrDeps({ panes: () => row.rows, terminals: baseTerminals }),
      );
      const snap = buildLiveSnapshot(input, NOW);
      indexSnapshot(snap);
      row.check(input, snap);
    }
  });

  test('5. machines(): hostile values never throw and bogus name/layout types never forge local machine', () => {
    const cases: readonly {
      name: string;
      rows: unknown;
      check: (snap: SimianSpaceSnapshot) => void;
    }[] = [
      {
        name: 'empty & whitespace machine name normalizes to local machine',
        rows: [
          { name: '', layout: 'ready' },
          { name: '   ', layout: 'ready' },
        ],
        check: (snap) => {
          expect(snap.machines).toHaveLength(1);
          expect(snap.machines[0]?.machineKey).toBeNull();
          expect(snap.machines[0]?.connection).toBe('connected');
        },
      },
      {
        name: '10,000-char, control chars, and RTL machine names',
        rows: [
          { name: HUGE_STR, layout: 'ready' },
          { name: CTRL_STR, layout: 'unavailable' },
          { name: RTL_STR, layout: 'loading' },
        ],
        check: (snap) => expect(snap.machines).toHaveLength(3),
      },
      {
        name: 'wrong primitive types drop bogus name or non-string/blank layout (never forge local)',
        rows: [
          { name: 123, layout: 'ready' },
          { name: ['arr'], layout: 'ready' },
          { name: 'box2', layout: 999 },
          { name: 'box3', layout: '   ' },
        ],
        check: (snap) => expect(snap.machines).toHaveLength(0),
      },
      {
        name: 'unrecognized layout word (connecting) with no spaces stays listed as unknown connection (H9b)',
        rows: [{ name: 'box', layout: 'connecting' }],
        check: (snap) => {
          expect(parseRawMachine({ name: 'box', layout: 'connecting' })).toEqual({
            name: 'box',
            layout: 'unknown',
          });
          expect(snap.machines).toHaveLength(1);
          expect(snap.machines[0]?.id).toBe('machine:box');
          expect(snap.machines[0]?.connection).toBe('unknown');
        },
      },
      {
        name: 'duplicate machine names keep first row',
        rows: [
          { name: 'box', layout: 'ready' },
          { name: 'box', layout: 'unavailable' },
        ],
        check: (snap) => {
          expect(snap.machines).toHaveLength(1);
          expect(snap.machines[0]?.connection).toBe('connected');
        },
      },
      {
        name: '5,000 machines build cleanly',
        rows: Array.from({ length: 5000 }, (_, i) => ({ name: `m${i}`, layout: 'ready' })),
        check: (snap) => expect(snap.machines).toHaveLength(5000),
      },
      {
        name: 'wrong container types',
        rows: { notAnArray: true },
        check: (snap) => expect(snap.machines).toHaveLength(0),
      },
      {
        name: 'null/array elements in machines()',
        rows: [null, ['arr'], 123],
        check: (snap) => expect(snap.machines).toHaveLength(0),
      },
    ];

    for (const row of cases) {
      const input = readHerdrInput(emptyHerdrDeps({ machines: () => row.rows }));
      const snap = buildLiveSnapshot(input, NOW);
      const idx = indexSnapshot(snap);
      expect(idx.machineById.size, row.name).toBe(snap.machines.length);
      row.check(snap);
    }
  });

  test('6. GitHub board reply: hostile values never invent negative/unsafe numbers or invalid dates and reject bad containers cleanly', () => {
    const cases: readonly {
      name: string;
      pages: unknown;
      expectError?: RegExp;
      check?: (factory: Factory) => void;
    }[] = [
      {
        name: 'empty & whitespace strings fall back cleanly',
        pages: [
          makeBoardPage([makeBoardItem('', { title: '   ' }, { name: '  ', updatedAt: '' })], {
            title: '',
            url: '',
            updatedAt: '',
          }),
        ],
        check: (fac) => {
          expect(fac.cards).toHaveLength(1);
          expect(fac.cards[0]?.id).toBe('item-1');
          expect(fac.cards[0]?.title).toBe('Issue #1');
          expect(fac.cards[0]?.placedAtMs).toBeNull();
          expect(fac.boardUpdatedAtMs).toBeNull();
        },
      },
      {
        name: '10,000-char, control chars, and RTL titles preserved without throw',
        pages: [
          makeBoardPage([
            makeBoardItem('i1', { number: 1, title: HUGE_STR }),
            makeBoardItem('i2', { number: 2, title: CTRL_STR }),
            makeBoardItem('i3', { number: 3, title: RTL_STR }),
          ]),
        ],
        check: (fac) => {
          expect(fac.cards).toHaveLength(3);
          expect(fac.cards[0]?.title).toBe(HUGE_STR);
          expect(fac.cards[2]?.title).toBe(RTL_STR);
        },
      },
      {
        name: 'wrong primitive types fall back to null/defaults',
        pages: [
          makeBoardPage([
            makeBoardItem(123, {
              number: '42',
              title: 999,
              state: 123,
              labels: 'bad',
              blockedBy: 'bad',
            }),
          ]),
        ],
        check: (fac) => {
          expect(fac.cards).toHaveLength(1);
          expect(fac.cards[0]?.number).toBeNull();
          expect(fac.cards[0]?.title).toBe('Untitled issue');
        },
      },
      {
        name: 'numeric extremes (NaN, Infinity, -5, 0, 1e21) never yield negative/unsafe counts or NaN:NaN',
        pages: [
          makeBoardPage(
            [
              makeBoardItem(
                'i-nan',
                {
                  number: Number.NaN,
                  subIssuesSummary: { total: Number.NaN },
                  blockedBy: { nodes: [], totalCount: Number.NaN },
                },
                { updatedAt: Number.NaN },
              ),
              makeBoardItem(
                'i-inf',
                {
                  number: Number.POSITIVE_INFINITY,
                  subIssuesSummary: { total: Number.POSITIVE_INFINITY },
                  blockedBy: { nodes: [], totalCount: Number.POSITIVE_INFINITY },
                },
                { updatedAt: Number.POSITIVE_INFINITY },
              ),
              makeBoardItem(
                'i-neg',
                {
                  number: -5,
                  parent: { number: -2, repository: { nameWithOwner: 'example/fictional' } },
                  subIssuesSummary: { total: -5 },
                  blockedBy: { nodes: [], totalCount: -5 },
                },
                { updatedAt: -5000 },
              ),
              makeBoardItem(
                'i-huge',
                {
                  number: 1e21,
                  subIssuesSummary: { total: 1e21 },
                  blockedBy: { nodes: [], totalCount: 1e21 },
                },
                { updatedAt: 1e21 },
              ),
            ],
            { updatedAt: 1e21 },
          ),
        ],
        check: (fac) => {
          expect(fac.boardUpdatedAtMs).toBeNull();
          for (const c of fac.cards) {
            expect(c.number).toBeNull();
            expect(c.parentNumber).toBeNull();
            expect(c.childrenReported).toBeNull();
            expect(c.blockedByTotal).toBeNull();
            expect(c.placedAtMs).toBeNull();
          }
        },
      },
      {
        name: 'future timestamp clamps age to 0s ago',
        pages: [
          makeBoardPage([makeBoardItem('i1', {}, { updatedAt: new Date(FUTURE).toISOString() })], {
            updatedAt: new Date(FUTURE).toISOString(),
          }),
        ],
        check: (fac) => {
          expect(formatAgeAgo(fac.cards[0]?.placedAtMs ?? null, NOW)).toBe('0s ago');
          expect(formatAgeAgo(fac.boardUpdatedAtMs, NOW)).toBe('0s ago');
        },
      },
      {
        name: 'duplicate ids with matching totalCount deduplicate to first item',
        pages: [
          makeBoardPage(
            [
              makeBoardItem('dup', { number: 1, title: 'First' }),
              makeBoardItem('dup', { number: 2, title: 'Second' }),
            ],
            { totalCount: 1 },
          ),
        ],
        check: (fac) => {
          expect(fac.cards).toHaveLength(1);
          expect(fac.cards[0]?.title).toBe('First');
        },
      },
      {
        name: '5,000 items build and index cleanly',
        pages: [
          makeBoardPage(
            Array.from({ length: 5000 }, (_, i) =>
              makeBoardItem(`id-${i}`, { number: i + 1, title: `feat: item ${i}` }),
            ),
          ),
        ],
        check: (fac) => expect(fac.cards).toHaveLength(5000),
      },
      {
        name: 'wrong container: non-array pages throws controlled Incomplete board read',
        pages: { notAnArray: true },
        expectError: /Incomplete board read/,
      },
      {
        name: 'wrong container: array page throws controlled Incomplete board read',
        pages: [['arr-page']],
        expectError: /Incomplete board read/,
      },
      {
        name: 'wrong container: array item throws controlled Incomplete board read',
        pages: [makeBoardPage([['arr-item']])],
        expectError: /Incomplete board read/,
      },
    ];

    for (const row of cases) {
      if (row.expectError) {
        expect(
          () => buildFactorySnapshot(row.pages as readonly unknown[], BURNDOWN_BLUEPRINT, NOW),
          row.name,
        ).toThrow(row.expectError);
      } else {
        const fac = buildFactorySnapshot(row.pages as readonly unknown[], BURNDOWN_BLUEPRINT, NOW);
        const idx = indexSnapshot(wrapFactorySnap(fac));
        expect(idx.factoryIndexById.get(fac.id)?.cardById.size, row.name).toBe(fac.cards.length);
        row.check?.(fac);
      }
    }
  });

  test('7. board-config.json: hostile text, control chars, wrong types, and wrong containers return null without throw', async () => {
    const cases: readonly {
      name: string;
      text: string;
      expectedValid: boolean;
    }[] = [
      { name: 'empty file', text: '', expectedValid: false },
      { name: 'whitespace-only file', text: '   \n\t ', expectedValid: false },
      {
        name: 'empty url',
        text: JSON.stringify({ version: BOARD_CONFIG_VERSION, url: '', machine: null }),
        expectedValid: false,
      },
      {
        name: 'whitespace-only machine',
        text: JSON.stringify({ version: BOARD_CONFIG_VERSION, url: BOARD_URL, machine: '   ' }),
        expectedValid: false,
      },
      {
        name: '10,000-character url accepted without throw',
        text: JSON.stringify({
          version: BOARD_CONFIG_VERSION,
          url: `${BOARD_URL}#${HUGE_STR}`,
          machine: null,
        }),
        expectedValid: true,
      },
      {
        name: 'control chars in machine rejected',
        text: JSON.stringify({
          version: BOARD_CONFIG_VERSION,
          url: BOARD_URL,
          machine: CTRL_STR,
        }),
        expectedValid: false,
      },
      {
        name: 'control chars in url rejected',
        text: JSON.stringify({
          version: BOARD_CONFIG_VERSION,
          url: `${BOARD_URL}\nmalicious`,
          machine: null,
        }),
        expectedValid: false,
      },
      {
        name: 'RTL machine name preserved without throw',
        text: JSON.stringify({
          version: BOARD_CONFIG_VERSION,
          url: BOARD_URL,
          machine: RTL_STR,
        }),
        expectedValid: true,
      },
      {
        name: 'wrong primitive types rejected',
        text: JSON.stringify({ version: BOARD_CONFIG_VERSION, url: 123, machine: 456 }),
        expectedValid: false,
      },
      {
        name: 'wrong container (JSON array) rejected',
        text: '[]',
        expectedValid: false,
      },
    ];

    for (const row of cases) {
      const res = await loadBoardConfigDetailed({
        appHome: () => '/fake',
        readTextFile: async () => row.text,
      });
      expect(res.unreadable, row.name).toBe(false);
      expect(res.config !== null, row.name).toBe(row.expectedValid);
    }
  });

  test('8. factory-cache.json: rejects negative/unsafe counts, invalid timestamps, wrong types, and wrong containers without throw', async () => {
    const baseFac = buildFactorySnapshot(
      [makeBoardPage([makeBoardItem('c1')])],
      BURNDOWN_BLUEPRINT,
      NOW,
    );
    const wrap = (
      facOverrides: Record<string, unknown> = {},
      topOverrides: Record<string, unknown> = {},
    ) =>
      JSON.stringify({
        version: FACTORY_CACHE_VERSION,
        url: BOARD_URL,
        machine: null,
        fetchedAtMs: NOW,
        factory: { ...baseFac, ...facOverrides },
        ...topOverrides,
      });

    const cases: readonly {
      name: string;
      text: string;
      expectedValid: boolean;
    }[] = [
      { name: 'empty file', text: '', expectedValid: false },
      { name: 'whitespace-only file', text: '   ', expectedValid: false },
      {
        name: '10,000-char & RTL titles accepted',
        text: wrap({
          cards: [{ ...baseFac.cards[0], title: `${HUGE_STR}${RTL_STR}` }],
        }),
        expectedValid: true,
      },
      {
        name: 'negative decisionCount rejected',
        text: wrap({ decisionCount: -5 }),
        expectedValid: false,
      },
      {
        name: 'negative discrepancyCount rejected',
        text: wrap({ discrepancyCount: -1 }),
        expectedValid: false,
      },
      {
        name: 'negative card number rejected',
        text: wrap({ cards: [{ ...baseFac.cards[0], number: -1 }] }),
        expectedValid: false,
      },
      {
        name: 'negative childrenReported rejected',
        text: wrap({ cards: [{ ...baseFac.cards[0], childrenReported: -4 }] }),
        expectedValid: false,
      },
      {
        name: 'negative station metrics rejected',
        text: wrap({
          stations: [
            {
              ...baseFac.stations[0],
              metrics: { arrivals: -1, departures: 0, retries: 0, waitingShare: null },
            },
          ],
        }),
        expectedValid: false,
      },
      {
        name: 'negative fetchedAtMs rejected',
        text: wrap({}, { fetchedAtMs: -1000 }),
        expectedValid: false,
      },
      {
        name: '1e21 timestamps rejected',
        text: wrap({ refreshedAtMs: 1e21 }, { fetchedAtMs: 1e21 }),
        expectedValid: false,
      },
      {
        name: '1e21 counts rejected',
        text: wrap({ decisionCount: 1e21 }),
        expectedValid: false,
      },
      {
        name: 'future timestamp accepted and clamps age to 0s ago',
        text: wrap({ refreshedAtMs: FUTURE, boardUpdatedAtMs: FUTURE }, { fetchedAtMs: FUTURE }),
        expectedValid: true,
      },
      {
        name: 'wrong primitive/container types rejected',
        text: wrap({ cards: 'not-an-array' }),
        expectedValid: false,
      },
      {
        name: 'wrong top-level container (array) rejected',
        text: '[]',
        expectedValid: false,
      },
      {
        name: '5,000 cached cards load cleanly',
        text: wrap({
          cards: Array.from({ length: 5000 }, (_, i) => ({
            ...baseFac.cards[0],
            id: `c${i}`,
            number: i + 1,
          })),
        }),
        expectedValid: true,
      },
    ];

    for (const row of cases) {
      const loaded = await loadCachedFactory(BOARD_URL, null, {
        appHome: () => '/fake',
        readTextFile: async () => row.text,
      });
      expect(loaded !== null, row.name).toBe(row.expectedValid);
      if (loaded !== null) {
        expect(formatAgeAgo(loaded.fetchedAtMs, NOW), row.name).not.toBeNull();
        expect(formatClock(loaded.fetchedAtMs), row.name).toMatch(/^\d{2}:\d{2}$/);
      }
    }
  });

  test('9. Blueprint: hostile shapes, duplicate lanes, wrong types, 5,000 lanes, and wrong containers never throw', () => {
    const page = makeBoardPage([makeBoardItem('c1')]);
    const cases: readonly {
      name: string;
      blueprint: unknown;
      check: (fac: Factory, routes: ReturnType<typeof phaseRoutes>) => void;
    }[] = [
      {
        name: 'empty blueprint produces board-only station and zero routes',
        blueprint: {
          source: { machine: '', lanes: '' },
          phases: [],
          lanes: [],
          edges: [],
          globalEdges: [],
        },
        check: (fac, routes) => {
          expect(fac.stations).toHaveLength(1);
          expect(fac.stations[0]?.presence).toBe('board-only');
          expect(routes.routes).toEqual([]);
        },
      },
      {
        name: 'whitespace & control/RTL lane labels',
        blueprint: {
          source: { machine: 'a', lanes: 'b' },
          phases: [{ key: 'work', label: RTL_STR, emoji: '', color: '' }],
          lanes: [
            { key: '   ', phase: 'work', name: 'Blank', label: 'Blank', state: '', role: 'work' },
            {
              key: 'W1',
              phase: 'work',
              name: CTRL_STR,
              label: HUGE_STR,
              state: 't.w.1',
              role: 'work',
            },
          ],
          edges: [],
          globalEdges: [],
        },
        check: (fac) => {
          // Blank key dropped; W1 kept + board-only Inbox
          expect(fac.stations.some((s) => s.id === 'W1')).toBe(true);
        },
      },
      {
        name: 'duplicate blueprint lane keys never create duplicate blueprint-only stations',
        blueprint: {
          ...BURNDOWN_BLUEPRINT,
          lanes: [
            BURNDOWN_BLUEPRINT.lanes[0],
            BURNDOWN_BLUEPRINT.lanes[0],
            BURNDOWN_BLUEPRINT.lanes[1],
            BURNDOWN_BLUEPRINT.lanes[1],
          ],
        },
        check: (fac) => {
          const ids = fac.stations.map((s) => s.id);
          expect(new Set(ids).size).toBe(ids.length);
        },
      },
      {
        name: 'wrong primitive types in blueprint entries',
        blueprint: {
          source: { machine: 123, lanes: 456 },
          phases: [{ key: 123, label: 456 }],
          lanes: [{ key: 123, phase: 456, name: 789, label: 101, state: 202, role: 'bogus' }],
          edges: [{ from: 1, to: 2, event: 3, guard: 4 }],
          globalEdges: 'not-array',
        },
        check: (fac, routes) => {
          expect(fac.stations).toHaveLength(1);
          expect(routes.routes).toEqual([]);
        },
      },
      {
        name: 'wrong container types (non-array fields and array blueprint)',
        blueprint: { source: null, phases: {}, lanes: 'bad', edges: null, globalEdges: 42 },
        check: (fac, routes) => {
          expect(fac.stations).toHaveLength(1);
          expect(routes.routes).toEqual([]);
        },
      },
      {
        name: 'array passed as blueprint',
        blueprint: ['not-a-blueprint'],
        check: (fac, routes) => {
          expect(fac.stations).toHaveLength(1);
          expect(routes.routes).toEqual([]);
        },
      },
      {
        name: 'null passed as blueprint',
        blueprint: null,
        check: (fac, routes) => {
          expect(fac.stations).toHaveLength(1);
          expect(routes.routes).toEqual([]);
        },
      },
      {
        name: '5,000 lanes build cleanly without stack overflow',
        blueprint: {
          ...BURNDOWN_BLUEPRINT,
          lanes: Array.from({ length: 5000 }, (_, i) => ({
            key: `L${i}`,
            phase: 'work',
            name: `Lane ${i}`,
            label: `Lane ${i}`,
            state: `ticket.work.l${i}`,
            role: 'work',
          })),
          edges: [],
        },
        check: (fac) => {
          // 1 board-only Inbox + 5,000 blueprint-only lanes
          expect(fac.stations).toHaveLength(5001);
        },
      },
    ];

    for (const row of cases) {
      const fac = buildFactorySnapshot([page], row.blueprint as Blueprint, NOW);
      const routes = phaseRoutes(row.blueprint as Blueprint);
      const idx = indexSnapshot(wrapFactorySnap(fac));
      expect(idx.factoryIndexById.get(fac.id)?.stationById.size, row.name).toBe(
        fac.stations.length,
      );
      row.check(fac, routes);
    }
  });
});
