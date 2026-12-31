import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { keyboardHintPrimitive, renderKeyboardHint } = await import(
  '../../../../src/lib/simian-herdr-ui/components/keyboard-hint/keyboard-hint.ts'
);
const { KEYBOARD_HINT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/keyboard-hint/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/keyboard-hint', () => {
  test('renders passive modifier chords, long key names, and action caption with zero button role or hover', () => {
    const view = mountKit((ctx) =>
      renderKeyboardHint(ctx, {
        id: 'kh-chord',
        keys: ['Ctrl', 'Shift', 'P'],
        joiner: '+',
        action: 'Command palette',
      }),
    );

    try {
      expect(findNodesByRole(view.root(), ['button']).length).toBe(0);
      expect(view.tabStops().length).toBe(0);
      expect(findNodesBySlot(view.root(), 'keyboard-hint-keycap').length).toBe(3);
      expect(findNodesBySlot(view.root(), 'keyboard-hint-joiner').length).toBe(2);
      expect(findNodesBySlot(view.root(), 'keyboard-hint-action').length).toBe(1);
      expect(collectNodeText(view.root())).toEqual([
        'Ctrl',
        '+',
        'Shift',
        '+',
        'P',
        'Command palette',
      ]);
      expect(attrOfNode(view.root(), 'aria-label')).toBe('Command palette (Ctrl + Shift + P)');

      for (const node of findAllNodes(view.root())) {
        const hasInteractiveStyle = node.calls.some(
          (c) => c.method === 'hover' || c.method === 'active' || c.method === 'cursor_pointer',
        );
        expect(hasInteractiveStyle).toBe(false);
      }
      expect(keyboardHintPrimitive.definitionName).toBe('keyboard-hint');
    } finally {
      view.dispose();
    }
  });

  test('supports long key names, compact vs regular minimum heights, and disabled commands with values intact', () => {
    const compact = mountKit((ctx) =>
      renderKeyboardHint(ctx, {
        id: 'kh-long',
        keys: ['Backspace'],
        action: 'Delete',
        density: 'compact',
      }),
    );
    const compactCap = findNodesBySlot(compact.root(), 'keyboard-hint-keycap')[0];
    expect(compactCap !== undefined && readLastCallArg(compactCap, 'min_h')).toBe(20);
    compact.dispose();

    const disabled = mountKit((ctx) =>
      renderKeyboardHint(ctx, {
        id: 'kh-dis',
        keys: ['Alt', 'PageDown'],
        action: 'Unavailable command',
        disabled: true,
        density: 'regular',
      }),
    );
    const regularCap = findNodesBySlot(disabled.root(), 'keyboard-hint-keycap')[0];
    expect(regularCap !== undefined && readLastCallArg(regularCap, 'min_h')).toBe(24);
    expect(attrOfNode(disabled.root(), 'aria-disabled')).toBe('true');
    expect(collectNodeText(disabled.root())).toContain('PageDown');
    expect(collectNodeText(disabled.root())).toContain('Unavailable command');
    disabled.dispose();
  });

  test('renders every scene in KEYBOARD_HINT_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of KEYBOARD_HINT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
