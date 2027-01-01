import { expect, test } from 'bun:test';
import { parseIssue } from '../../../../../../src/mods/simian-space/model/factory/issue.ts';
import {
  collectText,
  collectTooltips,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderIssueReading } = await importMod<{
  renderIssueReading: (props: unknown, reading: unknown) => RecordedNode;
}>('views/inspector/subjects/issue-reading.ts');

function iconsOf(node: RecordedNode): RecordedNode[] {
  return [...(node.kind === 'svg' ? [node] : []), ...node.childNodes.flatMap(iconsOf)];
}

/** Every check of one pull request, drawn as GitHub names its state. */
function readChecks(states: readonly string[], overall = 'PENDING') {
  return parseIssue({
    data: {
      repository: {
        issue: {
          title: 'Add a test',
          state: 'OPEN',
          body: '',
          closedByPullRequestsReferences: {
            nodes: [
              {
                number: 7,
                title: 'Add a test',
                state: 'OPEN',
                commits: {
                  nodes: [
                    {
                      commit: {
                        statusCheckRollup: {
                          state: overall,
                          contexts: {
                            nodes: states.map((state) => ({ context: `check ${state}`, state })),
                          },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  });
}

function drawChecks(states: readonly string[]) {
  return renderIssueReading({ t: uiTokens() }, { kind: 'ready', detail: readChecks(states) });
}

/** The colors of the text that says exactly this. */
function colorsOf(node: RecordedNode, word: string): unknown[] {
  return [
    ...(node.texts.includes(word) ? [lastCallArg(node, 'text_color')] : []),
    ...node.childNodes.flatMap((child) => colorsOf(child, word)),
  ];
}

test('a failed check has a filled sign, one that runs or passed a line, an unknown one none', () => {
  const t = uiTokens();
  const root = drawChecks(['FAILURE', 'SUCCESS', 'PENDING', 'STRANGE']);
  expect(iconsOf(root).map((icon) => [icon.srcPath, lastCallArg(icon, 'text_color')])).toEqual([
    ['mods/simian-space/failed.svg', t.onAccent],
    ['mods/simian-space/finished.svg', t.done],
    ['mods/simian-space/working.svg', t.working],
  ]);
  expect(colorsOf(root, 'Failed')).toEqual([t.error]);
  expect(colorsOf(root, 'Passed')).toEqual([t.done]);
  expect(colorsOf(root, 'Pending')).toEqual([t.working]);
  expect(collectText(root)).toContain('check STRANGE');
});

test('a check that runs by itself is never red', () => {
  const t = uiTokens();
  const words = ['Pending', 'Queued', 'In progress', 'Requested'];
  const root = drawChecks(['PENDING', 'QUEUED', 'IN_PROGRESS', 'REQUESTED']);
  expect([t.error, t.blocked, t.attentionBeacon, t.cardFlag]).not.toContain(t.working);
  expect(iconsOf(root).map((icon) => [icon.srcPath, lastCallArg(icon, 'text_color')])).toEqual(
    words.map(() => ['mods/simian-space/working.svg', t.working]),
  );
  for (const word of words) expect(colorsOf(root, word)).toEqual([t.working]);
});

test('a required action has a line in the color of text, and a waiting check its word alone', () => {
  const t = uiTokens();
  const root = drawChecks(['WAITING', 'ACTION_REQUIRED']);
  expect(iconsOf(root).map((icon) => [icon.srcPath, lastCallArg(icon, 'text_color')])).toEqual([
    ['mods/simian-space/attention.svg', t.text],
  ]);
  expect(colorsOf(root, 'Waiting')).toEqual([t.textMuted]);
  expect(colorsOf(root, 'Action required')).toEqual([t.text]);
  expect(collectTooltips(root)).toEqual([
    'check ACTION_REQUIRED · ACTION_REQUIRED\nSomebody must act.\nGitHub does not say who.',
    'check WAITING · WAITING\nWaits for a deployment rule:\nan approval, a timer, or another service',
  ]);
});

test('every state keeps the word of GitHub, and its exact name in the tooltip', () => {
  const words = new Map([
    ['ERROR', 'Error'],
    ['TIMED_OUT', 'Timed out'],
    ['STARTUP_FAILURE', 'Startup failure'],
    ['CANCELLED', 'Cancelled'],
    ['SKIPPED', 'Skipped'],
    ['NEUTRAL', 'Neutral'],
    ['STALE', 'Stale'],
    ['EXPECTED', 'Expected'],
  ]);
  const root = drawChecks([...words.keys()]);
  for (const [state, word] of words) {
    expect(collectText(root)).toContain(word);
    expect(collectTooltips(root)).toContain(`check ${state} · ${state}`);
  }
});

test('a required action is no failure, but comes right after the failures', () => {
  const states = ['SUCCESS', 'WAITING', 'ACTION_REQUIRED', 'FAILURE'];
  const [pull] = readChecks(states, 'FAILURE').pulls;
  expect(pull?.failures).toBe(1);
  expect(pull?.actions).toBe(1);
  expect(pull?.checks.map(({ status }) => status)).toEqual([
    'FAILURE',
    'ACTION_REQUIRED',
    'WAITING',
    'SUCCESS',
  ]);
  // It explains why GitHub calls all checks together failed, unless more checks may exist.
  const [stopped] = readChecks(['ACTION_REQUIRED', 'SUCCESS'], 'FAILURE').pulls;
  expect(stopped?.failures).toBe(0);
  const many = ['ACTION_REQUIRED', ...Array.from({ length: 7 }, () => 'SUCCESS')];
  const [cut] = readChecks(many, 'FAILURE').pulls;
  expect(cut?.checks[0]).toEqual({ name: 'Overall checks', status: 'FAILURE', outcome: 'failed' });
  expect(cut?.failures).toBe(1);
});
