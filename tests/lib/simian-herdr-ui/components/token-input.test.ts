import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { TOKEN_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/token-input/scene.ts'
);
const { createTokenInputController, renderTokenInput, tokenInputPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/token-input/token-input.ts'
);
const { attrOfNode, collectNodeText, findDuplicateIds, findNodeById, findNodesBySlot, roleOfNode } =
  await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/token-input', () => {
  test('adds tokens via Enter and comma delimiters, removes via chip button or empty-draft Backspace, and splits comma-separated paste', () => {
    const controller = createTokenInputController();
    const log: Array<{ tokens: readonly string[]; reason: string }> = [];

    const view = mountKit((ctx) =>
      renderTokenInput(ctx, {
        id: 'tk-live',
        ariaLabel: 'Labels',
        defaultTokens: ['alpha'],
        clearable: true,
        controller,
        onTokensChange: (tokens, details) => {
          log.push({ tokens, reason: details.reason });
        },
      }),
    );

    try {
      expect(findNodesBySlot(view.root(), 'token-input-item').length).toBe(1);
      expect(findNodeById(view.root(), 'tk-live-tag-0-remove')).not.toBeNull();

      view.focus('tk-live-editor');
      view.pressKey('b');
      view.pressKey('e');
      view.pressKey('t');
      view.pressKey('a');
      view.pressKey('Enter');
      expect(controller.call((api) => api.getTokens())).toEqual(['alpha', 'beta']);
      expect(controller.call((api) => api.getInputValue())).toBe('');

      view.pressKey('g');
      view.pressKey('a');
      view.pressKey('m');
      view.pressKey(',');
      expect(controller.call((api) => api.getTokens())).toEqual(['alpha', 'beta', 'gam']);

      view.click('tk-live-tag-1-remove');
      expect(controller.call((api) => api.getTokens())).toEqual(['alpha', 'gam']);

      view.focus('tk-live-editor');
      view.pressKey('Backspace');
      expect(controller.call((api) => api.getTokens())).toEqual(['alpha']);

      controller.call((api) => api.paste('delta, epsilon, zeta'));
      view.rerender();
      expect(controller.call((api) => api.getTokens())).toEqual([
        'alpha',
        'delta',
        'epsilon',
        'zeta',
      ]);

      view.click('tk-live-clear');
      expect(controller.call((api) => api.getTokens())).toEqual([]);
      expect(findNodesBySlot(view.root(), 'token-input-list').length).toBe(0);

      expect(log.map((e) => e.reason)).toEqual([
        'add',
        'add',
        'remove',
        'backspace',
        'paste',
        'clear',
      ]);
      expect(tokenInputPrimitive.definitionName).toBe('token-input');
    } finally {
      view.dispose();
    }
  });

  test('enforces duplicate rejection, maxTokens, validateToken, and cancelable onTokensChange without losing draft', () => {
    const controller = createTokenInputController();
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderTokenInput(ctx, {
        id: 'tk-val',
        defaultTokens: ['core', 'ui'],
        maxTokens: 3,
        validateToken: (tok) => (tok.length < 2 ? 'Token must be at least 2 characters' : null),
        controller,
        onTokensChange: (_tokens, details) => {
          if (cancelNext) details.cancel();
        },
      }),
    );

    try {
      expect(collectNodeText(view.root())).toContain('2 / 3');

      view.focus('tk-val-editor');
      controller.call((api) => api.setInputValue('core'));
      view.rerender();
      view.pressKey('Enter');
      expect(controller.call((api) => api.getTokens())).toEqual(['core', 'ui']);
      expect(controller.call((api) => api.getInputValue())).toBe('core');
      const msg1 = findNodeById(view.root(), 'tk-val-message');
      expect(msg1 !== null && roleOfNode(msg1)).toBe('alert');
      expect(msg1 !== null && collectNodeText(msg1).join(' ')).toContain('Duplicate');

      controller.call((api) => api.setInputValue('x'));
      view.rerender();
      view.pressKey('Enter');
      expect(controller.call((api) => api.getInputValue())).toBe('x');
      expect(collectNodeText(view.root()).join(' ')).toContain('at least 2 characters');

      cancelNext = true;
      controller.call((api) => api.setInputValue('ops'));
      view.rerender();
      view.pressKey('Enter');
      expect(controller.call((api) => api.getTokens())).toEqual(['core', 'ui']);
      cancelNext = false;

      view.pressKey('Enter');
      expect(controller.call((api) => api.getTokens())).toEqual(['core', 'ui', 'ops']);
      expect(collectNodeText(view.root())).toContain('3 / 3');

      controller.call((api) => api.setInputValue('extra'));
      view.rerender();
      view.pressKey('Enter');
      expect(controller.call((api) => api.getTokens())).toEqual(['core', 'ui', 'ops']);
      expect(collectNodeText(view.root()).join(' ')).toContain('Maximum of 3 tokens');
    } finally {
      view.dispose();
    }
  });

  test('hides chip remove triggers when readOnly or disabled and preserves committed values', () => {
    const ro = mountKit((ctx) =>
      renderTokenInput(ctx, {
        id: 'tk-ro',
        tokens: ['one', 'two'],
        readOnly: true,
        clearable: true,
      }),
    );
    expect(findNodeById(ro.root(), 'tk-ro-tag-0-remove')).toBeNull();
    expect(findNodeById(ro.root(), 'tk-ro-clear')).toBeNull();
    ro.focus('tk-ro-editor');
    ro.pressKey('Backspace');
    expect(attrOfNode(ro.root(), 'data-count')).toBe('2');
    ro.dispose();

    const dis = mountKit((ctx) =>
      renderTokenInput(ctx, { id: 'tk-dis', tokens: ['one'], disabled: true }),
    );
    expect(attrOfNode(dis.root(), 'aria-disabled')).toBe('true');
    expect(findNodeById(dis.root(), 'tk-dis-tag-0-remove')).toBeNull();
    dis.dispose();
  });

  test('renders every scene in TOKEN_INPUT_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of TOKEN_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
