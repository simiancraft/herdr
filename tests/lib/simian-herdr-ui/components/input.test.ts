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
const { createInputController, inputPrimitive, renderInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/input/input.ts'
);

import type {
  InputController,
  InputRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/input/input.ts';

const { INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/input/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

describe('components/input', () => {
  test('supports headless keystroke editing, selection range, visible caret, and Enter submit', () => {
    const submitted: string[] = [];
    const controller: InputController = createInputController();
    const view = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-edit',
        ariaLabel: 'Hostname',
        defaultValue: 'alpha',
        placeholder: 'Enter hostname',
        clearOnEscape: true,
        controller,
        onSubmit: (val) => submitted.push(val),
      }),
    );

    try {
      const editor = findNodeById(view.root(), 'in-edit-editor');
      expect(editor).not.toBeNull();
      if (editor !== null) {
        expect(roleOfNode(editor)).toBe('textbox');
        expect(gpuiRoleOfNode(editor)).toBe('text_input');
        expect(attrOfNode(editor, 'aria-label')).toBe('Hostname');
        expect(attrOfNode(editor, 'aria-placeholder')).toBe('Enter hostname');
      }

      view.focus('in-edit-editor');
      expect(findNodeById(view.root(), 'in-edit-surface-caret')).not.toBeNull();
      expect(findNodeById(view.root(), 'in-edit-field-focus-ring')).not.toBeNull();

      view.pressKey('1');
      expect(controller.call((api) => api.getValue())).toBe('alpha1');

      view.pressKey('Backspace');
      expect(controller.call((api) => api.getValue())).toBe('alpha');

      view.pressKey('Home');
      view.pressKey('Delete');
      expect(controller.call((api) => api.getValue())).toBe('lpha');

      view.pressKey('a', { control: true });
      const selNode = findNodeById(view.root(), 'in-edit-surface-selection');
      expect(selNode).not.toBeNull();
      expect(selNode !== null ? collectNodeText(selNode) : []).toEqual(['lpha']);

      view.pressKey('z');
      expect(controller.call((api) => api.getValue())).toBe('z');

      view.pressKey('Enter');
      expect(submitted).toEqual(['z']);

      view.pressKey('Escape');
      expect(controller.call((api) => api.getValue())).toBe('');
      expect(collectNodeText(findNodeById(view.root(), 'in-edit-surface') as never)).toEqual([
        'Enter hostname',
      ]);
      expect(inputPrimitive.definitionName).toBe('input');
    } finally {
      view.dispose();
    }
  });

  test('renders initial selection range, handles cancelable onValueChange, and toggles clear button', () => {
    let blockChanges = true;
    const reasons: string[] = [];
    const controller = createInputController();

    const view = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-clear',
        ariaLabel: 'Query',
        defaultValue: 'Signal strength',
        defaultSelection: [0, 6],
        clearable: true,
        clearLabel: 'Clear query',
        leadingText: '/',
        trailingText: 'hosts',
        controller,
        onValueChange: (_next, details) => {
          if (blockChanges) {
            details.cancel();
            return;
          }
          reasons.push(`${details.reason}:${details.source}`);
        },
      }),
    );

    try {
      const selChip = findNodeById(view.root(), 'in-clear-surface-selection');
      expect(selChip).not.toBeNull();
      expect(selChip !== null ? collectNodeText(selChip) : []).toEqual(['Signal']);
      expect(findNodesBySlot(view.root(), 'input-leading').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'input-trailing').length).toBe(1);

      const clearBtn = findNodeById(view.root(), 'in-clear-clear');
      expect(clearBtn).not.toBeNull();
      if (clearBtn !== null) {
        expect(roleOfNode(clearBtn)).toBe('button');
        expect(attrOfNode(clearBtn, 'aria-label')).toBe('Clear query');
      }

      // Blocked by cancelable onValueChange.
      view.click('in-clear-clear');
      expect(controller.call((api) => api.getValue())).toBe('Signal strength');
      expect(findNodeById(view.root(), 'in-clear-clear')).not.toBeNull();

      // Unblocked clear empties value and hides the clear button.
      blockChanges = false;
      view.click('in-clear-clear');
      expect(controller.call((api) => api.getValue())).toBe('');
      expect(findNodeById(view.root(), 'in-clear-clear')).toBeNull();
      expect(reasons).toEqual(['clear:pointer']);
    } finally {
      view.dispose();
    }
  });

  test('exposes invalid alert message, required, readOnly, and disabled ARIA and guards', () => {
    const invalidOpts: InputRenderOptions = {
      id: 'in-invalid',
      ariaLabelledBy: 'port-label',
      ariaDescribedBy: 'port-help',
      defaultValue: '99999',
      invalid: true,
      required: true,
      validationMessage: 'Out of range.',
      focused: true,
    };
    const invalidView = mountKit((ctx) => renderInput(ctx, invalidOpts));
    try {
      const ed = findNodeById(invalidView.root(), 'in-invalid-editor');
      const msg = findNodeById(invalidView.root(), 'in-invalid-message');
      expect(ed).not.toBeNull();
      expect(msg).not.toBeNull();
      if (ed !== null && msg !== null) {
        expect(attrOfNode(ed, 'aria-labelledby')).toBe('port-label');
        expect(attrOfNode(ed, 'aria-describedby')).toBe('port-help in-invalid-message');
        expect(attrOfNode(ed, 'aria-invalid')).toBe('true');
        expect(attrOfNode(ed, 'aria-required')).toBe('true');
        expect(roleOfNode(msg)).toBe('alert');
        expect(gpuiRoleOfNode(msg)).toBe('alert');
        expect(collectNodeText(msg)).toEqual(['Out of range.']);
      }
      expect(findNodeById(invalidView.root(), 'in-invalid-field-edge-left')).not.toBeNull();
      expect(findNodeById(invalidView.root(), 'in-invalid-field-focus-ring')).not.toBeNull();
    } finally {
      invalidView.dispose();
    }

    const roCtrl = createInputController();
    const roView = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-ro',
        ariaLabel: 'Digest',
        defaultValue: 'fixed',
        readOnly: true,
        clearable: true,
        controller: roCtrl,
      }),
    );
    try {
      const ed = findNodeById(roView.root(), 'in-ro-editor');
      expect(ed !== null ? attrOfNode(ed, 'aria-readonly') : null).toBe('true');
      expect(findNodeById(roView.root(), 'in-ro-clear')).toBeNull();
      roView.focus('in-ro-editor');
      roView.pressKey('x');
      expect(roCtrl.call((api) => api.getValue())).toBe('fixed');
    } finally {
      roView.dispose();
    }

    const disSubmitted: string[] = [];
    const disCtrl = createInputController();
    const disView = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-dis',
        ariaLabel: 'Locked',
        defaultValue: 'sealed',
        disabled: true,
        clearable: true,
        pending: true,
        controller: disCtrl,
        onSubmit: (v) => disSubmitted.push(v),
      }),
    );
    try {
      const ed = findNodeById(disView.root(), 'in-dis-editor');
      expect(ed !== null ? attrOfNode(ed, 'aria-disabled') : null).toBe('true');
      expect(ed !== null ? attrOfNode(ed, 'aria-busy') : null).toBe('true');
      expect(findNodeById(disView.root(), 'in-dis-clear')).toBeNull();
      expect(findNodeById(disView.root(), 'in-dis-surface-caret')).toBeNull();
      disView.focus('in-dis-editor');
      disView.pressKey('x');
      disView.pressKey('Enter');
      expect(disCtrl.call((api) => api.getValue())).toBe('sealed');
      expect(disSubmitted).toEqual([]);
    } finally {
      disView.dispose();
    }
  });

  test('never calls InputState.new during render, upgrades lazily on click, syncs change and submit, and supports pre-allocated InputState', () => {
    const beforeCount = inputMock.created.length;
    const submitted: string[] = [];
    const focusLog: boolean[] = [];
    let controlledValue = 'seed';

    const view = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-lazy',
        ariaLabel: 'Live field',
        value: controlledValue,
        placeholder: 'Type here',
        onValueChange: (next) => {
          controlledValue = next;
        },
        onSubmit: (val) => submitted.push(val),
        onFocusChange: (f) => focusLog.push(f),
      }),
    );

    try {
      expect(inputMock.created.length).toBe(beforeCount);
      const editorBefore = findNodeById(view.root(), 'in-lazy-editor');
      expect(editorBefore !== null ? getPartMeta(editorBefore)?.focusMode : null).toBe('tab-stop');

      const surface = findNodeById(view.root(), 'in-lazy-surface');
      expect(surface).not.toBeNull();
      const cx = makeFakeContext();
      (surface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

      const addr = formatPartAddress('in-lazy', 'editor', '');
      const created = view.host.getInputState(addr) as unknown as ReturnType<
        typeof makeFakeInputState
      >;
      expect(created).toBeDefined();
      expect(created.value()).toBe('seed');
      expect(focusLog).toEqual([true]);

      view.rerender();
      const editorAfter = findNodeById(view.root(), 'in-lazy-editor');
      expect(editorAfter !== null ? getPartMeta(editorAfter)?.focusMode : null).toBe('native');
      expect(findAllNodes(view.root()).some((n) => n.kind === 'Input')).toBe(true);

      created.set_value('updated');
      created.emit('change', {}, cx);
      expect(controlledValue).toBe('updated');

      view.rerender();
      created.emit('submit', {}, cx);
      expect(submitted).toEqual(['updated']);

      created.emit('blur', {}, cx);
      expect(focusLog).toEqual([true, false]);
    } finally {
      view.dispose();
    }

    const preState = makeFakeInputState({ placeholder: 'Pre' });
    const preBefore = inputMock.created.length;
    const preView = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'in-pre',
        ariaLabel: 'Pre-allocated',
        defaultValue: 'ready',
        inputState: preState as never,
      }),
    );
    try {
      expect(inputMock.created.length).toBe(preBefore);
      expect(findAllNodes(preView.root()).some((n) => n.kind === 'Input')).toBe(true);
      expect(preState.value()).toBe('ready');
      const ed = findNodeById(preView.root(), 'in-pre-editor');
      expect(ed !== null ? getPartMeta(ed)?.focusMode : null).toBe('native');
    } finally {
      preView.dispose();
    }
  });

  test('renders every scene in INPUT_CATALOGUE_ENTRY cleanly with zero duplicate IDs', () => {
    expect(INPUT_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(INPUT_CATALOGUE_ENTRY.scenes.length).toBe(3);
    for (const scene of INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
