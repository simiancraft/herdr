import { expect, test } from 'bun:test';
import {
  collectText,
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

test('the outcome of a check has an icon in its color, and an unknown one has none', () => {
  const t = uiTokens();
  const check = (outcome: string) => ({ name: `check ${outcome}`, status: outcome, outcome });
  const outcomes = ['failed', 'passed', 'pending', 'unknown'];
  const root = renderIssueReading(
    { t },
    {
      kind: 'ready',
      detail: {
        labels: [],
        body: '',
        partial: false,
        pulls: [{ number: 7, title: 'Add a test', state: 'OPEN', checks: outcomes.map(check) }],
        comments: [],
      },
    },
  );
  expect(iconsOf(root).map((icon) => [icon.srcPath, lastCallArg(icon, 'text_color')])).toEqual([
    ['mods/simian-space/failed.svg', t.error],
    ['mods/simian-space/finished.svg', t.done],
    ['mods/simian-space/waiting.svg', t.blocked],
  ]);
  expect(collectText(root)).toContain('check unknown');
});
