import { beforeEach, describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import { externalUrlAction } from '../../../../../../src/mods/simian-space/model/actions.ts';
import { buildActivity } from '../../../../../../src/mods/simian-space/model/activity/build.ts';
import type {
  ActivityInput,
  ActivityView,
} from '../../../../../../src/mods/simian-space/model/activity/types.ts';
import { buildDemoActivity } from '../../../../../../src/mods/simian-space/model/demo/activity-data.ts';
import { buildDemoSnapshot } from '../../../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { ActivityProps } from '../../../../../../src/mods/simian-space/views/events/activity/screen.ts';
import { mountKit, setupKitTestEnv } from '../../../../../lib/simian-herdr-ui/standin.ts';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  makeFakeContext,
  type RecordedNode,
} from '../../../kit-standin.ts';
import { crowdInput } from '../../../model/activity/crowd.ts';
import { HOUR, localMs } from '../../../model/activity/fixtures.ts';

await setupKitTestEnv();
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import(
  '../../../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { renderActivity } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/screen.ts')
>('views/events/activity/screen.ts');
const { EventsScreenState } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/screen-state.ts')
>('views/events/activity/screen-state.ts');
const { uiTokens } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );

const now = localMs(2026, 6, 16, 9);
const snapshot = buildDemoSnapshot(now);
const index = indexSnapshot(snapshot);
const demo = buildDemoActivity(now, now, snapshot.factories);

function build(input: Partial<ActivityInput> = {}): ActivityView {
  return buildActivity({ ...demo, agents: snapshot.bodies, nowMs: now, range: '24h', ...input });
}

const calls: string[] = [];
beforeEach(() => {
  calls.length = 0;
});

/** The mounted screen; it draws again when the screen asks for it, as the controller does. */
function mount(view: ActivityView | null, overrides: Partial<ActivityProps> = {}) {
  const state = new EventsScreenState();
  let isWorkPending = false;
  const scrolledTo: number[] = [];
  const ui = mountKit(
    (ctx) =>
      renderActivity({
        t: uiTokens(),
        kit: { ...ctx, canvasWidth: 1100 },
        state,
        view,
        readFailure: undefined,
        saveFailure: undefined,
        areRecordsOn: true,
        index,
        selection: { kind: 'none' },
        worlds: undefined,
        nowMs: view?.axis.toMs ?? now,
        width: 1100,
        height: 100_000,
        scroll: { scroll_to_item: (row: number) => scrolledTo.push(row) } as never,
        scrollTop: 0,
        onScrollActivity: () => {},
        actions: {
          refresh: () => {
            calls.push('refresh');
            if (isWorkPending) state.hold(makeFakeContext() as unknown as Context);
          },
          openSettings: () => calls.push('settings'),
          openAgent: (bodyId) => calls.push(`agent ${bodyId}`),
          openFactory: (factoryId) => calls.push(`factory ${factoryId}`),
          openUrl: (url) => calls.push(`url ${url}`),
          pageAction: () => ({ available: true, tooltip: 'Open' }),
        },
        ...overrides,
      }),
    { skin: SIMIAN_SPACE_SKIN, tokens: simianSpaceTokens() },
  );
  const tree = () => ui.rerender() as unknown as RecordedNode;
  const text = () => collectText(tree()).join(' | ');
  return {
    state,
    scrolledTo,
    tree,
    text,
    /** From now on a choice is held until `state.release`, as while its lanes are prepared. */
    holdChoices: () => {
      isWorkPending = true;
    },
    press: (id: string) => {
      if (findById(tree(), id) === null) throw new Error(`nothing is called ${id}`);
      ui.click(id);
    },
  };
}

const entryIds = (root: RecordedNode): string[] => [
  ...(root.idName?.match(/^activity-entry-.*-open$/) ? [root.idName] : []),
  ...root.childNodes.flatMap(entryIds),
];

describe('views/events/activity/screen', () => {
  test('says that it is reading until there is a view', () => {
    expect(mount(null).text()).toContain('Reading the record of the last 14 days');
  });

  test('shows since when, four tiles, six lanes, factories, a legend, and the entries', () => {
    const shown = mount(build()).text();
    for (const words of [
      'While you were away',
      'Since yesterday at 23:45 · 9 h 15 min',
      'Needs you',
      'Turns finished',
      'Merged',
      'Closed',
      '+ 5 more',
      'FACTORIES',
      'Not observed',
      'WHAT HAPPENED, LATEST FIRST',
      'YESTERDAY',
    ]) {
      expect(shown).toContain(words);
    }
  });

  test('a tile shows exactly its evidence, brings it into view, and is taken away by Clear', () => {
    const view = build();
    const ui = mount(view);
    const { data } = view.tiles.merged;
    if (!data.known) throw new Error('the demo factories were read');
    const all = entryIds(ui.tree()).length;
    ui.press('activity-tile-merged');
    expect(calls).toEqual(['refresh']);
    const shown = ui.tree();
    expect(entryIds(shown)).toHaveLength(data.items.count);
    expect(ui.text()).toContain('MERGED, SINCE YESTERDAY 23:45');
    expect(ui.scrolledTo).toHaveLength(1);
    ui.press('activity-clear');
    expect(ui.text()).toContain('WHAT HAPPENED, LATEST FIRST');
    expect(entryIds(ui.tree())).toHaveLength(all);
  });

  test('while a choice is held, the title belongs to the entries that are still drawn', () => {
    const ui = mount(build());
    ui.press('activity-tile-merged');
    const merged = entryIds(ui.tree());
    ui.holdChoices();
    ui.press('activity-tile-closed');
    expect(entryIds(ui.tree())).toEqual(merged);
    expect(ui.text()).toContain('MERGED, SINCE YESTERDAY 23:45');
    expect(ui.text()).not.toContain('CLOSED, SINCE');
    ui.state.release();
    expect(entryIds(ui.tree())).not.toEqual(merged);
    expect(ui.text()).toContain('CLOSED, SINCE YESTERDAY 23:45');
    ui.press('activity-clear');
    expect(ui.text()).toContain('CLOSED, SINCE YESTERDAY 23:45');
    ui.state.release();
    expect(ui.text()).toContain('WHAT HAPPENED, LATEST FIRST');
  });

  test('while a choice is held, the reason for no entries belongs to what is drawn', () => {
    const ui = mount(build({ days: [], factories: [] }));
    ui.press('activity-tile-merged');
    expect(ui.text()).toContain('No factories. Add one in Settings.');
    ui.holdChoices();
    ui.press('activity-tile-finished-turns');
    expect(ui.text()).toContain('No factories. Add one in Settings.');
    ui.press('activity-clear');
    expect(ui.text()).toContain('No factories. Add one in Settings.');
    ui.state.release();
    expect(ui.text()).not.toContain('No factories. Add one in Settings.');
  });

  test('Needs you opens the request that waits longest, and only when it is chosen', () => {
    const view = build();
    const { longestWait } = view.tiles.needsYou;
    if (!longestWait.known) throw new Error('a demo agent waits');
    const lane = view.agentLanes.find((item) => item.key === longestWait.laneKey);
    const bodyId = lane?.now.present ? lane.now.bodyId : 'none';
    const ui = mount(view);
    ui.press('activity-tile-needs-you');
    expect(calls).toEqual([`agent ${bodyId}`, 'refresh']);
    calls.length = 0;
    ui.press('activity-tile-needs-you');
    expect(calls).toEqual(['refresh']);
  });

  test('"more" opens every lane and folds them again', () => {
    const ui = mount(build());
    ui.press('activity-more');
    expect(ui.text()).toContain('Show fewer');
    ui.press('activity-more');
    expect(ui.text()).toContain('+ 5 more');
  });

  test('the buttons of entries open the agent, the request, and the page', () => {
    const view = build();
    const ui = mount(view);
    const press = (find: (entry: ActivityView['entries'][number]) => boolean) => {
      const entry = view.entries.find(find);
      if (entry === undefined) throw new Error('the demo has every kind of entry');
      calls.length = 0;
      ui.press(`activity-entry-${entry.key}-open`);
      return [entry, calls[0]] as const;
    };
    const [merge, opened] = press((entry) => entry.kind === 'merged-pull-request');
    expect(merge.target.kind === 'url' && opened === `url ${merge.target.url}`).toBe(true);
    const [request, reviewed] = press((entry) => entry.kind === 'request');
    expect(request.target.kind === 'agent' && reviewed === `agent ${request.target.bodyId}`).toBe(
      true,
    );
    const label = ui.text();
    for (const word of ['Open', 'Review', 'Agent']) expect(label).toContain(word);
  });

  test('in Demo a merge says why its page is not opened, and a press does nothing', () => {
    const view = build();
    const merge = view.entries.find((entry) => entry.kind === 'merged-pull-request');
    const actions: ActivityProps['actions'] = {
      refresh: () => {},
      openSettings: () => {},
      openAgent: () => {},
      openFactory: () => {},
      openUrl: (url) => calls.push(url),
      // The rule the app uses in Demo, whose addresses are invented.
      pageAction: (url) => externalUrlAction(url, 'demo', false),
    };
    const ui = mount(view, { actions });
    expect(merge?.target.kind).toBe('url');
    expect(collectTooltips(ui.tree()).join(' | ')).toContain('Unavailable in synthetic demo mode');
    ui.press(`activity-entry-${merge?.key}-open`);
    expect(calls).toEqual([]);
  });

  test('with session records off a gap leads to the switch in Settings', () => {
    expect(mount(build()).text()).not.toContain('Turn on “Read session records”');
    const ui = mount(build(), {
      areRecordsOn: false,
      readFailure: 'The record cannot be read.',
      saveFailure: 'What is recorded now cannot be saved.',
    });
    expect(ui.text()).toContain(
      'Not observed. Turn on “Read session records” in Settings to fill this gap.',
    );
    expect(ui.text()).toContain('The record cannot be read.');
    expect(ui.text()).toContain('What is recorded now cannot be saved.');
    expect(collectTooltips(ui.tree())).toContain('Open “Read session records” in Settings');
    ui.press('activity-records-settings');
    expect(calls).toEqual(['settings']);
  });

  test('a first visit says so, and time nobody watched is never a zero', () => {
    const first = mount(build({ days: [], factories: [], lastVisitMs: null })).text();
    expect(first).toContain('First visit');
    expect(first).toContain('Not observed');
    expect(first).toContain('No factories');
    const nobody = mount(build({ days: [], factories: [], agents: [], lastVisitMs: null })).text();
    expect(nobody).toContain('No agent was seen in this time.');
    expect(nobody).toContain('Nothing is known to have happened in this time.');
  });

  test('only what is near the screen is drawn, and the page keeps its height', () => {
    const at = localMs(2026, 6, 16, 19);
    const crowd = buildActivity({
      ...crowdInput(at),
      nowMs: at,
      range: '14d',
      lastVisitMs: at - 9 * HOUR,
    });
    expect(crowd.entries.length).toBeGreaterThan(3_000);
    const heights = (root: RecordedNode): number => {
      const page = findById(root, 'activity-scroll');
      if (page === null) throw new Error('the page scrolls');
      const own = (node: RecordedNode): number => {
        const height = node.calls.findLast((call) => call.method === 'h')?.args[0];
        if (typeof height === 'number') return height;
        return node.childNodes.reduce((sum, child) => sum + own(child), 0);
      };
      return own(page);
    };
    const counts = [0, 2_000, 60_000].map((scrollTop) => {
      const root = mount(crowd, { height: 900, scrollTop }).tree();
      return { entries: entryIds(root).length, height: heights(root) };
    });
    for (const { entries, height } of counts) {
      expect(entries).toBeLessThan(26);
      expect(height).toBe(counts[0]?.height ?? 0);
    }
    expect(counts[2]?.entries).toBeGreaterThan(15);
  });

  test('narrow buttons are icons that keep their words for the tooltip', () => {
    const ui = mount(build(), { width: 380, areRecordsOn: false });
    const words = collectText(ui.tree());
    expect(words).not.toContain('Review');
    expect(words).not.toContain('Settings');
    expect(collectTooltips(ui.tree())).toContain('Open the request');
  });
});
