import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { cutShort } from '../../../lib/simian-herdr-ui/cut-short.ts';
import { isBunDryRun, isSkillProbe, makeMemoryCache } from '../board-setup-standin.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';
import { until } from '../settle.ts';

await installKitStandin();

interface Provisioning {
  confirm: { readonly ring: 'cancel' | 'confirm'; readonly createAtMs: number | null } | null;
  readonly dialogHost: {
    readonly focusedPartAddress: () => string | null;
    registerModalLayer: (layer: never) => void;
  };
  prepareSetup(params: object): Promise<boolean>;
  runConfirmed(): Promise<boolean>;
}
interface SimianSpaceInstance {
  readonly live: {
    readonly factorySettings: {
      provisioning: Provisioning;
      message: string;
      readonly busy: boolean;
      visit(active: boolean, host: object): void;
      find(cx: unknown): void;
    };
  };
  readonly nav: { readonly camera: object };
  readonly focus: {
    readonly hasKeys: () => boolean;
    readonly focusedMemberId: () => string | null;
    readonly takeKeysFromPress: () => void;
    readonly onInputFocus: (kind: 'board-url') => void;
    readonly onInputBlur: (kind: 'board-url') => void;
  };
  readonly cutRender: { draw(render: () => unknown): unknown };
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}
interface Handle {
  readonly focus: () => void;
  readonly is_focused: () => boolean;
}

const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);
const { RepoProvisioning } = await importMod<{
  RepoProvisioning: new (deps: object) => Provisioning;
}>('runtime/repo-provisioning.ts');

const DIALOG = 'registration-provision-dialog';
const BUTTONS = [`${DIALOG}-cancel`, `${DIALOG}-confirm`];
const ENTRY = {
  id: 'r-1',
  repository: 'acme/aurora',
  machine: null,
  folder: '/work/aurora',
  phase: 'added',
  lockedAtMs: null,
  hasConfigOnDefaultBranch: true,
};
const DRY_RUN =
  "board aurora_burndown_operator  owner acme  repo acme/aurora  scopes project, repo\n  DRY RUN  would create project 'aurora_burndown_operator' under acme and link it to acme/aurora\n";

/** The whole mod with a board setup that runs nothing: boards are only counted. */
function openMod(sinceStartMs = 5000) {
  herdrMock.props = () => ({ overlay: 'ov-test' });
  let clock = 1_760_000_000_000;
  const passTime = (ms: number) => {
    clock += ms;
    setSystemTime(clock);
  };
  passTime(0);
  let boards = 0;
  const timers = new Set<{ readonly ms: number; readonly look: (cx: unknown) => void }>();
  const cx = {
    ...makeFakeContext(),
    timer: {
      every(ms: number, fn: (cx: unknown) => void) {
        const timer = { ms, look: fn };
        timers.add(timer);
        return { cancel: () => timers.delete(timer) };
      },
    },
  };
  const view = new SimianSpace();
  view.init({}, cx);
  const { deps: cache, files } = makeMemoryCache();
  files.set(
    '/app-home/data/simian-space/repositories.json',
    JSON.stringify({ version: 1, entries: [ENTRY], skillDirs: [] }),
  );
  const provisioning = new RepoProvisioning({
    cache,
    now: () => clock,
    exec: (_cmd: string, args: readonly string[] = []) =>
      Promise.resolve({
        code: 0,
        stdout: isSkillProbe(args) ? '/skills/board\n' : isBunDryRun(args) ? DRY_RUN : '',
        stderr: '',
      }),
  });
  provisioning.runConfirmed = () => {
    boards += 1;
    return Promise.resolve(true);
  };
  view.live.factorySettings.provisioning = provisioning;

  /** Hands an event to the button with the keys, when one has them, and then to the page. */
  const send = (
    pick: (node: RecordedNode) => ((...args: unknown[]) => unknown) | null | undefined,
    root = view.render(),
  ) => {
    const focused = BUTTONS.map((id) => findById(root, id)).find(
      (node) => node && (lastCallArg(node, 'track_focus') as Handle | undefined)?.is_focused(),
    );
    let stopped = false;
    const eventCx = { ...cx, stop_propagation: () => (stopped = true) };
    return (event: object) => {
      for (const node of [focused, root]) if (node && !stopped) pick(node)?.(event, eventCx);
      return focused ?? null;
    };
  };
  const keyEvent = (key: string) => ({ key, keystroke: key, modifiers: {} });
  const keyDown = (key: string) => {
    if (key === 'tab') send((node) => node.onActions.get('simian-space:focus-next'))({});
    else if (key === 'shift-tab') send((node) => node.onActions.get('simian-space:focus-prev'))({});
    else send((node) => node.onKeyDown)(keyEvent(key));
  };
  const keyUp = (key: string) => {
    const focused = send((node) => node.onKeyUp)(keyEvent(key));
    // Herdr makes a click of the release of Enter or Space.
    if (key === 'enter' || key === 'space') focused?.onClick?.({ click_count: 1 }, cx);
  };
  const at = { button: 'left', position: { x: 0, y: 0 }, click_count: 1 };
  /** Like Herdr, gives the keys to the pressed button first. */
  const mouseDown = (id: string, root = view.render()) => {
    const node = findById(root, id);
    if (!node) throw new Error(`Expected a button ${id}`);
    (lastCallArg(node, 'track_focus') as Handle | undefined)?.focus();
    node.mouseDown.get('left')?.(at, cx);
    findById(root, 'registration-provision-overlay')?.mouseDown.get('left')?.(at, cx);
  };
  const mouseUp = (id: string, root = view.render()) => {
    const node = findById(root, id);
    node?.mouseUp.get('left')?.(at, cx);
    node?.onClick?.(at, cx);
  };
  const prepare = () =>
    provisioning.prepareSetup({ entry: ENTRY, machineLabel: 'This machine', spaceFolders: [] });
  /** Runs the timers that come round within this time, each of them once. */
  const watch = (ms = 100) => {
    for (const timer of [...timers]) if (timer.ms <= ms) timer.look(cx);
  };
  /** Long enough for a board to come after its key press. */
  const settle = () => {
    passTime(150);
    watch();
  };
  // An Enter that was held when the mod opened shows itself within 5 s.
  passTime(sinceStartMs);
  watch();
  return {
    cx,
    view,
    provisioning,
    keyDown,
    keyUp,
    mouseDown,
    mouseUp,
    /** Enter comes while the window still shows an earlier drawing. */
    enterOn(picture: RecordedNode) {
      passTime(25);
      send((node) => node.onKeyDown, picture)(keyEvent('enter'));
      send((node) => node.onKeyUp, picture)(keyEvent('enter'));
    },
    press(key: string) {
      passTime(25);
      keyDown(key);
      keyUp(key);
    },
    click(id: string) {
      mouseDown(id);
      mouseUp(id);
    },
    pressPage() {
      view.render().mouseDown.get('left')?.(at, cx);
    },
    passTime,
    wait(ms: number) {
      passTime(ms);
      watch(ms);
    },
    prepare,
    async open(ms = 1000) {
      await prepare();
      view.render();
      passTime(ms);
      watch();
    },
    /** The button whose ring is drawn. */
    ring() {
      view.render();
      const shown = provisioning.dialogHost.focusedPartAddress();
      return shown?.slice(DIALOG.length + 1, -':root'.length) ?? null;
    },
    isOpen() {
      settle();
      return provisioning.confirm !== null;
    },
    timerCount: () => timers.size,
    boards() {
      settle();
      // The next look starts the work.
      watch();
      return boards;
    },
  };
}

describe('the confirmation of a new board takes the keys', () => {
  let mod: ReturnType<typeof openMod>;
  const start = (sinceStartMs?: number) => {
    mod = openMod(sinceStartMs);
    return mod;
  };
  afterEach(() => {
    mod.view.close(mod.cx);
    resetHerdrMock();
    setSystemTime();
  });

  test('Tab and Shift+Tab move the ring, and Enter and Space press the button that has it', async () => {
    const m = start();
    for (const answer of ['enter', 'space']) {
      const before = m.boards();
      await m.open();
      expect(m.ring()).toBe('cancel');
      m.press('tab');
      expect(m.ring()).toBe('confirm');
      m.press('shift-tab');
      expect(m.ring()).toBe('cancel');
      m.press(answer);
      expect([m.isOpen(), m.boards()]).toEqual([false, before]);

      await m.open();
      m.press('shift-tab');
      expect(m.ring()).toBe('confirm');
      m.press(answer);
      expect([m.isOpen(), m.boards()]).toEqual([false, before + 1]);
    }
  });

  test('every other key is stopped and changes nothing', async () => {
    const m = start();
    await m.open();
    for (const key of ['m', '1', 'backspace', 'down', ']']) m.press(key);
    expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
  });

  test.each(['enter', 'space'])(
    'a %s held since before it opened answers nothing, also after Tab and when it is released',
    async (key) => {
      const m = start();
      m.keyDown(key);
      // A click meanwhile, as on Set up board, does not release the key.
      m.pressPage();
      await m.open(600);
      const elsewhere = m.cx.focus_handle();
      for (const gapMs of [50, 50, 50, 1500, 1500, 60_000]) {
        m.wait(gapMs);
        m.keyDown(key);
      }
      // Herdr sometimes reports a release and a press in the middle of it.
      m.keyUp(key);
      m.keyDown(key);
      // The window or the page loses the keys meanwhile, and gets them back.
      elsewhere.focus();
      m.view.render();
      m.wait(1500);
      m.view.focus.takeKeysFromPress();
      m.view.render();
      m.keyDown(key);
      m.press('tab');
      m.keyDown(key);
      m.keyUp(key);
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      m.press(key);
      expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
    },
  );

  test('the second half of a double press answers nothing, by key or by mouse', async () => {
    const m = start();
    m.press('enter');
    await m.open(300);
    m.press('enter');
    m.press('tab');
    m.press('enter');
    for (const id of BUTTONS) {
      m.click(id);
      // The kit hands out the keys after the next drawing. The button must not get them: they would
      // be lost when it goes.
      m.view.render();
      await Bun.sleep(0);
      expect(m.view.focus.hasKeys()).toBe(true);
    }
    expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
    m.wait(300);
    m.click(`${DIALOG}-confirm`);
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  test('a double or a held Enter creates one board', async () => {
    const m = start();
    await m.open();
    m.press('tab');
    m.press('enter');
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
    await m.open();
    m.press('tab');
    for (const gapMs of [0, 250, 50, 1500, 1500]) {
      m.wait(gapMs);
      m.keyDown('enter');
    }
    expect([m.isOpen(), m.boards()]).toEqual([false, 2]);
    // The key is still down when the next one opens.
    await m.open();
    m.keyDown('tab');
    m.wait(1500);
    m.keyDown('enter');
    m.keyUp('enter');
    expect([m.isOpen(), m.boards()]).toEqual([true, 2]);
  });

  test('a mouse press that leaves Create board does not move the ring there', async () => {
    const m = start();
    await m.open();
    m.click(`${DIALOG}-confirm`);
    expect(m.boards()).toBe(1);
    await m.open();
    m.mouseDown(`${DIALOG}-confirm`);
    expect(m.ring()).toBe('cancel');
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  test('a mouse press answers only when it began after the wait, in the same opening', async () => {
    const m = start();
    const confirm = `${DIALOG}-confirm`;
    for (const [afterMs, heldMs] of [
      [0, 501],
      [100, 450],
      [499, 2],
    ] as const) {
      await m.open(afterMs);
      m.mouseDown(confirm);
      m.wait(heldMs);
      m.mouseUp(confirm);
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    }
    const earlier = m.view.render();
    m.mouseDown(confirm);
    m.press('escape');
    await m.prepare();
    m.mouseUp(confirm, earlier);
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    m.mouseUp(confirm);
    m.wait(1000);
    m.mouseUp(confirm);
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    m.click(confirm);
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  /** Starts a search for boards that goes on until the returned function is called. */
  async function searchBoards() {
    const settings = mod.view.live.factorySettings;
    settings.visit(true, { spawn: mod.cx.spawn, notify: () => {} });
    await until(() => !settings.busy, 'the list is read');
    const ends: (() => void)[] = [];
    herdrMock.exec = (() =>
      new Promise((resolve) =>
        ends.push(() => resolve({ code: 1, stdout: '', stderr: '' })),
      )) as typeof herdrMock.exec;
    settings.find(mod.cx);
    return async () => {
      await until(() => {
        for (const end of ends.splice(0)) end();
        return !settings.busy;
      }, 'the search has ended');
    };
  }
  const createSays = () =>
    collectText(findById(mod.view.render(), `${DIALOG}-confirm`) as RecordedNode).join(' ');

  test('while other work runs only Cancel answers, and the question stays until it has ended', async () => {
    const m = start();
    const end = await searchBoards();
    await m.open();
    expect(createSays()).toBe('Looking for boards…');
    const button = findById(m.view.render(), `${DIALOG}-confirm`) as RecordedNode;
    expect(lastCallArg(button, 'disabled')).toBe(true);
    m.click(`${DIALOG}-confirm`);
    for (const key of ['tab', 'shift-tab']) {
      m.press(key);
      expect(m.ring()).toBe('cancel');
    }
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    expect(m.view.live.factorySettings.message).toBe('Looking for boards…');
    // A press on the waiting button does not count when the work ends before its release.
    m.mouseDown(`${DIALOG}-confirm`);
    await end();
    m.mouseUp(`${DIALOG}-confirm`);
    expect([createSays(), m.isOpen(), m.boards()]).toEqual(['Create board', true, 0]);
    m.click(`${DIALOG}-confirm`);
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  test.each(['enter', 'mouse', 'mouse, released after its end'])(
    'Cancel answers while other work runs (%s)',
    async (by) => {
      const m = start();
      const end = await searchBoards();
      await m.open();
      if (by === 'enter') m.press('enter');
      else if (by === 'mouse') m.click(`${DIALOG}-cancel`);
      else {
        m.mouseDown(`${DIALOG}-cancel`);
        await end();
        m.mouseUp(`${DIALOG}-cancel`);
      }
      expect([m.isOpen(), m.boards()]).toEqual([false, 0]);
      await end();
    },
  );

  test('work that begins while the question is open takes the ring and the press from Create board', async () => {
    const m = start();
    await (await searchBoards())();
    await m.open();
    m.press('tab');
    m.press('enter');
    const before = m.view.render();
    m.mouseDown(`${DIALOG}-confirm`, before);
    const end = await searchBoards();
    m.mouseUp(`${DIALOG}-confirm`, before);
    expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
    await end();
    expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
  });

  test('nothing else begins between Create board and the setup', async () => {
    const m = start();
    await (await searchBoards())();
    await m.open();
    m.click(`${DIALOG}-confirm`);
    const settings = m.view.live.factorySettings;
    settings.find(m.cx);
    expect([settings.busy, settings.message]).toEqual([true, 'Setting up board…']);
    expect(m.boards()).toBe(1);
    await until(() => !settings.busy, 'the setup has ended');
    expect(settings.message).toBe('Board added as a factory.');
  });

  test('leaving the screen right after Create board creates none, also after the return', async () => {
    const m = start();
    await (await searchBoards())();
    await m.open();
    m.click(`${DIALOG}-confirm`);
    const settings = m.view.live.factorySettings;
    for (const isShown of [false, true]) {
      settings.visit(isShown, { spawn: m.cx.spawn, notify: () => {} });
      await until(() => !settings.busy, 'nothing runs');
      expect([isShown, settings.message, m.boards()]).toEqual([isShown, '', 0]);
    }
  });

  test('for a board that exists already the button says that it is only added', async () => {
    const m = start();
    await m.open();
    expect(createSays()).toBe('Create board');
    Object.assign((m.provisioning.confirm as unknown as { dryRun: object }).dryRun, {
      exists: { url: 'https://github.com/orgs/acme/projects/1' },
    });
    expect(createSays()).toBe('Add board');
  });

  test('two clicks on Cancel in one picture leave the keys with the page', async () => {
    const m = start();
    await m.open();
    const picture = m.view.render();
    for (let n = 0; n < 2; n += 1) {
      m.mouseDown(`${DIALOG}-cancel`, picture);
      m.mouseUp(`${DIALOG}-cancel`, picture);
    }
    m.view.render();
    await Bun.sleep(0);
    expect([m.isOpen(), m.view.focus.hasKeys()]).toEqual([false, true]);
  });

  test.each(['enter', 'space'])(
    'a %s that stays down after it closed does not reach the page below',
    async (key) => {
      for (const closeBy of ['key', 'mouse']) {
        const m = start();
        m.press('tab');
        await m.open();
        const below = JSON.stringify(m.view.nav);
        if (closeBy === 'mouse') m.press('tab');
        m.passTime(25);
        if (closeBy === 'key') m.keyDown(key);
        else {
          // The key goes down on a page without the keys, so it answers nothing.
          m.cx.focus_handle().focus();
          m.keyDown(key);
          m.click(`${DIALOG}-cancel`);
        }
        expect(m.isOpen()).toBe(false);
        for (const gapMs of [500, 30, 30, 1500, 0, 30]) {
          m.wait(gapMs);
          // Herdr sometimes reports a release and a press in the middle of it.
          if (gapMs === 0) m.keyUp(key);
          m.keyDown(key);
          expect(JSON.stringify(m.view.nav)).toBe(below);
        }
        m.keyUp(key);
        m.press(key);
        expect(JSON.stringify(m.view.nav)).not.toBe(below);
        m.view.close(m.cx);
      }
    },
  );

  test('Enter answers only for the ring that the last drawing shows', async () => {
    const m = start();
    await m.open();
    const onCancel = m.view.render();
    onCancel.onActions.get('simian-space:focus-next')?.({}, m.cx);
    m.enterOn(onCancel);
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    expect(m.ring()).toBe('confirm');
    m.cx.focus_handle().focus();
    const without = m.view.render();
    m.view.focus.takeKeysFromPress();
    m.enterOn(without);
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
  });

  test('Enter answers nothing when the keys have left since the last drawing', async () => {
    const m = start();
    await m.open();
    m.press('tab');
    const onConfirm = m.view.render();
    m.cx.focus_handle().focus();
    m.enterOn(onConfirm);
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
  });

  test('the ring goes back to Cancel when the keys or the window leave', async () => {
    const m = start();
    const host = globalThis as unknown as { window: { is_window_active?: () => boolean } };
    for (const leaves of ['keys', 'window']) {
      await m.open();
      m.press('tab');
      expect(m.ring()).toBe('confirm');
      if (leaves === 'keys') m.cx.focus_handle().focus();
      else host.window.is_window_active = () => false;
      m.wait(100);
      delete host.window.is_window_active;
      m.view.focus.takeKeysFromPress();
      m.wait(100);
      // An Enter that went down elsewhere and is still held: only its repeats come here.
      m.press('enter');
      expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([false, 0]);
    }
  });

  /** The keys or the window leave for a while. */
  const leave = (by: string, ms: number) => {
    const host = globalThis as unknown as { window: { is_window_active?: () => boolean } };
    if (by === 'keys') mod.cx.focus_handle().focus();
    else host.window.is_window_active = () => false;
    mod.wait(ms);
    delete host.window.is_window_active;
    mod.view.focus.takeKeysFromPress();
    mod.view.render();
  };

  test.each([
    ['enter', 'keys', 300, 25],
    ['enter', 'keys', 20, 60_000],
    ['space', 'window', 300, 60_000],
    ['space', 'window', 20, 25],
  ])(
    'a %s that went down elsewhere creates nothing, also after Tab (%s, %i ms, first repeat after %i ms)',
    async (key, by, ms, firstGapMs) => {
      const m = start();
      await m.open();
      m.press('tab');
      leave(by, ms);
      expect(m.ring()).toBe('cancel');
      m.press('tab');
      expect(m.ring()).toBe('confirm');
      // Only the repeats of the held key come here, some of them late, and then its release.
      for (const gapMs of [firstGapMs, 200, 1500, 60_000]) {
        m.wait(gapMs);
        m.keyDown(key);
      }
      m.keyUp(key);
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      m.press(key);
      expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
    },
  );

  test.each([25, 660])(
    'a key that went down elsewhere too shortly to be seen gives itself away by its repeats (after %i ms)',
    async (firstMs) => {
      const m = start();
      await m.open();
      m.press('tab');
      m.cx.focus_handle().focus();
      m.passTime(5);
      m.view.focus.takeKeysFromPress();
      expect(m.ring()).toBe('confirm');
      for (const gapMs of [firstMs, 40, 40, 140, 1500]) {
        m.wait(gapMs);
        m.keyDown('enter');
      }
      m.keyUp('enter');
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
    },
  );

  test('the board comes 150 ms after the key press, unless something else happens first', async () => {
    const m = start();
    await m.open();
    m.press('tab');
    m.press('enter');
    m.wait(149);
    expect(m.provisioning.confirm).not.toBeNull();
    m.wait(10);
    expect(m.provisioning.confirm).toBeNull();
    expect(m.boards()).toBe(1);
    const others = {
      tab: () => m.press('tab'),
      letter: () => m.press('x'),
      escape: () => m.press('escape'),
      cancel: () => m.click(`${DIALOG}-cancel`),
      window: () => leave('window', 20),
    };
    for (const [name, happens] of Object.entries(others)) {
      await m.open();
      m.press('tab');
      m.press('enter');
      m.wait(20);
      expect([name, m.provisioning.confirm?.createAtMs]).toEqual([name, expect.any(Number)]);
      happens();
      expect([name, m.boards()]).toEqual([name, 1]);
      m.press('escape');
    }
  });

  test('the same holds when the window came back just before it opened, and not for long', async () => {
    const m = start();
    for (const [sinceMs, boards] of [
      [3000, 0],
      [5000, 1],
    ] as const) {
      leave('window', 100);
      m.wait(sinceMs);
      await m.open();
      m.press('tab');
      m.keyDown('enter');
      expect([m.isOpen(), m.boards()]).toEqual([boards === 0, boards]);
      m.press('escape');
      m.keyUp('enter');
    }
  });

  test('the same holds when the mod itself has just opened', async () => {
    const m = start(0);
    await m.open();
    m.press('tab');
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  test('a text field that has the keys when it opens keeps them, and gets its letters', async () => {
    const m = start();
    const field = m.cx.focus_handle();
    field.focus();
    await m.open();
    expect([field.is_focused(), m.ring()]).toEqual([true, null]);
    for (const key of ['c', '1', 'enter', 'space']) {
      let isStopped = false;
      const cx = { ...m.cx, stop_propagation: () => (isStopped = true) };
      m.view.render().onKeyDown?.({ key, keystroke: key, modifiers: {} }, cx);
      expect([key, isStopped]).toEqual([key, false]);
      m.keyUp(key);
      m.wait(100);
    }
    expect([field.is_focused(), m.isOpen(), m.boards()]).toEqual([true, true, 0]);
  });

  test('it looks for the keys all the time while it is open, and only then', async () => {
    const m = start();
    const before = m.timerCount();
    await m.open();
    expect(m.timerCount()).toBe(before + 1);
    m.press('escape');
    m.wait(100);
    expect(m.timerCount()).toBe(before);
    await m.open();
    m.view.close(m.cx);
    expect(m.timerCount()).toBe(0);
  });

  test('Escape cancels at once, wherever the ring is', async () => {
    const m = start();
    await m.open(0);
    m.view.render().onActions.get('simian-space:escape')?.({}, m.cx);
    expect(m.isOpen()).toBe(false);
    await m.open();
    m.press('tab');
    m.press('escape');
    expect([m.isOpen(), m.boards()]).toEqual([false, 0]);
  });

  test('without the keys it shows no ring and Enter does nothing, until a press or Tab brings them', async () => {
    const m = start();
    const elsewhere = m.cx.focus_handle();
    for (const back of ['mouse', 'tab']) {
      await m.open();
      elsewhere.focus();
      expect(m.ring()).toBeNull();
      // From a text field of the page the key still comes by here.
      m.press('enter');
      m.press('space');
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      if (back === 'tab') m.press('tab');
      else
        findById(m.view.render(), 'registration-provision-overlay')?.mouseDown.get('left')?.(
          {},
          m.cx,
        );
      expect(m.ring()).toBe('cancel');
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([false, 0]);
    }
  });

  test('the watch asks for a drawing when the keys leave it, and for no other', async () => {
    const m = start();
    // After a mouse press the page has no mark of the keyboard that would go out with the keys.
    m.pressPage();
    await m.open();
    m.view.render();
    let asked = 0;
    m.cx.notify = () => {
      asked += 1;
    };
    m.wait(100);
    expect(asked).toBe(0);
    m.cx.focus_handle().focus();
    m.wait(100);
    expect(asked).toBeGreaterThan(0);
    m.view.render();
    asked = 0;
    m.wait(100);
    expect(asked).toBe(0);
  });

  test('it starts on Cancel again every time, and keeps the ring while it stays open', async () => {
    const m = start();
    await m.open();
    m.press('tab');
    for (let n = 0; n < 3; n += 1) m.view.render();
    expect(m.ring()).toBe('confirm');
    m.press('escape');
    await m.open();
    expect(m.ring()).toBe('cancel');
    m.press('tab');
    m.press('enter');
    expect(m.isOpen()).toBe(false);
    await m.open();
    expect(m.ring()).toBe('cancel');
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
  });

  test('while Herdr cuts its drawings nothing answers, and then it stands on Cancel', async () => {
    const m = start();
    const { dialogHost } = m.provisioning;
    const { registerModalLayer } = dialogHost;
    await m.provisioning.prepareSetup({ entry: ENTRY, machineLabel: 'Here', spaceFolders: [] });
    const root = m.view.render();
    await m.provisioning.prepareSetup({ entry: ENTRY, machineLabel: 'Here', spaceFolders: [] });
    // To the mod, a render that fails is like one that Herdr cuts: nobody has seen it.
    const cut = () => {
      dialogHost.registerModalLayer = () => {
        throw new Error('cut');
      };
      expect(() => m.view.render()).toThrow('cut');
      dialogHost.registerModalLayer = registerModalLayer;
    };
    for (let n = 0; n < 2; n += 1) {
      cut();
      m.passTime(1000);
      root.onActions.get('simian-space:focus-next')?.({}, m.cx);
      root.onKeyDown?.({ key: 'enter', keystroke: 'enter', modifiers: {} }, m.cx);
      root.onKeyUp?.({ key: 'enter', keystroke: 'enter', modifiers: {} }, m.cx);
      findById(root, `${DIALOG}-confirm`)?.onClick?.({ click_count: 1 }, m.cx);
      expect([m.isOpen(), m.provisioning.confirm?.ring, m.boards()]).toEqual([true, 'cancel', 0]);
    }
    // Its time counts from here, and not from the opening long ago.
    expect(m.ring()).toBe('cancel');
    for (const key of ['tab', 'enter']) m.press(key);
    expect([m.isOpen(), m.ring()]).toEqual([true, 'cancel']);
    m.wait(600);
    m.press('enter');
    expect([m.isOpen(), m.boards()]).toEqual([false, 0]);
  });

  /** Herdr cuts the next drawing and shows an error; the page hears no key until `render`. */
  const cutDrawing = () => cutShort((hold) => mod.view.cutRender.draw(hold));

  test.each([10, 0])(
    'a key that went down while a cut drawing stood there creates nothing (seen after %i ms)',
    async (ms) => {
      const m = start();
      await m.open();
      m.press('tab');
      expect(m.ring()).toBe('confirm');
      cutDrawing();
      // Without a look in between, the next drawing itself finds the cut.
      if (ms > 0) m.wait(ms);
      else m.passTime(5);
      expect(m.ring()).toBe('cancel');
      m.press('tab');
      expect(m.ring()).toBe('confirm');
      m.wait(660);
      m.keyDown('enter');
      m.keyUp('enter');
      expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([false, 1]);
    },
  );

  test.each(['enter', 'space'])(
    'while no question is open, %s presses a button at once after a cut drawing',
    (key) => {
      const m = start();
      // The button that opens the page About, wherever it stands in the order.
      const ring = () => m.view.focus.focusedMemberId();
      for (let stop = 1; stop <= 20 && ring() !== 'footer-about'; stop += 1) m.press('tab');
      expect(ring()).toBe('footer-about');
      expect(m.view.nav.camera).toMatchObject({ tab: 'universe' });
      cutDrawing();
      m.wait(100);
      m.keyDown(key);
      expect(m.view.nav.camera).toMatchObject({ tab: 'settings', section: 'about' });
    },
  );

  test('a cut drawing withdraws a press that has not created its board yet', async () => {
    const m = start();
    await m.open();
    m.press('tab');
    m.press('enter');
    cutDrawing();
    // The look of every 10 ms finds the cut, before the slower watch does.
    m.passTime(150);
    m.wait(10);
    expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, 'cancel', 0]);
  });

  test('a key that went down elsewhere just before it opened answers nothing', async () => {
    const m = start();
    m.cx.focus_handle().focus();
    m.wait(100);
    m.view.focus.takeKeysFromPress();
    await m.open();
    expect(m.ring()).toBe('cancel');
    m.keyDown('enter');
    m.keyUp('enter');
    expect([m.isOpen(), m.boards()]).toEqual([true, 0]);
    m.press('enter');
    expect(m.isOpen()).toBe(false);
  });

  test('after typing in the address field of the page the first Enter answers', async () => {
    const m = start();
    m.cx.focus_handle().focus();
    m.view.focus.onInputFocus('board-url');
    m.wait(100);
    m.view.focus.onInputBlur('board-url');
    m.view.focus.takeKeysFromPress();
    await m.open();
    m.press('enter');
    expect(m.isOpen()).toBe(false);
  });

  test.each(['cancel', 'confirm'])(
    'a key that Herdr reports as held answers nothing on %s, until it goes down again',
    async (ring) => {
      const m = start();
      await m.open();
      if (ring === 'confirm') m.press('tab');
      const held = { key: 'enter', keystroke: 'enter', modifiers: {}, is_held: true };
      m.view.render().onKeyDown?.(held, m.cx);
      m.keyUp('enter');
      expect([m.isOpen(), m.ring(), m.boards()]).toEqual([true, ring, 0]);
      m.press('enter');
      expect([m.isOpen(), m.boards()]).toEqual([false, ring === 'confirm' ? 1 : 0]);
    },
  );

  test('Enter typed in a text field does not cancel while the last drawing still shows the ring', async () => {
    const m = start();
    await m.open();
    const onCancel = m.view.render();
    m.cx.focus_handle().focus();
    m.enterOn(onCancel);
    expect(m.isOpen()).toBe(true);
  });
});
