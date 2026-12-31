import { expect, test } from 'bun:test';
import {
  issueBlocks,
  issueSpans,
} from '../../../../../src/mods/simian-space/model/factory/issue-blocks.ts';

test('preserve nested tasks, code, unknown markup, and table cells', () => {
  expect(
    issueBlocks('# Build\n- [x] Read\n  - [ ] Check\n> Look\n~~~ts\n![x]\n~~~\n<custom>'),
  ).toEqual([
    { kind: 'heading', text: 'Build' },
    { kind: 'item', text: 'Read', indent: 0, marker: '-', checked: true },
    { kind: 'item', text: 'Check', indent: 2, marker: '-', checked: false },
    { kind: 'quote', text: 'Look' },
    { kind: 'code', text: '!\u2060[x]' },
    { kind: 'paragraph', text: '<custom>' },
  ]);
  expect(issueBlocks('|A|B|C|\n|-|-|-|\n|A\\|b|two|three|')).toEqual([
    { kind: 'table', headings: ['A', 'B', 'C'], rows: [['A|b', 'two', 'three']] },
  ]);
});

test('keep links in reading order, including code labels, without making code clickable', () => {
  const href = 'https://github.com/example/demo';
  expect(issueSpans(`Before [\`file.ts:4\`](${href}) and ${href} after`)).toEqual([
    { text: 'Before ' },
    { text: 'file.ts:4', href },
    { text: ' and ' },
    { text: href, href },
    { text: ' after' },
  ]);
  expect(issueSpans('`https://example.org`')).toEqual([{ text: '`https://example.org`' }]);
});
