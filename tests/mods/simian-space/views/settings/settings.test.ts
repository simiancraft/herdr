import { afterEach, describe, expect, test } from 'bun:test';
import { CutRender } from '../../../../../src/lib/simian-herdr-ui/adapter/cut-render.ts';
import {
  ABOUT_LINKS,
  ABOUT_TITLE,
  ABOUT_TRIGGER_ID,
} from '../../../../../src/mods/simian-space/model/about.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { keyToIntent } from '../../../../../src/mods/simian-space/model/focus/keys.ts';
import { buildFocusPath } from '../../../../../src/mods/simian-space/model/focus/path.ts';
import { MEASURE_MEMORY_ID } from '../../../../../src/mods/simian-space/model/format/loads.ts';
import {
  AGENT_USAGE_RETRY_SAVE_ID,
  AGENT_USAGE_SAVE_ERROR_MESSAGE,
  AGENT_USAGE_SWITCH_ID,
} from '../../../../../src/mods/simian-space/model/format/usage.ts';
import { guideHistory } from '../../../../../src/mods/simian-space/model/guide.ts';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import {
  destinationHint,
  destinationShortcutKey,
  NAV_DESTINATIONS,
} from '../../../../../src/mods/simian-space/model/nav/destinations.ts';
import {
  DEFAULT_SETTINGS_SECTION,
  resolveSettingsSection,
  SETTINGS_SECTIONS,
  visibleSettingsSections,
} from '../../../../../src/mods/simian-space/model/nav/settings.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  inputMock,
  installKitStandin,
  makeFakeContext,
  makeFakeInputState,
  type RecordedNode,
  resetHerdrMock,
  scrollMock,
} from '../../kit-standin.ts';
import { drawnComponents, until } from '../../settle.ts';

await installKitStandin();

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SimianSpace } = await importMod<{
  default: new (options?: {
    openUrl?: (url: string, cx: unknown) => { error: string | null };
  }) => SimianSpaceInstance;
}>('main.ts');

function clickNode(root: RecordedNode, id: string, cx = makeFakeContext()): void {
  const node = findById(root, id);
  expect(node, `expected clickable node #${id}`).not.toBeNull();
  node?.onClick?.({ click_count: 1 }, cx);
}

/** What Settings > Data says about the agents that report, or nothing on another page. */
function coverageText(view: SimianSpaceInstance): string {
  const node = findById(view.render(), 'settings-data-coverage');
  return node === null ? '' : collectText(node).join(' ');
}

/** Whether the file with the switch for agent usage says `isEnabled`. */
function isUsageSaved(files: ReadonlyMap<string, string>, isEnabled: boolean): boolean {
  const text = files.get('/virtual-home/data/simian-space/agent-usage.json') ?? '';
  return text.includes(`"enabled":${isEnabled}`);
}

afterEach(() => {
  resetHerdrMock();
});

describe('NAV_DESTINATIONS single source of truth', () => {
  test('rail, number keys, and focus path all derive from the same 6-entry destination table', () => {
    expect(NAV_DESTINATIONS.map((d) => d.id)).toEqual([
      'universe',
      'tree',
      'factories',
      'agents',
      'events',
      'settings',
    ]);

    // 1. Number keys 1..6 match NAV_DESTINATIONS in order.
    for (let i = 0; i < NAV_DESTINATIONS.length; i += 1) {
      const dest = NAV_DESTINATIONS[i];
      if (!dest) continue;
      expect(
        keyToIntent(destinationShortcutKey(i), false, {
          textFieldFocused: false,
          canGoBack: false,
          activeTab: 'universe',
        }),
      ).toEqual({ kind: 'shortcut', target: { kind: 'tab', tab: dest.id } });
    }
    expect(
      keyToIntent(String(NAV_DESTINATIONS.length + 1), false, {
        textFieldFocused: false,
        canGoBack: false,
        activeTab: 'universe',
      }),
    ).toEqual({ kind: 'none' });

    // 2. FocusPath shell:tabs matches NAV_DESTINATIONS in exact order and hints.
    const snapshot = buildDemoSnapshot(1_760_000_000_000);
    const path = buildFocusPath({
      snapshot,
      index: indexSnapshot(snapshot),
      tab: 'universe',
      scale: 'all',
      scan: 'activity',
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      replayEventId: null,
      actionNotice: null,
      modePresentation: shellModePresentation('demo'),
      railWidth: 224,
      canvasWidth: 1000,
      canvasHeight: 700,
    });
    const tabsStop = path.stops.find((s) => s.id === 'shell:tabs');
    expect(tabsStop?.members.map((m) => m.id)).toEqual(NAV_DESTINATIONS.map((d) => `nav-${d.id}`));
    expect(tabsStop?.members.map((m) => m.hint)).toEqual(
      NAV_DESTINATIONS.map((d, idx) => destinationHint(d, idx)),
    );

    // 3. Rendered left rail matches NAV_DESTINATIONS in exact order with no debug or components tabs.
    herdrMock.props = () => ({ demo: true });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const root = view.render();
      const navIds = findNodes(root, (n) => n.idName?.startsWith('nav-') === true).map(
        (n) => n.idName,
      );
      expect(navIds).toEqual(NAV_DESTINATIONS.map((d) => `nav-${d.id}`));
      expect(findById(root, 'nav-debug')).toBeNull();
      expect(findById(root, 'nav-components')).toBeNull();
    } finally {
      view.close(cx);
    }
  });
});

describe('Settings screen and sections', () => {
  test('declares planned sections in order', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.id)).toEqual([
      'factories',
      'backgrounds',
      'components',
      'data',
      'guide',
      'about',
    ]);
    expect(visibleSettingsSections().map((s) => s.id)).toEqual([
      'factories',
      'backgrounds',
      'components',
      'data',
      'guide',
      'about',
    ]);
    expect(DEFAULT_SETTINGS_SECTION).toBe('factories');
    expect(resolveSettingsSection('factories')).toBe('factories');
    expect(resolveSettingsSection('backgrounds')).toBe('backgrounds');
    expect(resolveSettingsSection('data')).toBe('data');
    expect(resolveSettingsSection('guide')).toBe('guide');
    expect(resolveSettingsSection('about')).toBe('about');
  });

  test('switches sections with Back history, preserves Components search, renders the interactive Guide, and opens About via footer i', async () => {
    const openedUrls: string[] = [];
    let nextOpenError: string | null = null;
    herdrMock.props = () => ({ demo: true, overlay: 'ov-nav1' });
    const cx = makeFakeContext();
    const view = new SimianSpace({
      openUrl: (url) => {
        openedUrls.push(url);
        return { error: nextOpenError };
      },
    });
    view.init({}, cx);
    try {
      // Start on Universe; click footer "i" -> opens Settings at About as a page (not a modal).
      let root = view.render();
      clickNode(root, ABOUT_TRIGGER_ID, cx);
      root = view.render();
      expect(findById(root, 'settings-screen-root')).not.toBeNull();
      expect(findById(root, 'settings-about-section')).not.toBeNull();
      expect(findById(root, 'settings-sec-factories')).not.toBeNull();
      expect(findById(root, 'settings-sec-backgrounds')).not.toBeNull();
      expect(findById(root, 'view-title')?.srcPath).toBe('mods/simian-space/title-settings.svg');
      expect(
        findById(root, 'settings-about-title')?.calls.some(
          (c) => c.method === 'accessibility_label' && c.args[0] === ABOUT_TITLE,
        ),
      ).toBe(true);

      // Clicking an About link opens its URL; an error renders inline and clears when leaving About.
      clickNode(root, 'about-github', cx);
      root = view.render();
      expect(openedUrls).toEqual(['https://github.com/simiancraft/herdr']);
      expect(findById(root, 'about-open-error')).toBeNull();

      nextOpenError = 'No default browser configured';
      clickNode(root, 'about-home', cx);
      root = view.render();
      expect(findById(root, 'about-open-error')).not.toBeNull();
      expect(collectText(findById(root, 'about-open-error') as RecordedNode).join(' ')).toContain(
        'No default browser configured',
      );

      // Switch to Guide with three setup steps and seven links to screens.
      clickNode(root, 'settings-sec-guide', cx);
      root = view.render();
      const guideSection = findById(root, 'settings-guide-section') as RecordedNode;
      expect(guideSection).not.toBeNull();
      expect(collectText(guideSection).join(' ')).toContain('Drag to pan.');
      expect(findNodes(guideSection, (n) => n.onClick !== null)).toHaveLength(10);

      // Switch to Components -> Components screen + search live inside Settings.
      clickNode(root, 'settings-sec-components', cx);
      root = await drawnComponents(view);
      expect(findById(root, 'components-screen-root')).not.toBeNull();
      const searchEditor = findById(root, 'components-search-editor');
      expect(searchEditor).not.toBeNull();
      searchEditor?.mouseDown.get('left')?.({}, cx);
      root = view.render();
      const searchState = inputMock.created.at(-1);
      searchState?.set_value('flow');
      searchState?.emit('change', {}, cx);
      root = view.render();
      expect(findById(root, 'components-entry-flow-graph')).not.toBeNull();

      // Back pops through history: Components -> Guide -> About (error cleared!) -> Universe.
      clickNode(root, 'top-back', cx);
      root = view.render();
      expect(findById(root, 'settings-guide-section')).not.toBeNull();

      clickNode(root, 'top-back', cx);
      root = view.render();
      expect(findById(root, 'settings-about-section')).not.toBeNull();
      expect(findById(root, 'about-open-error')).toBeNull();

      clickNode(root, 'top-back', cx);
      root = view.render();
      expect(findById(root, 'settings-screen-root')).toBeNull();

      // Settings opens on Factories. Returning to Components retains its search.
      root.onKeyDown?.({ key: '6', is_held: false }, cx);
      root = view.render();
      expect(findById(root, 'settings-screen-root')).not.toBeNull();
      expect(findById(root, 'registered-factories')).not.toBeNull();
      clickNode(root, 'settings-sec-components', cx);
      root = view.render();
      expect(findById(root, 'components-entry-flow-graph')).not.toBeNull();
    } finally {
      view.close(cx);
    }
  });

  test('navigates Settings sections and About links with the keyboard and handles 900 px narrow layout', () => {
    const openedUrls: string[] = [];
    herdrMock.props = () => ({
      demo: true,
      overlay: 'ov-nav1-kbd',
      tab: 'settings',
      section: 'about',
    });
    const cx = makeFakeContext();
    const view = new SimianSpace({
      openUrl: (url) => {
        openedUrls.push(url);
        return { error: null };
      },
    });
    view.init({}, cx);
    try {
      let root = view.render();
      // Narrow 900 px window renders cleanly with About section and all four links.
      root.onSizeChange?.({ width: 900, height: 700 }, cx);
      root = view.render();
      expect(findById(root, 'settings-about-section')).not.toBeNull();
      for (const link of ABOUT_LINKS) {
        expect(findById(root, link.id)).not.toBeNull();
      }

      // Tab forward to settings:about-links, move Down to GitHub, and activate with Enter.
      const tabNext = root.onActions.get('simian-space:focus-next');
      let landedOnAboutHome = false;
      for (let i = 0; i < 16; i += 1) {
        tabNext?.({ action: 'simian-space:focus-next' }, cx);
        root = view.render();
        const homeNode = findById(root, 'about-home');
        if (homeNode && findById(homeNode, 'keyboard-focus-mark') !== null) {
          landedOnAboutHome = true;
          break;
        }
      }
      expect(landedOnAboutHome).toBe(true);
      expect(findById(root, 'about-focus-destination')).not.toBeNull();

      root.onKeyDown?.({ key: 'arrowdown', is_held: false }, cx);
      root = view.render();
      expect(
        findById(findById(root, 'about-github') as RecordedNode, 'keyboard-focus-mark'),
      ).not.toBeNull();

      root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
      root = view.render();
      expect(openedUrls).toEqual(['https://github.com/simiancraft/herdr']);
    } finally {
      view.close(cx);
    }
  });

  test('shows Off in Live when switch is off, navigates to Settings > Data from Agents banner and agent details, and toggles live reading', async () => {
    const files = new Map<string, string>();
    const nowMs = 1_798_700_000_000;
    herdrMock.checking = () => false;
    herdrMock.appHome = () => '/virtual-home';
    herdrMock.props = () => ({ demo: false, overlay: 'ov-feed2', tab: 'agents' });
    herdrMock.machines = () => [{ name: null, layout: 'ready' }];
    herdrMock.spaces = () => [
      { id: 'sp-1', name: 'Core', named: true, folder: '/work', machine: null, active: true },
    ];
    herdrMock.terminals = () => [
      {
        address: 't1',
        state: 'live',
        name: 'Claude Lead',
        status: 'working',
        status_ms: nowMs - 30_000,
        report: { app: 'claude-code', state: 'working', msg: 'Checking diffs' },
        program: { name: 'claude' },
        space: 'sp-1',
      },
      {
        address: 't2',
        state: 'live',
        name: 'Codex Shared',
        status: 'working',
        status_ms: nowMs - 20_000,
        report: { app: 'codex', state: 'working', msg: 'Reviewing' },
        program: { name: 'codex' },
        space: 'sp-1',
      },
    ];
    herdrMock.agents = () => [];
    herdrMock.panes = () => [];
    herdrMock.readTextFile = (path: string) => Promise.resolve(files.get(path) ?? null);
    herdrMock.writeTextFile = (path: string, content: string) => {
      files.set(path, content);
      return Promise.resolve(null);
    };
    herdrMock.hc = (args: readonly string[]) => {
      const addr = args[1];
      const pid = addr === 't1' ? 4101 : 5101;
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({ created_ms: nowMs - 600_000, foreground: { pid } }),
        stderr: '',
      });
    };
    herdrMock.exec = () =>
      Promise.resolve({
        code: 0,
        stdout: `4101 ${nowMs - 5_000} 142000 - ${nowMs - 10_000}:9000\n`,
        stderr: '',
      });

    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      // Nothing is saved yet, so the reading is off.
      await until(
        () => findById(view.render(), 'agents-usage-off-link') !== null,
        'the reading is known to be off',
      );
      let root = view.render();

      // 1. Agents tab shows the clickable "Read session records" line above the list,
      //    and carousel tiles show "Off" as a non-clickable word.
      const banner = findById(root, 'agents-usage-off-link');
      expect(banner).not.toBeNull();
      expect(collectText(banner as RecordedNode)).toEqual([
        'Read session records · Off · Settings › Data',
      ]);
      expect(collectText(findById(root, 'agent-tile-planet:t1') as RecordedNode)).toContain('Off');

      // Clicking the banner above the Agents list opens Settings > Data.
      clickNode(root, 'agents-usage-off-link', cx);
      root = view.render();
      expect(findById(root, 'settings-data-section')).not.toBeNull();
      const dataText = collectText(findById(root, 'settings-data-scroll') as RecordedNode).join(
        ' ',
      );
      expect(dataText).toContain('Read session records');
      expect(dataText).toContain('finished turns, and when agents messaged each other');
      expect(dataText).toContain('256 KB blocks');
      expect(dataText).toContain('never leave the filter script');
      expect(dataText).toContain('shared background service');
      expect(dataText).toContain('Off · 0 of 2 agents reporting');

      // 2. Navigate Back to Agents, select agent t1 to open details, and click "Off" in details -> Settings > Data.
      clickNode(root, 'top-back', cx);
      root = view.render();
      const listNode = findById(root, 'agents-list');
      listNode?.onItemClick?.('planet:t1', cx);
      root = view.render();
      const inspOff = findById(root, 'insp-open-usage-settings');
      expect(inspOff).not.toBeNull();
      expect(collectText(inspOff as RecordedNode)).toContain('Off');
      clickNode(root, 'insp-open-usage-settings', cx);
      root = view.render();
      expect(findById(root, 'settings-data-section')).not.toBeNull();

      // 3. Click the kit switch to enable live token and context reading.
      clickNode(root, AGENT_USAGE_SWITCH_ID, cx);
      await until(
        () =>
          isUsageSaved(files, true) && coverageText(view).includes('1 reporting · 1 not reporting'),
        'the switch is saved, and one of two agents reports',
      );
      root = view.render();
      expect(files.get('/virtual-home/data/simian-space/agent-usage.json')).toContain(
        '"enabled":true',
      );
      const enabledDataText = collectText(
        findById(root, 'settings-data-coverage') as RecordedNode,
      ).join(' ');
      expect(enabledDataText).toContain('1 reporting · 1 not reporting (2 live agents)');
      expect(enabledDataText).toContain('1 agent reporting token and context numbers');
      expect(enabledDataText).toContain('shared background service');

      // Back restores Agents and the selected agent's details, now showing 142k instead of Off!
      clickNode(root, 'top-back', cx);
      root = view.render();
      expect(findById(root, 'agents-usage-off-link')).toBeNull();
      expect(findById(root, 'insp-open-usage-settings')).toBeNull();
      expect(
        collectText(findById(root, 'inspector-body-scroll') as RecordedNode).join(' '),
      ).toContain('142k');

      // 4. Return to Settings > Data and toggle back off via keyboard Enter on settings:data-usage.
      clickNode(root, 'nav-settings', cx);
      root = view.render();
      clickNode(root, 'settings-sec-data', cx);
      root = view.render();
      const tabNext = root.onActions.get('simian-space:focus-next');
      let landedOnSwitch = false;
      for (let i = 0; i < 16; i += 1) {
        tabNext?.({ action: 'simian-space:focus-next' }, cx);
        root = view.render();
        if (collectText(root).some((s) => s.includes('Read session records ·'))) {
          landedOnSwitch = true;
          break;
        }
      }
      expect(landedOnSwitch).toBe(true);
      root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
      await until(
        () =>
          isUsageSaved(files, false) &&
          coverageText(view).includes('Off · 0 of 2 agents reporting'),
        'the switch is saved, and the reading is off again',
      );
      root = view.render();
      expect(files.get('/virtual-home/data/simian-space/agent-usage.json')).toContain(
        '"enabled":false',
      );
      expect(
        collectText(findById(root, 'settings-data-coverage') as RecordedNode).join(' '),
      ).toContain('Off · 0 of 2 agents reporting');
    } finally {
      view.close(cx);
    }
  });

  test('the loads card measures the script memory only on a press, by pointer and by keyboard, in Demo too', () => {
    for (const demo of [true, false]) {
      herdrMock.props = () => ({ demo, overlay: 'ov-loads', tab: 'settings', section: 'data' });
      const cx = makeFakeContext();
      const view = new SimianSpace();
      view.init({}, cx);
      const text = (id: string) =>
        collectText(findById(view.render(), id) as RecordedNode).join(' ');
      try {
        expect(text('settings-data-load-count')).toMatch(/^Loaded once since Herdr started/);
        expect(text('settings-data-last-load')).toMatch(/^Last loaded .* ago$/);
        expect(text('settings-data-memory-left')).toBe('Script memory left: not measured');
        scrollMock.inspectorScrollToCalls.length = 0;
        if (demo) clickNode(view.render(), MEASURE_MEMORY_ID, cx);
        else {
          const hinted = () =>
            collectText(view.render()).some((s) => s.includes('Measure the script memory left'));
          for (let i = 0; i < 20 && !hinted(); i += 1)
            view.render().onActions.get('simian-space:focus-next')?.(
              { action: 'simian-space:focus-next' },
              cx,
            );
          expect(hinted()).toBe(true);
          scrollMock.inspectorScrollToCalls.length = 0;
          view.render().onKeyDown?.({ key: 'enter', is_held: false }, cx);
        }
        // The reading is longer than the words before it: the card comes back into view.
        expect(scrollMock.inspectorScrollToCalls).toEqual([1]);
        expect(text('settings-data-memory-left')).toMatch(/MB for all mods of this window/);
      } finally {
        view.close(cx);
      }
    }
  });

  test('shows save error notice with Try again when On or Off write fails on Settings > Data and removes it after a successful save', async () => {
    const files = new Map<string, string>();
    let failWrites = true;
    const nowMs = 1_798_850_000_000;
    herdrMock.checking = () => false;
    herdrMock.appHome = () => '/virtual-home';
    herdrMock.props = () => ({
      demo: false,
      overlay: 'ov-feed2-save',
      tab: 'settings',
      section: 'data',
    });
    herdrMock.machines = () => [{ name: null, layout: 'ready' }];
    herdrMock.spaces = () => [
      { id: 'sp-1', name: 'Core', named: true, folder: '/work', machine: null, active: true },
    ];
    herdrMock.terminals = () => [
      {
        address: 't1',
        state: 'live',
        name: 'Claude Lead',
        status: 'working',
        status_ms: nowMs - 30_000,
        report: { app: 'claude-code', state: 'working', msg: 'Checking diffs' },
        program: { name: 'claude' },
        space: 'sp-1',
      },
    ];
    herdrMock.agents = () => [];
    herdrMock.panes = () => [];
    herdrMock.readTextFile = (path: string) => Promise.resolve(files.get(path) ?? null);
    herdrMock.writeTextFile = (path: string, content: string) => {
      if (failWrites) {
        return Promise.reject(new Error('Disk write failed'));
      }
      files.set(path, content);
      return Promise.resolve(null);
    };
    herdrMock.hc = () =>
      Promise.resolve({
        code: 0,
        stdout: JSON.stringify({ created_ms: nowMs - 600_000, foreground: { pid: 4101 } }),
        stderr: '',
      });
    herdrMock.exec = () =>
      Promise.resolve({
        code: 0,
        stdout: `4101 ${nowMs - 5_000} 142000 - ${nowMs - 10_000}:9000\n`,
        stderr: '',
      });

    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      await until(
        () => coverageText(view).includes('Off · 0 of 1 agent reporting'),
        'the reading is known to be off',
      );
      let root = view.render();
      expect(findById(root, 'settings-data-save-error')).toBeNull();

      // 1. Switch On while write fails -> shows exact message + Try again, and reading applies in this window.
      clickNode(root, AGENT_USAGE_SWITCH_ID, cx);
      await until(
        () =>
          findById(view.render(), 'settings-data-save-error') !== null &&
          coverageText(view).includes('1 reporting · 0 not reporting'),
        'the notice is there, and the agent reports',
      );
      root = view.render();
      const errBanner = findById(root, 'settings-data-save-error');
      expect(errBanner).not.toBeNull();
      expect(collectText(errBanner as RecordedNode).join(' ')).toContain(
        AGENT_USAGE_SAVE_ERROR_MESSAGE,
      );
      expect(findById(root, AGENT_USAGE_RETRY_SAVE_ID)).not.toBeNull();
      expect(
        collectText(findById(root, 'settings-data-coverage') as RecordedNode).join(' '),
      ).toContain('1 reporting · 0 not reporting');

      // 2. Allow write and click Try again -> saves enabled: true and removes the notice.
      failWrites = false;
      clickNode(root, AGENT_USAGE_RETRY_SAVE_ID, cx);
      await until(
        () =>
          isUsageSaved(files, true) && findById(view.render(), 'settings-data-save-error') === null,
        'the switch is saved, and the notice is gone',
      );
      root = view.render();
      expect(findById(root, 'settings-data-save-error')).toBeNull();
      expect(findById(root, AGENT_USAGE_RETRY_SAVE_ID)).toBeNull();
      expect(files.get('/virtual-home/data/simian-space/agent-usage.json')).toContain(
        '"enabled":true',
      );

      // 3. Switch Off while write fails -> shows notice + Try again, stays Off in window, and clears when saved.
      failWrites = true;
      clickNode(root, AGENT_USAGE_SWITCH_ID, cx);
      await until(
        () => findById(view.render(), 'settings-data-save-error') !== null,
        'the notice is there after a failed save',
      );
      root = view.render();
      expect(findById(root, 'settings-data-save-error')).not.toBeNull();
      expect(
        collectText(findById(root, 'settings-data-coverage') as RecordedNode).join(' '),
      ).toContain('Off · 0 of 1 agent reporting');

      failWrites = false;
      clickNode(root, AGENT_USAGE_RETRY_SAVE_ID, cx);
      await until(
        () =>
          isUsageSaved(files, false) &&
          findById(view.render(), 'settings-data-save-error') === null,
        'the switch is saved, and the notice is gone',
      );
      root = view.render();
      expect(findById(root, 'settings-data-save-error')).toBeNull();
      expect(files.get('/virtual-home/data/simian-space/agent-usage.json')).toContain(
        '"enabled":false',
      );
    } finally {
      view.close(cx);
    }
  });
});

test('board discovery selects cards once and keeps secondary commands behind More', async () => {
  const { renderRegistration } = await importMod<{
    renderRegistration: (...args: unknown[]) => RecordedNode;
  }>('runtime/registration-view.ts');
  const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
  const snapshot = { ...buildDemoSnapshot(1760000000000), mode: 'live', factories: [] };
  const entries = ['A', 'B', 'C'].map((id, i) => ({
    id,
    name: `Observatory ${id}`,
    url: `https://github.com/orgs/example/projects/${i + 1}`,
    machine: null,
  }));
  const found = [
    {
      name: 'Sky survey',
      owner: 'example',
      checked: false,
      url: 'https://github.com/orgs/example/projects/6',
    },
  ];
  const changes: unknown[] = [];
  const state = {
    machine: null,
    register: { entries },
    lastRead: new Map(),
    found,
    discoveryWarning: 'Partial results',
    draft: '',
    save: (change: unknown) => changes.push(change),
  };
  const draw = (width: number) =>
    renderRegistration(
      uiTokens(),
      state,
      snapshot,
      makeFakeInputState(),
      undefined,
      () => {},
      1760000000000,
      undefined,
      width,
    );
  const wide = draw(1000);
  expect(findById(wide, 'registration-incomplete')).not.toBeNull();
  expect(findById(wide, 'registration-field')).not.toBeNull();
  expect(findById(wide, 'registration-check-A')).not.toBeNull();
  expect(findById(wide, 'registration-remove-A')).toBeNull();
  expect(findById(wide, 'registration-batch')).toBeNull();
  expect(collectText(wide)).not.toContain('Add selected (0)');
  clickNode(wide, 'registration-pick-0');
  expect(found[0]?.checked).toBe(true);
  const picked = draw(440);
  expect(findById(picked, 'registration-batch')).not.toBeNull();
  expect(collectText(picked)).toContain('Add selected (1)');
  clickNode(picked, 'registration-batch');
  expect(changes).toEqual([
    { kind: 'batch', boards: [{ name: 'Sky survey', url: found[0]?.url, machine: null }] },
  ]);
  clickNode(picked, 'registration-more-A');
  const menu = findById(draw(440), 'registration-menu-A') as RecordedNode;
  expect(collectText(menu)).toEqual(['Pause', 'Rename', 'Remove']);
  clickNode(menu, 'registration-pause-A');
  expect(changes.at(-1)).toEqual({ kind: 'pause', id: 'A', paused: true });
  expect(findById(draw(440), 'registration-menu-A')).toBeNull();
});

test('renders Board of <login>, discovered repos, repository cards with stepper/stops, and Confirm AlertDialog with focus on Cancel', async () => {
  const { renderProvisionConfirmDialog, renderRegistration } = await importMod<{
    renderProvisionConfirmDialog: (...args: unknown[]) => RecordedNode | null;
    renderRegistration: (...args: unknown[]) => RecordedNode;
  }>('runtime/registration-view.ts');
  const { RepoProvisioning } = await importMod<{
    RepoProvisioning: new () => {
      dialogHost: { focusedPartAddress: () => string | null };
      register: {
        skillDirs: [];
        entries: Array<{
          id: string;
          repository: string;
          machine: string | null;
          folder: string | null;
          phase: 'added' | 'creating' | 'lanes-missing';
          lockedAtMs: number | null;
        }>;
        revision: null;
        unreadable?: Array<{ list: 'entries'; index: number; raw: unknown; reason: string }>;
      };
      confirm: unknown;
      copiedKey: string;
      lastWarning: { kind: string; sentence: string; nextStep: string } | null;
      stepByRepo: Map<string, string>;
      checkingByRepo: Set<string>;
      stopByRepo: Map<
        string,
        { kind: string; sentence: string; nextStep: string; command?: string }
      >;
      checkoutChoicesByRepo: Map<string, Array<{ folder: string; isMainWorktree: boolean }>>;
      entries: unknown[];
      isRunningLocally: (id: string) => boolean;
      copyCommand: (key: string, cmd: string, cx: unknown) => void;
    };
  }>('runtime/repo-provisioning.ts');
  const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');

  const prov = new RepoProvisioning();
  prov.register = {
    skillDirs: [],
    revision: null,
    entries: [
      {
        id: 'r-1',
        repository: 'example/aurora',
        machine: null,
        folder: '/work/aurora',
        phase: 'added',
        lockedAtMs: null,
      },
      {
        id: 'r-2',
        repository: 'example/no-cfg',
        machine: null,
        folder: '/work/no-cfg',
        phase: 'added',
        lockedAtMs: null,
      },
      {
        id: 'r-3',
        repository: 'example/lanes-left',
        machine: null,
        folder: '/work/lanes-left',
        phase: 'lanes-missing',
        lockedAtMs: null,
      },
    ],
  };
  prov.stopByRepo.set('r-1', {
    kind: 'missing-scope',
    sentence: 'The GitHub token on This machine does not have the project scope.',
    nextStep: 'Run this command, then try again.',
    command: 'gh auth refresh -h github.com -s project',
  });
  prov.stopByRepo.set('r-2', {
    kind: 'no-config',
    sentence: 'This repository does not have burn-down-github-issues.config.ts yet.',
    nextStep: 'Run skill adoption first.',
  });
  prov.confirm = {
    entryId: 'r-1',
    repository: 'example/aurora',
    machine: null,
    machineLabel: 'This machine',
    folder: '/work/aurora',
    skillDir: '/skills/bd',
    ring: 'cancel',
    dryRun: {
      title: 'aurora_burndown_operator',
      owner: 'example',
      repo: 'example/aurora',
      scopes: ['project', 'repo'],
      canWriteProject: true,
      operator: 'operator',
      exists: null,
      created: null,
      notLinkedReason: null,
    },
  };

  const copied: string[] = [];
  const state = {
    machine: null,
    register: { entries: [] },
    lastRead: new Map(),
    found: [
      {
        name: 'harbor_burndown_coworker',
        owner: 'example',
        checked: false,
        url: 'https://github.com/orgs/example/projects/7',
        otherOperator: 'coworker',
      },
    ],
    pendingRepos: [
      { repository: 'example/pending-repo', url: 'https://github.com/example/pending-repo' },
    ],
    provisioning: prov,
    discoveryWarning: '',
    draft: 'example/new-repo',
    busy: false,
    message: '',
    save: () => {},
    cancelRepositorySetup: () => {
      prov.confirm = null;
    },
    queueConfirmedSetup: () => {},
    confirmRepositorySetup: () => {},
  };

  const snapshot = { ...buildDemoSnapshot(1760000000000), mode: 'live', factories: [] };
  const root = renderRegistration(
    uiTokens(),
    state,
    snapshot,
    makeFakeInputState(),
    undefined,
    () => {},
    1760000000000,
    undefined,
    1100,
  );
  const text = collectText(root).join(' ');
  expect(text).toContain('Add');
  expect(findById(root, 'registration-batch')).toBeNull();
  expect(text).toContain('Board of coworker');
  expect(text).toContain('example/pending-repo');
  expect(text).toContain('Added, board not created yet');
  expect(text).toContain('gh auth refresh -h github.com -s project');
  // r-2 (no-config) has NO Set up board button.
  expect(findById(root, 'registration-setup-repo-r-2')).toBeNull();
  // r-3 (lanes-missing) shows Stepper (Board, Lanes, Added) and Finish setup.
  expect(findById(root, 'registration-stepper-r-3')).not.toBeNull();
  expect(findById(root, 'registration-finish-repo-r-3')).not.toBeNull();
  // Confirm AlertDialog renders in its full-viewport backdrop overlay (mounted in modalZone) with focus on Cancel.
  const tokens = uiTokens();
  const drawConfirm = (shown: object) =>
    new CutRender().draw(() =>
      renderProvisionConfirmDialog(tokens, shown, { hasKeys: true, takeKeys: () => {} }),
    );
  const modalRoot = drawConfirm(state);
  expect(modalRoot).not.toBeNull();
  expect(modalRoot?.idName).toBe('registration-provision-overlay');
  expect(modalRoot?.isAbsolute).toBe(true);
  expect(modalRoot?.calls.some((c) => c.method === 'inset_0')).toBe(true);
  expect(modalRoot?.calls.some((c) => c.method === 'bg' && c.args[0] === tokens.dialogVeil)).toBe(
    true,
  );
  const innerVeil = findById(modalRoot as RecordedNode, 'registration-provision-dialog-veil');
  expect(innerVeil?.calls.some((c) => c.method === 'bg')).toBe(false);
  const modalText = collectText(modalRoot as RecordedNode).join(' ');
  expect(modalText).toContain('Create GitHub project board?');
  expect(modalText).toContain('aurora_burndown_operator');
  expect(modalText).toContain('GitHub login: operator');
  expect(modalText).toContain('runs/board.json');
  expect(modalText).toContain('EMPTY');
  expect(modalText).toContain('no agent is started');
  expect(prov.dialogHost.focusedPartAddress()).toBe('registration-provision-dialog-cancel:root');

  // Clicking Copy on missing-scope command writes to clipboard.
  findById(root, 'registration-copy-scope-r-1')?.onClick?.(
    { click_count: 1 },
    {
      ...makeFakeContext(),
      write_to_clipboard: (s: string) => copied.push(s),
    },
  );
  expect(copied).toEqual(['gh auth refresh -h github.com -s project']);

  // Remote machine cards render path text inputs (checkout + skill) instead of local OS pickers.
  prov.confirm = null;
  prov.register = {
    skillDirs: [],
    revision: null,
    unreadable: [{ list: 'entries', index: 0, raw: null, reason: 'not an entry' }],
    entries: [
      {
        id: 'r-remote',
        repository: 'example/remote-repo',
        machine: 'forge-east',
        folder: null,
        phase: 'added',
        lockedAtMs: null,
      },
    ],
  };
  prov.stopByRepo.set('r-remote', {
    kind: 'no-checkout',
    sentence: 'No local checkout of example/remote-repo was found in Herdr spaces on forge-east.',
    nextStep: 'Choose or enter the checkout folder to run the skill scripts in.',
  });
  const remoteRoot = renderRegistration(
    uiTokens(),
    state,
    snapshot,
    makeFakeInputState(),
    undefined,
    () => {},
    1760000000000,
    undefined,
    1100,
  );
  expect(findById(remoteRoot, 'registration-remote-checkout-r-remote')).not.toBeNull();
  expect(findById(remoteRoot, 'registration-save-remote-checkout-r-remote')).not.toBeNull();
  expect(collectText(remoteRoot).join(' ')).toContain('Use folder');
  const unreadable = findById(remoteRoot, 'registration-unreadable-repositories');
  expect(collectText(unreadable as RecordedNode).join(' ')).toContain(
    'repository 1 (not an entry)',
  );

  // Windows (no-unix-shell) keeps the entry visible with clear guidance and omits folder pickers.
  prov.stopByRepo.set('r-remote', {
    kind: 'no-unix-shell',
    sentence: 'Board setup needs a machine with a Unix shell.',
    nextStep: 'Choose another machine under Read on.',
  });
  const winRoot = renderRegistration(
    uiTokens(),
    state,
    snapshot,
    makeFakeInputState(),
    undefined,
    () => {},
    1760000000000,
    undefined,
    1100,
  );
  const winText = collectText(winRoot).join(' ');
  expect(winText).toContain('Board setup needs a machine with a Unix shell.');
  expect(winText).toContain('Choose another machine under Read on.');
  expect(findById(winRoot, 'registration-folder-repo-r-remote')).toBeNull();
  expect(findById(winRoot, 'registration-remote-checkout-r-remote')).toBeNull();
  expect(findById(winRoot, 'registration-setup-repo-r-remote')).toBeNull();
  expect(findById(winRoot, 'registration-remove-repo-r-remote')).not.toBeNull();

  // After a stopped real run (phase 'creating' with active lock, not running locally), card heading says 'Board state unknown'.
  prov.register = {
    skillDirs: [],
    revision: null,
    entries: [
      {
        id: 'r-stopped',
        repository: 'example/stopped-repo',
        machine: null,
        folder: '/work/stopped-repo',
        phase: 'creating',
        lockedAtMs: 1760000000000 - 5_000,
      },
    ],
  };
  prov.stopByRepo.set('r-stopped', {
    kind: 'create-uncertain',
    sentence:
      'Board creation stopped (HTTP 403: blocked), so it is unknown whether the board was created.',
    nextStep: 'Press Check boards to read GitHub before trying again.',
  });
  const stoppedRoot = renderRegistration(
    uiTokens(),
    state,
    snapshot,
    makeFakeInputState(),
    undefined,
    () => {},
    1760000000000,
    undefined,
    1100,
  );
  const stoppedText = collectText(stoppedRoot).join(' ');
  expect(stoppedText).toContain('Board state unknown');
  expect(stoppedText).not.toContain('Setting up board…');

  // While Check boards reads GitHub, the repository's own card says so and offers no actions.
  prov.checkingByRepo.add('r-stopped');
  try {
    const checkingRoot = renderRegistration(
      uiTokens(),
      state,
      snapshot,
      makeFakeInputState(),
      undefined,
      () => {},
      1760000000000,
      undefined,
      1100,
    );
    const checkingText = collectText(checkingRoot).join(' ');
    expect(checkingText).toContain('Checking GitHub…');
    expect(checkingText).not.toContain('Board state unknown');
    expect(findById(checkingRoot, 'registration-repo-stop-r-stopped')).toBeNull();
    expect(findById(checkingRoot, 'registration-check-repo-r-stopped')).toBeNull();
  } finally {
    prov.checkingByRepo.clear();
  }

  // While a confirmed setup is actively running in phase 'lanes-missing', hide stop notice and actions; show only stepper + step line.
  prov.register = {
    skillDirs: [],
    revision: null,
    entries: [
      {
        id: 'r-running',
        repository: 'example/running-repo',
        machine: null,
        folder: '/work/running-repo',
        phase: 'lanes-missing',
        lockedAtMs: 1760000000000 - 2_000,
      },
    ],
  };
  prov.stopByRepo.clear();
  prov.stepByRepo.set('r-running', 'lanes');
  const origIsRunning = prov.isRunningLocally.bind(prov);
  prov.isRunningLocally = (id: string) => id === 'r-running';
  try {
    const lanesRoot = renderRegistration(
      uiTokens(),
      state,
      snapshot,
      makeFakeInputState(),
      undefined,
      () => {},
      1760000000000,
      undefined,
      1100,
    );
    const lanesText = collectText(lanesRoot).join(' ');
    expect(lanesText).toContain('Writing the lanes…');
    expect(lanesText).not.toContain('writing its lanes did not finish');
    expect(lanesText).not.toContain('Press Finish setup');
    expect(findById(lanesRoot, 'registration-stepper-r-running')).not.toBeNull();
    expect(findById(lanesRoot, 'registration-repo-stop-r-running')).toBeNull();
    expect(findById(lanesRoot, 'registration-finish-repo-r-running')).toBeNull();
    expect(findById(lanesRoot, 'registration-folder-repo-r-running')).toBeNull();
    expect(findById(lanesRoot, 'registration-remove-repo-r-running')).toBeNull();

    prov.stepByRepo.set('r-running', 'added');
    const addedRoot = renderRegistration(
      uiTokens(),
      state,
      snapshot,
      makeFakeInputState(),
      undefined,
      () => {},
      1760000000000,
      undefined,
      1100,
    );
    expect(collectText(addedRoot).join(' ')).toContain('Reading the board back from GitHub…');
    expect(findById(addedRoot, 'registration-finish-repo-r-running')).toBeNull();
  } finally {
    prov.isRunningLocally = origIsRunning;
    prov.stepByRepo.clear();
  }

  // Set up board -> Cancel -> Set up board -> Create board starts exactly one setup (reopened dialog stays live).
  const makeConfirm = () => ({
    entryId: 'r-1',
    repository: 'example/aurora',
    machine: null,
    machineLabel: 'This machine',
    folder: '/work/aurora',
    skillDir: '/skills/bd',
    ring: 'cancel',
    dryRun: {
      title: 'aurora_burndown_operator',
      owner: 'example',
      repo: 'example/aurora',
      scopes: ['project', 'repo'],
      canWriteProject: true,
      operator: 'operator',
      exists: null,
      created: null,
      notLinkedReason: null,
    },
  });
  let queuedCount = 0;
  const reopenState = {
    ...state,
    cancelRepositorySetup: () => {
      prov.confirm = null;
    },
    queueConfirmedSetup: () => {
      queuedCount += 1;
      prov.confirm = null;
    },
  };
  prov.confirm = makeConfirm();
  const firstModal = drawConfirm(reopenState);
  expect(firstModal).not.toBeNull();
  firstModal?.mouseDown.get('left')?.({}, makeFakeContext());
  clickNode(firstModal as RecordedNode, 'registration-provision-dialog-cancel');
  expect(prov.confirm).toBeNull();
  expect(queuedCount).toBe(0);

  prov.confirm = makeConfirm();
  const secondModal = drawConfirm(reopenState);
  expect(secondModal).not.toBeNull();
  secondModal?.mouseDown.get('left')?.({}, makeFakeContext());
  clickNode(secondModal as RecordedNode, 'registration-provision-dialog-confirm');
  expect(prov.confirm).toBeNull();
  expect(queuedCount).toBe(1);
});

test('plain Settings drops the backdrop and Motion uses the footer switch', () => {
  herdrMock.props = () => ({ demo: true, overlay: 'ov-bg' });
  const cx = makeFakeContext();
  const view = new SimianSpace();
  view.init({}, cx);
  try {
    clickNode(view.render(), ABOUT_TRIGGER_ID, cx);
    clickNode(view.render(), 'settings-sec-backgrounds', cx);
    clickNode(view.render(), 'background-settings-plain', cx);
    expect(findById(view.render(), 'simian-space-sky')?.childNodes).toHaveLength(0);
    clickNode(view.render(), 'background-settings-cygnus', cx);
    clickNode(view.render(), 'background-off', cx);
    expect(
      findNodes(view.render(), (node) => node.srcPath?.endsWith('sky-cygnus-base.svg') === true)
        .length,
    ).toBeGreaterThan(1);
    clickNode(view.render(), 'toggle-reduced-motion', cx);
    expect(findById(view.render(), 'background-on')).not.toBeNull();
  } finally {
    view.close(cx);
  }
});

test('Guide opens all setup steps and question destinations in Demo', () => {
  const cx = makeFakeContext();
  for (const [link, target] of Object.entries({
    register: 'registered-factories',
    records: 'settings-data-section',
    sky: 'background-scroll',
    work: 'agents-table-card',
    factories: 'factory-overview',
    turns: 'flow-range-24h',
    context: 'agents-list',
    messages: 'spatial-atlas',
    away: 'Reading the record of the last 14 days',
    needs: 'needs-item-',
  })) {
    herdrMock.props = () => ({ demo: true, tab: 'settings', section: 'guide' });
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const guide = view.render();
      clickNode(guide, `guide-${link}`, cx);
      const result = view.render();
      if (link === 'needs') expect(collectText(result).join(' ')).toContain('Needs you (');
      else if (link === 'away') expect(collectText(result)).toContain(target);
      else expect(findById(result, target), link).not.toBeNull();
    } finally {
      view.close(cx);
    }
  }
});

test('Guide sends disabled session features to Data, without enabling collection', () => {
  for (const link of ['messages', 'context']) {
    herdrMock.props = () => ({ tab: 'settings', section: 'guide' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      const root = view.render();
      clickNode(root, `guide-${link}`, cx);
      const next = view.render();
      expect(findById(next, 'settings-data-section')).not.toBeNull();
      expect(collectText(next)).toContain('Off');
    } finally {
      view.close(cx);
    }
  }
});

test('Guide examples skip missing records and choose turns and waits independently', () => {
  const bodies = buildDemoSnapshot(1).bodies;
  const [, second, third] = bodies;
  if (!(second && third)) throw new Error('Expected at least three demo agents');
  const result = guideHistory(bodies, (b) =>
    b === second
      ? { finishedTurns: 0, waitingSeconds: 90 }
      : b === third
        ? { finishedTurns: 8, waitingSeconds: 0 }
        : undefined,
  );
  expect(result.turns).toEqual({ body: third, value: 8 });
  expect(result.wait).toEqual({ body: second, value: 90 });
  expect(
    guideHistory(bodies, () => ({ finishedTurns: 0, waitingSeconds: null })).turns?.value,
  ).toBe(0);
  expect(guideHistory(bodies).turns).toBeUndefined();
});
