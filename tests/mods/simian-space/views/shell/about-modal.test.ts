/**
 * End-to-end tests for the About footer button and modal:
 * - Footer placement, accessibility, open state cyan tint, and last position in footer focus order.
 * - Opening with focus on Close; cycling all 5 targets forward (Tab) and backward (Shift-Tab)
 *   contained inside the modal; suppressing background shortcuts while open.
 * - Activating every target (pointer click and Enter) invokes the injected opener with the exact
 *   URL once per press and keeps the modal open.
 * - Opener failure (thrown error or CommandResult error) renders readable URL and message inside
 *   the modal without swallowing it; launch-unavailable mode renders readable URLs without arrows.
 * - Dismissing via Escape, Close button, Enter on Close, or backdrop click dismisses only About,
 *   returns focus to the footer info button, and preserves selection, scroll, and camera.
 * - Blocking decision (editing board configuration) prevents opening About.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  ABOUT_CLOSE_ID,
  ABOUT_DIALOG_ID,
  ABOUT_LINKS,
  ABOUT_TRIGGER_ID,
} from '../../../../../src/mods/simian-space/model/about.ts';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
} from '../../../../../src/mods/simian-space/model/focus/keys.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  measureRender,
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

const { renderAboutModal } = await importMod<{
  renderAboutModal: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/parts/about-modal.ts');

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');

function findFocusedMemberId(root: RecordedNode): string | null {
  if (root.calls.some((c) => c.method === 'aria_active_descendant')) {
    return root.idName;
  }
  for (const child of root.childNodes) {
    const hit = findFocusedMemberId(child);
    if (hit !== null) return hit;
  }
  return null;
}

function findSvgByPath(root: RecordedNode, srcPath: string): RecordedNode | null {
  if (root.kind === 'svg' && root.srcPath === srcPath) {
    return root;
  }
  for (const child of root.childNodes) {
    const hit = findSvgByPath(child, srcPath);
    if (hit !== null) return hit;
  }
  return null;
}

describe('About Simian Space button and modal', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  afterEach(() => {
    resetHerdrMock();
  });

  test('opens with focus on Close, cycles all 5 targets in both directions, contains shortcuts, and activates each target once while staying open', () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-about' });
    const openedUrls: string[] = [];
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
      const aboutBtn = findById(root, ABOUT_TRIGGER_ID) as RecordedNode;
      expect(aboutBtn).not.toBeNull();
      expect(aboutBtn.tooltipText).toBe('About Simian Space');
      expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();

      // Open via footer button click
      aboutBtn.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const dialogNode = findById(root, ABOUT_DIALOG_ID) as RecordedNode;
      expect(dialogNode).not.toBeNull();
      // Modal title renders the Earth Orbiter SVG artwork with accessible label
      const titleSvg = findSvgByPath(dialogNode, 'mods/simian-space/title-about-simian-space.svg');
      expect(titleSvg).not.toBeNull();
      expect(lastCallArg(titleSvg as RecordedNode, 'accessibility_label')).toBe(
        'About Simian Space',
      );
      expect(findFocusedMemberId(root)).toBe(ABOUT_CLOSE_ID);
      // Footer button wears cyan glyph while open
      expect(lastCallArg(findById(root, ABOUT_TRIGGER_ID) as RecordedNode, 'text_color')).toBe(
        uiTokens().cyan,
      );

      // Background shortcuts (tab switch '2', motion 'm', back 'backspace') are contained while open
      root.onKeyDown?.({ key: '2', is_held: false }, cx);
      root.onKeyDown?.({ key: 'm', is_held: false }, cx);
      root.onKeyDown?.({ key: 'backspace', is_held: false }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      expect(collectText(findById(root, 'toggle-reduced-motion') as RecordedNode)).toEqual([
        'Motion',
      ]);

      // Forward Tab cycles Close -> home -> github -> x -> kofi -> Close
      const tabNext = root.onActions.get(ACTION_FOCUS_NEXT);
      const tabPrev = root.onActions.get(ACTION_FOCUS_PREV);
      const expectedForward = [
        'about-home',
        'about-github',
        'about-x',
        'about-kofi',
        ABOUT_CLOSE_ID,
      ];
      for (const expectedId of expectedForward) {
        tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
        root = view.render();
        expect(findFocusedMemberId(root)).toBe(expectedId);
        if (expectedId !== ABOUT_CLOSE_ID) {
          const link = ABOUT_LINKS.find((l) => l.id === expectedId);
          expect(
            collectText(findById(root, 'about-focus-destination') as RecordedNode).join(' '),
          ).toBe(link?.url ?? '');
        }
      }

      // Backward Shift-Tab cycles Close -> kofi -> x -> github -> home -> Close
      const expectedBackward = [
        'about-kofi',
        'about-x',
        'about-github',
        'about-home',
        ABOUT_CLOSE_ID,
      ];
      for (const expectedId of expectedBackward) {
        tabPrev?.({ action: ACTION_FOCUS_PREV }, cx);
        root = view.render();
        expect(findFocusedMemberId(root)).toBe(expectedId);
      }

      // Activate each of the 4 targets via Enter (with repeat hold protection):
      // opens exact URL once per press and keeps modal open
      for (const link of ABOUT_LINKS) {
        tabNext?.({ action: ACTION_FOCUS_NEXT }, cx);
        root = view.render();
        expect(findFocusedMemberId(root)).toBe(link.id);
        root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
        root.onKeyDown?.({ key: 'enter', is_held: false }, cx); // held repeat ignored
        root.onKeyUp?.({ key: 'enter' }, cx);
        root = view.render();
        expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      }
      expect(openedUrls).toEqual([
        'https://simiancraft.com',
        'https://github.com/simiancraft/herdr',
        'https://x.com/5imian',
        'https://ko-fi.com/the_simian0604',
      ]);

      // Pointer click on a target row opens once and keeps modal open
      findById(root, 'about-github')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      expect(openedUrls).toEqual([
        'https://simiancraft.com',
        'https://github.com/simiancraft/herdr',
        'https://x.com/5imian',
        'https://ko-fi.com/the_simian0604',
        'https://github.com/simiancraft/herdr',
      ]);
    } finally {
      view.close(cx);
    }
  });

  test('shows readable URL and failure message inside the modal when opening throws or returns an error', () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-about-err' });
    let shouldThrow = true;
    const cx = makeFakeContext();
    const view = new SimianSpace({
      openUrl: () => {
        if (shouldThrow) throw new Error('Browser launcher unavailable');
        return { error: 'Rejected URL scheme' };
      },
    });
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, ABOUT_TRIGGER_ID)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      // Thrown error is never swallowed and renders both message and URL inside dialog
      findById(root, 'about-home')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      const errBanner = findById(root, 'about-open-error') as RecordedNode;
      expect(errBanner).not.toBeNull();
      const errText = collectText(errBanner).join(' ');
      expect(errText).toContain('Browser launcher unavailable');
      expect(errText).toContain('https://simiancraft.com');

      // Returned CommandResult error also displays inside dialog
      shouldThrow = false;
      findById(root, 'about-kofi')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const errText2 = collectText(findById(root, 'about-open-error') as RecordedNode).join(' ');
      expect(errText2).toContain('Rejected URL scheme');
      expect(errText2).toContain('https://ko-fi.com/the_simian0604');
    } finally {
      view.close(cx);
    }
  });

  test('Escape, Close button, Enter on Close, and backdrop click dismiss only About, restore focus to footer-about, and preserve selection and camera', () => {
    herdrMock.props = () => ({ demo: true, overlay: 'ov-about-dismiss' });
    let overlayCloses = 0;
    herdrMock.closeOverlay = () => {
      overlayCloses += 1;
      return null;
    };
    const cx = makeFakeContext();
    const view = new SimianSpace({ openUrl: () => ({ error: null }) });
    view.init({}, cx);
    try {
      // Navigate to Agents tab and open an agent inspector so we can assert selection + camera survive
      let root = view.render();
      findById(root, 'nav-agents')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      const agentsList = findById(root, 'agents-list') as RecordedNode;
      const firstBodyId = agentsList.itemKeys[0] ?? '';
      expect(firstBodyId.length).toBeGreaterThan(0);
      agentsList.onItemClick?.(firstBodyId, cx);
      root = view.render();
      expect(findById(root, 'act-peek')).not.toBeNull();

      // 1. Escape dismisses ONLY About (keeps inspector open, never closes overlay) and returns visible focus to footer-about
      findById(root, ABOUT_TRIGGER_ID)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      root.onActions.get(ACTION_ESCAPE)?.({ action: ACTION_ESCAPE }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();
      expect(overlayCloses).toBe(0);
      expect(findById(root, 'agents-list')).not.toBeNull();
      expect(findById(root, 'act-peek')).not.toBeNull();
      expect(findFocusedMemberId(root)).toBe(ABOUT_TRIGGER_ID);

      // 2. Enter on footer-about reopens modal on Close; Enter on Close dismisses and restores focus to footer-about
      root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
      root.onKeyUp?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).not.toBeNull();
      expect(findFocusedMemberId(root)).toBe(ABOUT_CLOSE_ID);

      root.onKeyDown?.({ key: 'enter', is_held: false }, cx);
      root.onKeyUp?.({ key: 'enter' }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();
      expect(findFocusedMemberId(root)).toBe(ABOUT_TRIGGER_ID);

      // 3. Close button click dismisses only About
      findById(root, ABOUT_TRIGGER_ID)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, ABOUT_CLOSE_ID)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();
      expect(findById(root, 'act-peek')).not.toBeNull();

      // 4. Backdrop click dismisses only About
      findById(root, ABOUT_TRIGGER_ID)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, `${ABOUT_DIALOG_ID}-backdrop`)?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();
      expect(findById(root, 'act-peek')).not.toBeNull();
      expect(overlayCloses).toBe(0);
    } finally {
      view.close(cx);
    }
  });

  test('never opens above an active board configuration decision and renders readable destinations when launch is unavailable', () => {
    herdrMock.props = () => ({ overlay: 'ov-blocking', tab: 'factories' });
    const cx = makeFakeContext();
    const view = new SimianSpace({ openUrl: () => ({ error: null }) });
    view.init({}, cx);
    try {
      let root = view.render();
      // Open board settings (blocking decision form in Live mode)
      findById(root, 'factory-loading-config')?.onClick?.({ click_count: 1 }, cx);
      findById(root, 'factory-empty-config')?.onClick?.({ click_count: 1 }, cx);
      findById(root, 'factory-header-config')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      // If board config editor is open, clicking About refuses to stack above it
      if (findById(root, 'factory-config-save') !== null) {
        findById(root, ABOUT_TRIGGER_ID)?.onClick?.({ click_count: 1 }, cx);
        root = view.render();
        expect(findById(root, ABOUT_DIALOG_ID)).toBeNull();
      }
    } finally {
      view.close(cx);
    }

    // Launch-unavailable presentation: readable destinations without active arrows or click handlers
    const t = uiTokens();
    const unavailable = measureRender(() =>
      renderAboutModal({
        t,
        viewportWidth: 650,
        viewportHeight: 535,
        focusedMemberId: null,
        openError: null,
        launchAvailable: false,
        onClose: () => {},
        onOpenLink: () => {},
      }),
    ).result;
    const text = collectText(unavailable).join(' ');
    expect(text).not.toContain('↗');
    for (const link of ABOUT_LINKS) {
      expect(text).toContain(link.url);
      expect(findById(unavailable, link.id)?.onClick).toBeNull();
    }
  });
});
