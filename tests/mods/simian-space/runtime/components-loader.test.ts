import { afterEach, describe, expect, test } from 'bun:test';
import type { ComponentsFile } from '../../../../src/mods/simian-space/runtime/components-contract.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';
import { drawnComponents, until } from '../settle.ts';
import { wholeWindow } from './whole-window-standin.ts';

await installKitStandin();

const { ComponentsLoader } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/components-loader.ts')
>('runtime/components-loader.ts');
const file = await importMod<ComponentsFile>('components.ts');
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: unknown, cx: unknown): void;
    close(cx: unknown): void;
    render(): RecordedNode;
  };
}>('main.ts');

function clickNode(root: RecordedNode, id: string, cx: unknown = makeFakeContext()): void {
  const node = findById(root, id);
  if (!node?.onClick) throw new Error(`nothing to press: ${id}`);
  node.onClick({ click_count: 1 }, cx);
}

const NEEDS = {
  worlds: { lookup: () => ({ path: undefined }) },
  meter: { isFpsHudEnabled: () => false, setFpsHudEnabled: () => {} },
  drawing: () => null,
  onKeysGone: () => {},
};

/** A loader whose `components.js` is answered by hand, and a count of how often it is asked for. */
function setUp() {
  const answers: { give: (file: ComponentsFile) => void; fail: (error: Error) => void }[] = [];
  const thrown: unknown[] = [];
  let notified = 0;
  let keysGone = 0;
  const cx = {
    ...makeFakeContext(),
    notify: () => {
      notified += 1;
    },
    spawn: (run: (taskCx: unknown) => Promise<void>) => {
      run(cx).catch((error) => thrown.push(error));
      return { cancel: () => {} };
    },
  };
  const loader = new ComponentsLoader(
    { ...NEEDS, onKeysGone: () => (keysGone += 1) },
    () =>
      new Promise((give, fail) => {
        answers.push({ give, fail });
      }),
  );
  loader.init(wholeWindow(cx));
  const draw = () => loader.renderCanvas(false, 1120, null) as unknown as RecordedNode;
  const says = () => collectText(draw()).join(' ');
  const asked = (times: number) => until(() => answers.length === times, `asked ${times} times`);
  open.push(loader);
  return {
    loader,
    draw,
    says,
    asked,
    answers,
    thrown,
    cx,
    notifications: () => notified,
    keysGone: () => keysGone,
  };
}

const open: { close(): void }[] = [];
afterEach(() => {
  for (const loader of open.splice(0)) loader.close();
  resetHerdrMock();
});

const ticks = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
};

describe('the file of the Components screen', () => {
  test('is asked for only after the screen was drawn once, and only once', async () => {
    const { loader, draw, asked, answers, notifications } = setUp();
    loader.enter();
    loader.enter();
    expect(answers).toHaveLength(0);
    expect(findById(draw(), 'components-waiting')).not.toBeNull();
    await asked(1);
    loader.leave();
    loader.enter();
    await ticks();
    expect(answers).toHaveLength(1);

    const before = notifications();
    answers[0]?.give(file);
    await until(() => findById(draw(), 'components-screen-root') !== null, 'drawn');
    expect(notifications()).toBeGreaterThan(before);
    loader.leave();
    loader.enter();
    await ticks();
    expect(answers).toHaveLength(1);
  });

  test('is not read for someone who has already left, and read on the next visit', async () => {
    const { loader, draw, asked, answers } = setUp();
    loader.enter();
    draw();
    loader.leave();
    await ticks();
    expect(answers).toHaveLength(0);
    loader.enter();
    draw();
    await asked(1);
  });

  test('is dropped when the mod closes before it comes', async () => {
    const { loader, asked, answers } = setUp();
    let opened = 0;
    loader.enter();
    await asked(1);
    loader.close();
    answers[0]?.give({
      ...file,
      openComponents: (needs) => {
        opened += 1;
        return file.openComponents(needs);
      },
    });
    await ticks();
    expect(opened).toBe(0);
  });

  test('missing: says so, hands the cause on, and Retry asks again', async () => {
    const { loader, draw, says, asked, answers, thrown, cx, keysGone } = setUp();
    const cause = new Error('cannot resolve module `./components.js`');
    loader.enter();
    await asked(1);
    answers[0]?.fail(cause);
    await asked(2);
    answers[1]?.fail(new Error('cannot resolve module `./components.js`'));
    await until(() => thrown.length === 1, 'the cause is handed on');
    expect(says()).toContain('components.js, is missing or damaged');
    expect(says()).toContain('Copy the whole simian-space folder again.');
    expect(thrown).toEqual([cause]);

    // Tab reaches Retry, as it reaches the parts of the screen itself.
    expect(loader.focusBoundary('first', cx as never)).toBe(true);
    expect(loader.hasFocus()).toBe(true);

    clickNode(draw(), 'components-retry', cx);
    expect(findById(draw(), 'components-waiting')).not.toBeNull();
    await asked(3);
    // The press took Retry away, so the page gets its keys.
    expect(keysGone()).toBe(1);
    expect(loader.hasFocus()).toBe(false);
    answers[2]?.give(file);
    await until(() => findById(draw(), 'components-screen-root') !== null, 'drawn');
  });

  test('of another build: says so and never starts it', async () => {
    const { loader, draw, says, asked, answers, thrown } = setUp();
    let opened = 0;
    loader.enter();
    await asked(1);
    answers[0]?.give({
      buildMark: 'another',
      openComponents: (needs) => {
        opened += 1;
        return file.openComponents(needs);
      },
    });
    await until(() => findById(draw(), 'components-problem') !== null, 'the problem is drawn');
    expect(says()).toContain('components.js belongs to another version of Simian Space');
    expect(opened).toBe(0);
    expect(thrown).toEqual([]);
    expect(findById(draw(), 'components-retry')).toBeNull();
  });

  test('that stopped with an error offers no Retry, for Herdr would only repeat the error', async () => {
    const { loader, draw, says, asked, answers, thrown } = setUp();
    const cause = new Error('thrown while it loads');
    loader.enter();
    await asked(1);
    answers[0]?.fail(cause);
    await asked(2);
    answers[1]?.fail(cause);
    await until(() => thrown.length === 1, 'the cause is handed on');
    expect(says()).toContain('missing or damaged');
    expect(findById(draw(), 'components-retry')).toBeNull();
  });

  test('that throws while it starts: the same sentence, the cause is handed on, and Retry starts it', async () => {
    const { loader, draw, says, asked, answers, thrown } = setUp();
    const cause = new Error('broken');
    loader.enter();
    await asked(1);
    answers[0]?.give({
      ...file,
      openComponents: () => {
        throw cause;
      },
    });
    await asked(2);
    answers[1]?.give(file);
    await until(() => thrown.length === 1, 'the cause is handed on');
    expect(says()).toContain('missing or damaged');
    expect(thrown).toEqual([cause]);
    clickNode(draw(), 'components-retry');
    await asked(3);
    answers[2]?.give(file);
    await until(() => findById(draw(), 'components-screen-root') !== null, 'drawn');
  });
});

test('leaving Components while its file loads does not bring anyone back to it', async () => {
  herdrMock.props = () => ({ demo: true, tab: 'components' });
  const cx = makeFakeContext();
  const view = new SimianSpace();
  view.init({}, cx);
  try {
    clickNode(view.render(), 'nav-universe', cx);
    await ticks();
    expect(findById(view.render(), 'settings-screen-root')).toBeNull();
    clickNode(view.render(), 'nav-settings', cx);
    clickNode(view.render(), 'settings-sec-components', cx);
    await drawnComponents(view);
  } finally {
    view.close(cx);
  }
});
