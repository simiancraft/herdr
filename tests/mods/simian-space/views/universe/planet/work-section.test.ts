import { expect, test } from 'bun:test';
import {
  openingPlace,
  recordStretch,
  recordWindow,
} from '../../../../../../src/mods/simian-space/model/record/record-window.ts';
import { describeWorkHour } from '../../../../../../src/mods/simian-space/model/record/words.ts';
import type {
  WorkOutcome,
  WorkPullRequest,
  WorkRecord,
} from '../../../../../../src/mods/simian-space/model/record/work-record.ts';
import type { WorkSectionProps } from '../../../../../../src/mods/simian-space/views/universe/planet/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  runInHostRender,
} from '../../../kit-standin.ts';
import { lasting } from './lasting.ts';

await installKitStandin();
const { renderWorkSection } = await importMod<{
  renderWorkSection: (props: WorkSectionProps) => RecordedNode;
}>('views/universe/planet/work-section.ts');
const { uiTokens } = await importMod<{ uiTokens: () => WorkSectionProps['t'] }>('ui/tokens.ts');
const { createKitHost } = await import('../../../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { simianSpaceTokens } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);

const MINUTE = 60_000;
/** 12 minutes into an hour. */
const NOW = Date.UTC(2026, 0, 15, 14, 12);
const WIDTH = 290;

const OUTCOMES = {
  merged: { kind: 'merged', atMs: NOW },
  'not-merged': { kind: 'not-merged', asOfMs: NOW },
  'not-known': { kind: 'not-known', reason: 'not-read' },
} as const;
const pull = (name: string, atMs: number, kind: WorkOutcome): WorkPullRequest => ({
  id: name,
  name,
  atMs,
  outcome: OUTCOMES[kind],
  closed: [],
});

function section(pulls: readonly WorkPullRequest[], width = WIDTH, more: Partial<WorkRecord> = {}) {
  const trail = lasting(NOW, 60);
  if (trail.kind !== 'ready') throw new Error('the record was read');
  const stretch = recordStretch(trail.trail, null);
  const window = recordWindow(stretch, openingPlace(stretch));
  const count = (kind: WorkOutcome): number =>
    pulls.filter(({ outcome }) => outcome.kind === kind).length;
  const work: WorkRecord = {
    pulls,
    issues: [],
    counts: {
      merged: count('merged'),
      'not-merged': count('not-merged'),
      'not-known': count('not-known'),
    },
    elsewhere: 0,
    atLeast: false,
    issueCount: 0,
    ...more,
  };
  const host = createKitHost();
  let pointed: number | null = null;
  const draw = (): RecordedNode =>
    runInHostRender(() =>
      renderWorkSection({
        t: uiTokens(),
        label: 'pilot',
        software: 'claude',
        style: { mark: 'circle', color: '#69a7ff' } as unknown as WorkSectionProps['style'],
        width,
        context: {
          host,
          tokens: simianSpaceTokens(),
          skin: SIMIAN_SPACE_SKIN,
          reducedMotion: true,
        },
        stretch,
        window,
        pointedMs: pointed,
        onPoint: (atMs) => {
          pointed = atMs;
        },
        onOpenData: () => {},
        reading: { kind: 'record', value: work },
        written: { value: 954_000, helpers: 286_000, atLeast: true },
      }),
    );
  /** Reads the hour under a place with the pointer. */
  const readAt = (px: number): string => {
    const at = { position: { x: px, y: 5 }, local_position: { x: px, y: 5 }, modifiers: {} };
    const plot = findById(draw(), 'planet-work-rows-plot');
    const move = plot?.calls.find(({ method }) => method === 'on_mouse_move')?.args.at(-1);
    (move as (event: unknown, cx: unknown) => void)(at, { notify: () => {} });
    return collectText(findById(draw(), 'planet-work-reading') as RecordedNode).join('');
  };
  const pointAt = (atMs: number | null): void => {
    pointed = atMs;
  };
  return { draw, readAt, pointAt, stretch, window, work };
}

/** Where the count of a mark starts, which is as far beside the mark for each of them. */
function countLeft(root: RecordedNode, id: string): number {
  const count = findById(root, `planet-work-rows-count-${id}`);
  return Number(count?.calls.find(({ method }) => method === 'left')?.args[0]);
}

test('ten in one minute at the right end are one mark with a count, in their hour', () => {
  const ten = Array.from({ length: 10 }, (_unused, at) =>
    pull(`#${at + 1}`, NOW - MINUTE, 'merged'),
  );
  const { draw, readAt, stretch, work } = section(ten);
  const left = countLeft(draw(), '#1');
  expect(collectText(findById(draw(), 'planet-work-rows-count-#1') as RecordedNode).join('')).toBe(
    '10',
  );
  expect(left + 14).toBeLessThanOrEqual(WIDTH);
  // Without room beside it, the count of two digits stands in place of the mark.
  expect(readAt(left + 7)).toBe(describeWorkHour(stretch, work, NOW - MINUTE));
});

test('under the heading stands what the picture shows, and only the heading has the whole session', () => {
  const day = 24 * 60 * MINUTE;
  const old = [
    pull('#1', NOW - day, 'merged'),
    pull('#2', NOW - day, 'merged'),
    pull('#3', NOW - day, 'not-merged'),
  ];
  const textOf = (root: RecordedNode, id: string): string =>
    collectText(findById(root, id) as RecordedNode).join('');
  const some = section([...old, pull('#4', NOW - 200 * MINUTE, 'merged')]).draw();
  expect(textOf(some, 'planet-work-key')).toBe('1 merged');
  expect(textOf(some, 'planet-work-numbers')).toBe(
    '≥954k tokens written, ≥286k of them by helpers · 3 pull requests merged in the whole session',
  );
  const none = section(old).draw();
  expect(textOf(none, 'planet-work-key')).toBe('None in these hours');
  // The row the section is about stays; one without a mark in these hours is left out.
  const rows = (root: RecordedNode): readonly string[] =>
    ['Merged', 'Not merged', 'Not known if merged', 'Issues closed'].filter((label) =>
      collectText(findById(root, 'planet-work-rows') as RecordedNode).includes(label),
    );
  expect(rows(none)).toEqual(['Merged']);
  expect(rows(section([pull('#5', NOW - 200 * MINUTE, 'not-merged')]).draw())).toEqual([
    'Merged',
    'Not merged',
  ]);
  for (const root of [some, none])
    expect(lastCallArg(findById(root, 'planet-work-plot') as RecordedNode, 'h')).toBe(144);
});

test('outcomes that alternate within half an hour all stand in that hour', () => {
  const from = NOW - 192 * MINUTE;
  const kinds: readonly WorkOutcome[] = ['merged', 'not-merged', 'not-known'];
  const six = Array.from({ length: 6 }, (_unused, at) =>
    pull(`#${at}`, from + at * 5 * MINUTE, kinds[at % 3] ?? 'merged'),
  );
  const { draw, readAt, stretch, work } = section(six);
  const lefts = ['#0', '#1', '#2'].map((id) => countLeft(draw(), id));
  expect(new Set(lefts).size).toBe(1);
  const words = describeWorkHour(stretch, work, from);
  expect(words).toContain('#0');
  expect(readAt((lefts[0] ?? 0) - 8)).toBe(words);
});

const textOf = (root: RecordedNode, id: string): string =>
  collectText(findById(root, id) as RecordedNode).join('');

test('the words for a mark are whole at every width, as are the numbers of the session on a phone', () => {
  const at = NOW - 190 * MINUTE;
  const long = (number: number): WorkPullRequest => ({
    ...pull(`nebula-factory#${number}`, at, 'merged'),
    closed: [`nebula-factory#${number + 50}`],
  });
  for (let width = 258; width < 1500; width += 13) {
    const { draw, pointAt } = section([long(407), long(409)], width, {
      elsewhere: 12,
      atLeast: true,
    });
    pointAt(at);
    const words = textOf(draw(), 'planet-work-reading');
    expect([width, words]).toEqual([
      width,
      expect.stringMatching(
        /nebula-factory#407 merged \w+ \d\d:\d\d, closed #457 · #409 merged \w+ \d\d:\d\d, closed #459$/,
      ),
    ]);
    if (width < 480)
      expect(textOf(draw(), 'planet-work-numbers')).toMatch(
        /· 12 more in other repositories in the whole session$/,
      );
  }
});

test('a full hour is read in the hour that begins there, in the words and on the line', () => {
  const { draw, pointAt, window } = section([pull('#1', NOW - 200 * MINUTE, 'merged')], 900);
  const hour = Math.ceil(window.fromMs / (60 * MINUTE)) * 60 * MINUTE + 3 * 60 * MINUTE;
  const lineAt = (atMs: number) => {
    pointAt(atMs);
    const root = draw();
    return [
      lastCallArg(findById(root, 'planet-work-rows-guide') as RecordedNode, 'left'),
      textOf(root, 'planet-work-reading'),
    ];
  };
  expect(lineAt(hour)).toEqual(lineAt(hour + 30 * MINUTE));
  expect(lineAt(hour - 1)).not.toEqual(lineAt(hour));
});
