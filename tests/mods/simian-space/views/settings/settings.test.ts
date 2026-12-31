import { afterEach, describe, expect, test } from 'bun:test';
import {
  ABOUT_LINKS,
  ABOUT_TITLE,
  ABOUT_TRIGGER_ID,
} from '../../../../../src/mods/simian-space/model/about.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { keyToIntent } from '../../../../../src/mods/simian-space/model/focus/keys.ts';
import { buildFocusPath } from '../../../../../src/mods/simian-space/model/focus/path.ts';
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
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  inputMock,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../../kit-standin.ts';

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

function findNodes(root: RecordedNode, predicate: (node: RecordedNode) => boolean): RecordedNode[] {
  const out: RecordedNode[] = [];
  const walk = (node: RecordedNode): void => {
    if (predicate(node)) out.push(node);
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return out;
}

function clickNode(root: RecordedNode, id: string, cx = makeFakeContext()): void {
  const node = findById(root, id);
  expect(node, `expected clickable node #${id}`).not.toBeNull();
  node?.onClick?.({ click_count: 1 }, cx);
}

afterEach(() => {
  resetHerdrMock();
});

describe('NAV_DESTINATIONS single source of truth', () => {
  test('rail, number keys, and focus path all derive from the same 5-entry destination table', () => {
    expect(NAV_DESTINATIONS.map((d) => d.id)).toEqual([
      'universe',
      'factories',
      'agents',
      'events',
      'settings',
    ]);

    // 1. Number keys 1..5 match NAV_DESTINATIONS in order; 6 is unassigned until Tree joins.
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
      factoryBoardConfigured: true,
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
  test('declares planned sections in order and hides Factories and Backgrounds until available', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.id)).toEqual([
      'factories',
      'backgrounds',
      'components',
      'guide',
      'about',
    ]);
    expect(visibleSettingsSections().map((s) => s.id)).toEqual(['components', 'guide', 'about']);
    expect(DEFAULT_SETTINGS_SECTION).toBe('components');
    expect(resolveSettingsSection('factories')).toBe('components');
    expect(resolveSettingsSection('backgrounds')).toBe('components');
    expect(resolveSettingsSection('guide')).toBe('guide');
    expect(resolveSettingsSection('about')).toBe('about');
  });

  test('switches sections with Back history, preserves Components search, renders calm Guide placeholder, and opens About via footer i', () => {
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
      expect(findById(root, 'settings-sec-factories')).toBeNull();
      expect(findById(root, 'settings-sec-backgrounds')).toBeNull();
      expect(collectText(findById(root, 'view-title') as RecordedNode).join(' ')).toContain(
        'SETTINGS',
      );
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

      // Switch to Guide -> calm placeholder sentence, zero clickable links inside Guide card.
      clickNode(root, 'settings-sec-guide', cx);
      root = view.render();
      const guideSection = findById(root, 'settings-guide-section') as RecordedNode;
      expect(guideSection).not.toBeNull();
      expect(collectText(guideSection).join(' ')).toContain(
        'The guide is being written. It will appear here.',
      );
      expect(findNodes(guideSection, (n) => n.onClick !== null)).toHaveLength(0);

      // Switch to Components -> Components screen + search live inside Settings.
      clickNode(root, 'settings-sec-components', cx);
      root = view.render();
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

      // Number key '5' opens Settings at Components (with the retained search still present!).
      root.onKeyDown?.({ key: '5', is_held: false }, cx);
      root = view.render();
      expect(findById(root, 'settings-screen-root')).not.toBeNull();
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
});
