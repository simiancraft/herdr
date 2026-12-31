import { describe, expect, test } from 'bun:test';
import {
  findTreeAncestry,
  flattenVisibleTree,
  resolveTreeKeyAction,
  type TreeNodeInput,
} from '../../../../src/lib/simian-herdr-ui/behaviors/tree.ts';

const SAMPLE_TREE: readonly TreeNodeInput[] = [
  {
    id: 'src',
    label: 'src',
    children: [
      {
        id: 'lib',
        label: 'lib',
        children: [{ id: 'button', label: 'button.ts' }],
      },
      { id: 'locked', label: 'locked.ts', disabled: true },
    ],
  },
  { id: 'readme', label: 'README.md' },
];

describe('behaviors/tree', () => {
  test('flattens visible nodes with 1-based levels/positions/ancestry and resolves APG Tree keyboard transitions', () => {
    const collapsed = flattenVisibleTree(SAMPLE_TREE, new Set());
    expect(collapsed.map((n) => n.id)).toEqual(['src', 'readme']);
    expect(resolveTreeKeyAction(collapsed, 'src', 'ArrowRight')).toEqual({
      kind: 'expand',
      id: 'src',
    });

    const expanded = flattenVisibleTree(SAMPLE_TREE, new Set(['src', 'lib']));
    expect(expanded.map((n) => `${n.id}:L${n.level}:${n.posInSet}/${n.setSize}`)).toEqual([
      'src:L1:1/2',
      'lib:L2:1/2',
      'button:L3:1/1',
      'locked:L2:2/2',
      'readme:L1:2/2',
    ]);

    const leaf = expanded.find((n) => n.id === 'button');
    expect(leaf?.ancestryLabels).toEqual(['src', 'lib', 'button.ts']);
    expect(findTreeAncestry(SAMPLE_TREE, 'button')?.labels).toEqual(['src', 'lib', 'button.ts']);

    // ArrowRight on expanded branch focuses first enabled child.
    expect(resolveTreeKeyAction(expanded, 'src', 'ArrowRight')).toEqual({
      kind: 'focus',
      id: 'lib',
    });
    // ArrowLeft on leaf moves focus to parent branch.
    expect(resolveTreeKeyAction(expanded, 'button', 'ArrowLeft')).toEqual({
      kind: 'focus',
      id: 'lib',
    });
    // ArrowLeft on expanded branch collapses it.
    expect(resolveTreeKeyAction(expanded, 'lib', 'ArrowLeft')).toEqual({
      kind: 'collapse',
      id: 'lib',
    });
    // ArrowDown skips disabled locked.ts and lands on readme.
    expect(resolveTreeKeyAction(expanded, 'button', 'ArrowDown')).toEqual({
      kind: 'focus',
      id: 'readme',
    });
    expect(resolveTreeKeyAction(expanded, 'readme', 'Home')).toEqual({
      kind: 'focus',
      id: 'src',
    });
    expect(resolveTreeKeyAction(expanded, 'src', 'Enter')).toEqual({
      kind: 'select',
      id: 'src',
    });
  });
});
