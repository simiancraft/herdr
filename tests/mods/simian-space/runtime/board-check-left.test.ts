import { afterEach, beforeEach, expect, test } from 'bun:test';
import { isBunBoard, isBunDryRun, isSkillProbe } from '../board-setup-standin.ts';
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
import { until } from '../settle.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init: (props: unknown, cx: unknown) => void;
    close: (cx: unknown) => void;
    render: () => RecordedNode;
  };
}>('main.ts');

const dryRun = (name: string) =>
  `board ${name}_burndown_op  owner acme  repo acme/${name}  scopes project, repo\n  DRY RUN  would create project '${name}_burndown_op'\n`;
const scriptSays = (stdout: string, code = 0, stderr = '') => ({ code, stdout, stderr });
const card = (id: string, name: string) => ({
  id,
  repository: `acme/${name}`,
  machine: null,
  folder: `/work/${name}`,
  phase: 'added',
});
const REPOSITORIES = JSON.stringify({
  version: 1,
  skillDirs: [],
  entries: [card('r-1', 'aurora'), card('r-2', 'dune')],
});

type Answer = ReturnType<typeof scriptSays>;
/** The checks that run, oldest first; each waits for the test to say what its script answers. */
let checks: Array<(answer: Answer) => void> = [];
let boardsCreated = 0;
let hasConfig = true;
let drawingsAsked = 0;
let files = new Map<string, string>();
let screen: ReturnType<typeof openFactories>;

function openFactories() {
  const cx = {
    ...makeFakeContext(),
    spawn: (work: (taskCx: unknown) => Promise<void>) => {
      work({ ...makeFakeContext(), notify: () => (drawingsAsked += 1) }).catch(() => {});
      return { cancel: () => {} };
    },
  };
  const view = new SimianSpace();
  view.init({}, cx);
  const drawn = (id: string) => findById(view.render(), id);
  return {
    drawn,
    text: () => collectText(view.render()).join(' '),
    /** The checkout that the question is about, or null when nothing is asked. */
    question: () => {
      const said = collectText(view.render());
      if (!said.includes('Create GitHub project board?')) return null;
      return said.find((text) => text.includes('· Machine:'))?.split(' ')[1] ?? null;
    },
    click: (id: string) => {
      const node = drawn(id);
      if (!node?.onClick) throw new Error(`Nothing to press: ${id}`);
      node.onClick({ click_count: 1 }, cx);
    },
    close: () => view.close(cx),
  };
}

const setUpButton = (id: string) => screen.drawn(`registration-setup-repo-${id}`);
const canSetUp = (id = 'r-1') => typeof setUpButton(id)?.onClick === 'function';
const cardText = (id = 'r-1') =>
  collectText(screen.drawn(`registration-repo-${id}`) as RecordedNode).join(' ');

/** Presses Set up board and waits for its check to begin. */
async function startCheck(id = 'r-1') {
  await until(() => canSetUp(id), 'Set up board can be pressed');
  const before = checks.length;
  screen.click(`registration-setup-repo-${id}`);
  await until(() => checks.length > before, 'the check runs');
}
async function endCheck(answer = scriptSays(dryRun('aurora'))) {
  checks.shift()?.(answer);
  await new Promise((resolve) => setTimeout(resolve, 20));
}
const leave = (to = 'settings-sec-components') => screen.click(to);
async function comeBack() {
  screen.click('settings-sec-factories');
  await until(() => canSetUp('r-2'), 'the cards are drawn and can be used again');
}

beforeEach(async () => {
  checks = [];
  boardsCreated = 0;
  hasConfig = true;
  files = new Map([
    ['factories.json', JSON.stringify({ version: 1, entries: [] })],
    ['repositories.json', REPOSITORIES],
  ]);
  const nameOf = (path: string) => path.split('/').at(-1) ?? '';
  herdrMock.props = () => ({ tab: 'settings', section: 'factories' });
  herdrMock.readTextFile = (path) => Promise.resolve(files.get(nameOf(path)) ?? null);
  herdrMock.writeTextFile = (path, text) => {
    files.set(nameOf(path), text);
    return Promise.resolve(null);
  };
  herdrMock.exec = ((_cmd: string, args: readonly string[] = []) => {
    if (isSkillProbe(args)) return Promise.resolve(scriptSays('/skills/board\n'));
    if (isBunDryRun(args) || (args[2] === 'check' && !hasConfig))
      return new Promise<Answer>((resolve) => checks.push(resolve));
    if (isBunBoard(args)) boardsCreated += 1;
    return Promise.resolve(scriptSays(''));
  }) as typeof herdrMock.exec;
  screen = openFactories();
  await until(() => canSetUp(), 'the card is drawn');
});

afterEach(() => {
  screen.close();
  expect(boardsCreated).toBe(0);
  resetHerdrMock();
});

test.each(['settings-sec-components', 'nav-universe'])(
  'a check that ends after its screen was left asks nothing (to %s), and can be started again',
  async (to) => {
    await startCheck();
    leave(to);
    await endCheck();
    expect(screen.question()).toBeNull();
    if (to === 'nav-universe') screen.click('nav-settings');
    await comeBack();
    expect(screen.question()).toBeNull();
    expect(cardText()).toContain('Added, board not created yet');
    await startCheck();
    await endCheck();
    expect(screen.question()).toBe('/work/aurora');
  },
);

test('who comes back before the check ends sees that it still runs, and is asked once', async () => {
  await startCheck();
  expect(cardText()).toContain('Checking before setup…');
  leave();
  await comeBack();
  expect(screen.question()).toBeNull();
  expect(cardText()).toContain('Checking before setup…');
  expect(cardText('r-2')).not.toContain('Checking');
  // Nothing on the card works meanwhile: a second check, another folder, or Remove.
  for (const part of ['setup', 'folder', 'remove'])
    expect(screen.drawn(`registration-${part}-repo-r-1`)?.onClick ?? null).toBeNull();
  drawingsAsked = 0;
  await endCheck();
  expect(drawingsAsked).toBeGreaterThan(0);
  expect(screen.question()).toBe('/work/aurora');
  expect(cardText()).not.toContain('Checking');
  screen.click('registration-provision-dialog-cancel');
});

test('who comes back is also asked when the check ends before the cards are read', async () => {
  await startCheck();
  leave();
  const { readTextFile } = herdrMock;
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  herdrMock.readTextFile = async (path) => {
    if (path.endsWith('factories.json')) await held;
    return readTextFile(path);
  };
  screen.click('settings-sec-factories');
  await endCheck();
  expect(screen.question()).toBe('/work/aurora');
  goOn();
});

test('the line that a check runs is gone once it has ended', async () => {
  await startCheck();
  expect(screen.text()).toContain('Checking acme/aurora…');
  await endCheck();
  expect(screen.question()).toBe('/work/aurora');
  expect(screen.text()).not.toContain('Checking acme/aurora…');
});

test('a question that opens while the list is read again waits for it on its button', async () => {
  await startCheck();
  leave();
  await comeBack();
  const { readTextFile } = herdrMock;
  let goOn = () => {};
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  herdrMock.readTextFile = async (path) => {
    if (path.endsWith('factories.json')) await held;
    return readTextFile(path);
  };
  screen.click('registration-reload');
  await endCheck();
  expect(screen.question()).toBe('/work/aurora');
  const says = () =>
    collectText(screen.drawn('registration-provision-dialog-confirm') as RecordedNode).join(' ');
  expect(says()).toBe('Reading registered factories…');
  goOn();
  await until(() => says() === 'Create board', 'the button can be pressed');
  expect(screen.question()).toBe('/work/aurora');
});

test('the end of one check keeps what another has found out meanwhile', async () => {
  await startCheck('r-1');
  leave();
  await comeBack();
  hasConfig = false;
  await startCheck('r-2');
  leave();
  checks.reverse();
  await endCheck(scriptSays('', 1));
  await endCheck();
  screen.click('settings-sec-factories');
  await until(() => canSetUp('r-1'), 'the cards can be used again');
  expect(cardText('r-2')).toContain('burn-down-github-issues.config.ts');
});

test('only the newest check asks, whichever ends first', async () => {
  for (const isNewestFirst of [false, true]) {
    await startCheck('r-1');
    leave();
    await comeBack();
    await startCheck('r-2');
    const names = isNewestFirst ? ['dune', 'aurora'] : ['aurora', 'dune'];
    if (isNewestFirst) checks.reverse();
    await endCheck(scriptSays(dryRun(names[0] ?? '')));
    if (isNewestFirst) expect(screen.question()).toBe('/work/dune');
    else expect(screen.question()).toBeNull();
    await endCheck(scriptSays(dryRun(names[1] ?? '')));
    expect(screen.question()).toBe('/work/dune');
    leave();
    await comeBack();
    expect(screen.question()).toBeNull();
  }
});

test('nothing is asked about a repository that has changed by then, or is gone', async () => {
  for (const changed of [
    REPOSITORIES.replace('/work/aurora', '/work/other'),
    REPOSITORIES.replace('added', 'lanes-missing'),
    '{"version":1,"entries":[]}',
  ]) {
    files.set('repositories.json', REPOSITORIES);
    leave();
    await comeBack();
    await startCheck();
    leave();
    files.set('repositories.json', changed);
    screen.click('settings-sec-factories');
    await endCheck();
    expect(screen.question()).toBeNull();
  }
});

test('a check that ends after Simian Space was closed asks nothing', async () => {
  await startCheck();
  screen.close();
  await endCheck();
  expect(screen.question()).toBeNull();
});

test.each([
  ['login', 'gh: To get started with GitHub CLI, please run: gh auth login', 'gh auth login'],
  ['config', '', 'burn-down-github-issues.config.ts'],
])(
  'a missing %s that a check finds after its screen was left is on the card on return',
  async (missing, said, shown) => {
    hasConfig = missing !== 'config';
    await startCheck();
    leave();
    await endCheck(scriptSays('', 1, said));
    await comeBack();
    expect(cardText()).toContain(shown);
    expect(screen.question()).toBeNull();
    // A notice that was on the screen already goes when one leaves.
    leave();
    await comeBack();
    expect(cardText()).not.toContain(shown);
  },
);
