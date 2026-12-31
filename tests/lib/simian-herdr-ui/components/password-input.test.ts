import { describe, expect, test } from 'bun:test';
import {
  inputMock,
  makeFakeContext,
  makeFakeInputState,
  mountKit,
  setupKitTestEnv,
} from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createPasswordInputController, passwordInputPrimitive, renderPasswordInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/password-input/password-input.ts'
);

import type {
  PasswordInputController,
  PasswordInputRenderOptions,
  PasswordRevealChangeReason,
} from '../../../../src/lib/simian-herdr-ui/components/password-input/password-input.ts';

const { PASSWORD_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/password-input/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  gpuiRoleOfNode,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

describe('components/password-input', () => {
  test('masks secrets by default without leaking plaintext and toggles reveal via click, Space, and Enter', () => {
    const controller: PasswordInputController = createPasswordInputController();
    const view = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-basic',
        ariaLabel: 'Access passphrase',
        defaultValue: 'hunter2',
        controller,
      }),
    );

    try {
      const editor = findNodeById(view.root(), 'pw-basic-editor');
      const reveal = findNodeById(view.root(), 'pw-basic-reveal');
      expect(editor).not.toBeNull();
      expect(reveal).not.toBeNull();
      if (editor !== null) {
        expect(roleOfNode(editor)).toBe('textbox');
        expect(gpuiRoleOfNode(editor)).toBe('text_input');
        expect(attrOfNode(editor, 'aria-label')).toBe('Access passphrase');
      }
      if (reveal !== null) {
        expect(roleOfNode(reveal)).toBe('button');
        expect(attrOfNode(reveal, 'aria-pressed')).toBe('false');
        expect(attrOfNode(reveal, 'aria-label')).toBe('Show password');
        expect(collectNodeText(reveal)).toEqual(['Show']);
      }

      const initialText = collectNodeText(view.root());
      expect(initialText).toContain('•••••••');
      expect(initialText.join(' ')).not.toContain('hunter2');
      expect(controller.call((api) => api.isRevealed())).toBe(false);
      expect(findNodeById(view.root(), 'pw-basic-field-edge-left')).toBeNull();

      // Click reveals plaintext and updates aria-pressed, label, text, and field indicator.
      view.click('pw-basic-reveal');
      const revealedText = collectNodeText(view.root());
      expect(revealedText).toContain('hunter2');
      expect(controller.call((api) => api.isRevealed())).toBe(true);
      const revealAfterClick = findNodeById(view.root(), 'pw-basic-reveal');
      expect(revealAfterClick !== null ? attrOfNode(revealAfterClick, 'aria-pressed') : null).toBe(
        'true',
      );
      expect(revealAfterClick !== null ? attrOfNode(revealAfterClick, 'aria-label') : null).toBe(
        'Hide password',
      );
      expect(revealAfterClick !== null ? collectNodeText(revealAfterClick) : []).toEqual(['Hide']);
      expect(findNodeById(view.root(), 'pw-basic-field-edge-left')).not.toBeNull();

      // Space hides plaintext again.
      view.focus('pw-basic-reveal');
      view.pressKey('Space');
      expect(collectNodeText(view.root())).toContain('•••••••');
      expect(collectNodeText(view.root()).join(' ')).not.toContain('hunter2');
      const revealAfterSpace = findNodeById(view.root(), 'pw-basic-reveal');
      expect(revealAfterSpace !== null ? attrOfNode(revealAfterSpace, 'aria-pressed') : null).toBe(
        'false',
      );

      // Enter reveals plaintext again.
      view.pressKey('Enter');
      expect(collectNodeText(view.root())).toContain('hunter2');
      const revealAfterEnter = findNodeById(view.root(), 'pw-basic-reveal');
      expect(revealAfterEnter !== null ? attrOfNode(revealAfterEnter, 'aria-pressed') : null).toBe(
        'true',
      );
      expect(passwordInputPrimitive.definitionName).toBe('password-input');
    } finally {
      view.dispose();
    }
  });

  test('omits reveal control and locks masking when revealable is false', () => {
    const events: string[] = [];
    const controller = createPasswordInputController();
    const view = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-locked',
        ariaLabel: 'Vault key',
        defaultValue: 'topsecret',
        defaultRevealed: true,
        revealable: false,
        controller,
        onRevealedChange: (next, details) => {
          events.push(`${String(next)}:${details.reason}`);
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'pw-locked-reveal')).toBeNull();
      const text = collectNodeText(view.root());
      expect(text).toContain('•••••••••');
      expect(text.join(' ')).not.toContain('topsecret');
      expect(controller.call((api) => api.isRevealed())).toBe(false);
      expect(controller.call((api) => api.toggleReveal('pointer'))).toBe(false);
      expect(controller.call((api) => api.setRevealed(true))).toBe(false);
      expect(events).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('forces masking when disabled and enforces invalid alert and readOnly guards', () => {
    const disCtrl = createPasswordInputController();
    const disView = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-dis',
        ariaLabel: 'Disabled secret',
        defaultValue: 'neverleak',
        defaultRevealed: true,
        disabled: true,
        controller: disCtrl,
      }),
    );

    try {
      const text = collectNodeText(disView.root());
      expect(text).toContain('•••••••••');
      expect(text.join(' ')).not.toContain('neverleak');
      expect(disCtrl.call((api) => api.isRevealed())).toBe(false);
      const reveal = findNodeById(disView.root(), 'pw-dis-reveal');
      expect(reveal).not.toBeNull();
      if (reveal !== null) {
        expect(attrOfNode(reveal, 'aria-pressed')).toBe('false');
        expect(attrOfNode(reveal, 'aria-disabled')).toBe('true');
        expect(collectNodeText(reveal)).toEqual(['Show']);
      }
      disView.click('pw-dis-reveal');
      expect(collectNodeText(disView.root()).join(' ')).not.toContain('neverleak');
      expect(disCtrl.call((api) => api.toggleReveal())).toBe(false);
    } finally {
      disView.dispose();
    }

    const invalidOpts: PasswordInputRenderOptions = {
      id: 'pw-invalid',
      ariaLabelledBy: 'pw-label',
      ariaDescribedBy: 'pw-help',
      defaultValue: 'tiny',
      invalid: true,
      required: true,
      validationMessage: 'Minimum 12 characters required.',
      focused: true,
    };
    const invalidView = mountKit((ctx) => renderPasswordInput(ctx, invalidOpts));
    try {
      const ed = findNodeById(invalidView.root(), 'pw-invalid-editor');
      const msg = findNodeById(invalidView.root(), 'pw-invalid-message');
      expect(ed).not.toBeNull();
      expect(msg).not.toBeNull();
      if (ed !== null && msg !== null) {
        expect(attrOfNode(ed, 'aria-labelledby')).toBe('pw-label');
        expect(attrOfNode(ed, 'aria-describedby')).toBe('pw-help pw-invalid-message');
        expect(attrOfNode(ed, 'aria-invalid')).toBe('true');
        expect(attrOfNode(ed, 'aria-required')).toBe('true');
        expect(roleOfNode(msg)).toBe('alert');
        expect(gpuiRoleOfNode(msg)).toBe('alert');
        expect(collectNodeText(msg)).toEqual(['Minimum 12 characters required.']);
      }
      expect(findNodeById(invalidView.root(), 'pw-invalid-field-edge-left')).not.toBeNull();
      expect(findNodeById(invalidView.root(), 'pw-invalid-field-focus-ring')).not.toBeNull();
    } finally {
      invalidView.dispose();
    }

    const roCtrl = createPasswordInputController();
    const roView = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-ro',
        ariaLabel: 'Read-only key',
        defaultValue: 'ro-pass',
        readOnly: true,
        controller: roCtrl,
      }),
    );
    try {
      roView.focus('pw-ro-editor');
      roView.pressKey('x');
      expect(roCtrl.call((api) => api.getValue())).toBe('ro-pass');
      roView.click('pw-ro-reveal');
      expect(collectNodeText(roView.root())).toContain('ro-pass');
    } finally {
      roView.dispose();
    }
  });

  test('supports cancelable onRevealedChange, controller methods, and controlled revealed state', () => {
    let blockReveal = true;
    const log: Array<{
      readonly next: boolean;
      readonly reason: PasswordRevealChangeReason;
      readonly source: string;
    }> = [];
    const controller = createPasswordInputController();

    const view = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-cancel',
        ariaLabel: 'Cancelable secret',
        defaultValue: 'alpha9',
        controller,
        onRevealedChange: (next, details) => {
          log.push({ next, reason: details.reason, source: details.source });
          if (blockReveal) {
            details.cancel();
          }
        },
      }),
    );

    try {
      view.click('pw-cancel-reveal');
      expect(controller.call((api) => api.isRevealed())).toBe(false);
      expect(collectNodeText(view.root()).join(' ')).not.toContain('alpha9');

      blockReveal = false;
      view.click('pw-cancel-reveal');
      expect(controller.call((api) => api.isRevealed())).toBe(true);
      expect(collectNodeText(view.root())).toContain('alpha9');

      controller.call((api) => api.reset('programmatic'));
      view.rerender();
      expect(controller.call((api) => api.isRevealed())).toBe(false);
      expect(log).toEqual([
        { next: true, reason: 'reveal-toggle', source: 'pointer' },
        { next: true, reason: 'reveal-toggle', source: 'pointer' },
        { next: false, reason: 'reset', source: 'programmatic' },
      ]);
    } finally {
      view.dispose();
    }

    let controlledRevealed = false;
    const ctrlView = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-ctrl',
        ariaLabel: 'Controlled secret',
        defaultValue: 'beta8',
        revealed: controlledRevealed,
        onRevealedChange: (next) => {
          controlledRevealed = next;
        },
      }),
    );

    try {
      expect(collectNodeText(ctrlView.root()).join(' ')).not.toContain('beta8');
      ctrlView.click('pw-ctrl-reveal');
      expect(controlledRevealed).toBe(true);
      ctrlView.rerender();
      expect(collectNodeText(ctrlView.root())).toContain('beta8');
    } finally {
      ctrlView.dispose();
    }

    // Dynamically flipping disabled or revealable re-masks an already-revealed secret.
    let dynDisabled = false;
    let dynRevealable = true;
    const dynCtrl = createPasswordInputController();
    const dynView = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-dyn',
        ariaLabel: 'Dynamic secret',
        defaultValue: 'gamma7',
        defaultRevealed: true,
        disabled: dynDisabled,
        revealable: dynRevealable,
        controller: dynCtrl,
      }),
    );
    try {
      expect(collectNodeText(dynView.root())).toContain('gamma7');
      dynDisabled = true;
      dynView.rerender();
      expect(collectNodeText(dynView.root()).join(' ')).not.toContain('gamma7');
      expect(dynCtrl.call((api) => api.isRevealed())).toBe(false);

      dynDisabled = false;
      dynRevealable = false;
      dynView.rerender();
      expect(findNodeById(dynView.root(), 'pw-dyn-reveal')).toBeNull();
      expect(collectNodeText(dynView.root()).join(' ')).not.toContain('gamma7');
      expect(dynCtrl.call((api) => api.isRevealed())).toBe(false);
    } finally {
      dynView.dispose();
    }
  });

  test('allocates InputState lazily on click and flips created.isMasked() on reveal toggle', () => {
    const beforeCount = inputMock.created.length;
    const submitted: string[] = [];
    let controlledValue = 's3cr3t';

    const view = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-lazy',
        ariaLabel: 'Live secret',
        value: controlledValue,
        onValueChange: (next) => {
          controlledValue = next;
        },
        onSubmit: (val) => submitted.push(val),
      }),
    );

    try {
      expect(inputMock.created.length).toBe(beforeCount);
      const editorBefore = findNodeById(view.root(), 'pw-lazy-editor');
      expect(editorBefore !== null ? getPartMeta(editorBefore)?.focusMode : null).toBe('tab-stop');

      const surface = findNodeById(view.root(), 'pw-lazy-surface');
      expect(surface).not.toBeNull();
      const cx = makeFakeContext();
      (surface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      const addr = formatPartAddress('pw-lazy', 'editor', '');
      const created = view.host.getInputState(addr) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();
      expect(created.value()).toBe('s3cr3t');
      expect(created.isMasked()).toBe(true);

      view.rerender();
      const editorAfter = findNodeById(view.root(), 'pw-lazy-editor');
      expect(editorAfter !== null ? getPartMeta(editorAfter)?.focusMode : null).toBe('native');
      expect(findAllNodes(view.root()).some((n) => n.kind === 'Input')).toBe(true);

      // Reveal toggle flips InputState.isMasked() from true -> false -> true.
      view.click('pw-lazy-reveal');
      expect(created.isMasked()).toBe(false);

      view.click('pw-lazy-reveal');
      expect(created.isMasked()).toBe(true);

      created.set_value('rotated');
      created.emit('change', {}, cx);
      expect(controlledValue).toBe('rotated');

      view.rerender();
      created.emit('submit', {}, cx);
      expect(submitted).toEqual(['rotated']);
    } finally {
      view.dispose();
    }

    const preState = makeFakeInputState({ placeholder: 'Secret' });
    const preBefore = inputMock.created.length;
    const preView = mountKit((ctx) =>
      renderPasswordInput(ctx, {
        id: 'pw-pre',
        ariaLabel: 'Pre-allocated secret',
        defaultValue: 'preset',
        inputState: preState as never,
      }),
    );
    try {
      expect(inputMock.created.length).toBe(preBefore);
      expect(preState.isMasked()).toBe(true);
    } finally {
      preView.dispose();
    }
  });

  test('renders every scene in PASSWORD_INPUT_CATALOGUE_ENTRY cleanly with zero duplicate IDs', () => {
    expect(PASSWORD_INPUT_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(PASSWORD_INPUT_CATALOGUE_ENTRY.scenes.length).toBe(3);
    for (const scene of PASSWORD_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
