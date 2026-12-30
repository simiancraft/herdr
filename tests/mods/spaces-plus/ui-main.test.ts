import { afterEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from './kit-standin.ts';

await installKitStandin();

interface SpacesPlusInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SpacesPlus } = await importMod<{ default: new () => SpacesPlusInstance }>(
  'main.ts',
);
const { ERROR_TERMINAL_NOT_RUNNING } = await importMod<{ ERROR_TERMINAL_NOT_RUNNING: string }>(
  'io/commands.ts',
);

const NOW = 1_760_000_000_000;

function seedLiveLead(terminalState: 'live' | 'finished' = 'live'): void {
  herdrMock.props = () => ({ overlay: 'ov-test' });
  herdrMock.machines = () => [{ name: null, layout: 'ready' }];
  herdrMock.spaces = () => [
    {
      id: 'sp-1',
      name: 'Alpha',
      named: true,
      folder: '/work/alpha',
      machine: null,
      branch: 'main',
      active: true,
    },
  ];
  herdrMock.panes = () => [
    {
      pane: 'p1',
      terminal: 't1',
      tab: 'tab-1',
      title: 'Lead',
      name: 'Lead',
      cwd: '/work/alpha',
      branch: 'main',
      focused: true,
    },
  ];
  herdrMock.terminals = () => [
    {
      address: 't1',
      state: terminalState,
      status: 'working',
      name: 'Lead',
      title: 'Lead',
      cwd: '/work/alpha',
      labels: { 'herdr.space': 'sp-1' },
      status_ms: NOW - 5_000,
    },
  ];
  herdrMock.agents = () => [
    {
      address: 't1',
      pane: 'p1',
      space: 'sp-1',
      space_name: 'Alpha',
      tab: 'tab-1',
      status: 'working',
      since: NOW - 5_000,
      app: 'claude',
      program: { name: 'claude' },
      title: 'Lead',
      pane_name: 'Lead',
      pinned: false,
      focused: true,
    },
  ];
}

function mountAndSelectLead() {
  const cx = makeFakeContext();
  const view = new SpacesPlus();
  view.init({}, cx);

  let root = view.render();
  const agentsNav = findById(root, 'nav-agents');
  expect(agentsNav?.onClick).not.toBeNull();
  agentsNav?.onClick?.({ click_count: 1 }, cx);

  root = view.render();
  const agentsList = findById(root, 'agents-list');
  expect(agentsList?.onItemClick).not.toBeNull();
  agentsList?.onItemClick?.('planet:t1', cx);

  root = view.render();
  return { view, cx, root };
}

describe('SpacesPlus main.ts call-site pins (Review 9 step 6)', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('U9: Assist uses 0.9 window share before first on_size_change and measured viewport size after', () => {
    seedLiveLead('live');
    const openedSpecs: Array<{ width?: number; height?: number }> = [];
    herdrMock.openOverlay = (spec) => {
      openedSpecs.push(spec as { width?: number; height?: number });
      return 'assist-ov';
    };

    const { view, cx, root } = mountAndSelectLead();
    try {
      const assistBtn = findById(root, 'act-assist');
      expect(assistBtn?.onClick).not.toBeNull();

      // Before first on_size_change: Assist gets null viewport -> 0.9 x 0.9 share (NOT 1600x960 guess)
      assistBtn?.onClick?.({ click_count: 1 }, cx);
      expect(openedSpecs).toHaveLength(1);
      expect(openedSpecs[0]?.width).toBe(0.9);
      expect(openedSpecs[0]?.height).toBe(0.9);

      // Fire on_size_change for a 650x535 viewport -> Assist gets 602x487 pixels
      expect(root.onSizeChange).not.toBeNull();
      root.onSizeChange?.({ width: 650, height: 535 }, cx);

      const afterResizeRoot = view.render();
      const assistBtnAfter = findById(afterResizeRoot, 'act-assist');
      assistBtnAfter?.onClick?.({ click_count: 1 }, cx);
      expect(openedSpecs).toHaveLength(2);
      expect(openedSpecs[1]?.width).toBe(602);
      expect(openedSpecs[1]?.height).toBe(487);
    } finally {
      view.close(cx);
    }
  });

  test('U10: standalone pre-check notice renders without action prefix while ordinary host errors keep action prefix', () => {
    seedLiveLead('live');
    const { view, cx, root } = mountAndSelectLead();
    try {
      const peekBtn = findById(root, 'act-peek');
      expect(peekBtn?.onClick).not.toBeNull();

      // Terminal finishes right before clicking Peek -> standalone sentence, NO "Peek failed:" prefix
      herdrMock.terminals = () => [
        { address: 't1', state: 'finished', status: 'working', name: 'Lead' },
      ];
      peekBtn?.onClick?.({ click_count: 1 }, cx);

      const afterPrecheck = view.render();
      const precheckBar = findById(afterPrecheck, 'action-notice-bar');
      expect(precheckBar).not.toBeNull();
      const precheckTexts = collectText(precheckBar as RecordedNode);
      expect(precheckTexts).toContain(ERROR_TERMINAL_NOT_RUNNING);
      expect(precheckTexts.join(' ')).not.toContain('Peek failed:');

      // Ordinary host throw on a live terminal keeps the "Peek failed:" prefix
      seedLiveLead('live');
      herdrMock.run = () => {
        throw new Error('host boom');
      };
      const liveRoot = view.render();
      const peekBtnLive = findById(liveRoot, 'act-peek');
      expect(peekBtnLive?.onClick).not.toBeNull();
      peekBtnLive?.onClick?.({ click_count: 1 }, cx);

      const afterHostErr = view.render();
      const errBar = findById(afterHostErr, 'action-notice-bar');
      expect(errBar).not.toBeNull();
      expect(collectText(errBar as RecordedNode)).toContain('Peek failed: host boom');
    } finally {
      view.close(cx);
    }
  });

  test('U20: Pin records and renders the standalone pre-check notice when the terminal is no longer running', () => {
    seedLiveLead('live');
    const { view, cx, root } = mountAndSelectLead();
    try {
      const pinBtn = findById(root, 'act-pin');
      expect(pinBtn?.onClick).not.toBeNull();

      herdrMock.terminals = () => [
        { address: 't1', state: 'finished', status: 'working', name: 'Lead' },
      ];
      pinBtn?.onClick?.({ click_count: 1 }, cx);

      const afterPin = view.render();
      const noticeBar = findById(afterPin, 'action-notice-bar');
      expect(noticeBar).not.toBeNull();
      expect(collectText(noticeBar as RecordedNode)).toContain(ERROR_TERMINAL_NOT_RUNNING);
    } finally {
      view.close(cx);
    }
  });
});
