import { describe, expect, test } from 'bun:test';
import {
  makeFakeContext,
  makeFakeTextareaState,
  mountKit,
  setupKitTestEnv,
  textareaMock,
} from '../standin.ts';

await setupKitTestEnv();

const { TEXTAREA_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/textarea/scene.ts'
);
const { createTextareaController, renderTextarea, textareaPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/textarea/textarea.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  isNodeDisabled,
  isNodeReadOnly,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

describe('components/textarea', () => {
  test('inserts newlines on Enter, submits on Ctrl+Enter and Cmd+Enter, and supports keyboard editing and controller', () => {
    const controller = createTextareaController();
    const submitted: string[] = [];
    const changes: string[] = [];

    const view = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-edit',
        ariaLabel: 'Notes',
        defaultValue: 'Line one',
        controller,
        onValueChange: (val) => changes.push(val),
        onSubmit: (val) => submitted.push(val),
      }),
    );

    try {
      const field = findNodeById(view.root(), 'ta-edit-field');
      expect(field).not.toBeNull();
      if (field === null) return;

      expect(roleOfNode(field)).toBe('textbox');
      expect(attrOfNode(field, 'aria-multiline')).toBe('true');
      expect(tabStopInfoOf(field)).toEqual({ tabIndex: 0, tabStop: true });

      view.focus('ta-edit-field');
      view.pressKey('Enter');
      view.pressKey('a');
      view.pressKey('b');
      expect(controller.call((api) => api.getValue())).toBe('Line one\nab');
      expect(submitted).toEqual([]);

      view.pressKey('Backspace');
      expect(controller.call((api) => api.getValue())).toBe('Line one\na');

      view.pressKey('Enter', { control: true });
      view.pressKey('Enter', { platform: true });
      expect(submitted).toEqual(['Line one\na', 'Line one\na']);
      expect(changes.length).toBeGreaterThanOrEqual(4);
      expect(textareaPrimitive.definitionName).toBe('textarea');
    } finally {
      view.dispose();
    }
  });

  test('renders visible selection range highlight, focused caret, warm focus ring, and maxLength counter', () => {
    const controller = createTextareaController();
    const view = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-sel',
        ariaLabel: 'Brief',
        defaultValue: 'alpha beta gamma',
        defaultSelection: [6, 10],
        maxLength: 20,
        showCount: true,
        hint: 'Press Ctrl+Enter',
        focused: true,
        controller,
      }),
    );

    try {
      const selNode = findNodeById(view.root(), 'ta-sel-hosted-selection');
      expect(selNode).not.toBeNull();
      expect(selNode !== null ? collectNodeText(selNode) : []).toEqual(['beta']);
      expect(findNodeById(view.root(), 'ta-sel-field-focus-ring')).not.toBeNull();

      const countNode = findNodeById(view.root(), 'ta-sel-count');
      expect(countNode !== null ? collectNodeText(countNode) : []).toEqual(['16 / 20']);
      const hintNode = findNodeById(view.root(), 'ta-sel-hint');
      expect(hintNode !== null ? collectNodeText(hintNode) : []).toEqual(['Press Ctrl+Enter']);

      controller.call((api) => api.setSelection(5, 5));
      view.rerender();
      expect(findNodeById(view.root(), 'ta-sel-hosted-selection')).toBeNull();
      expect(findNodeById(view.root(), 'ta-sel-hosted-caret')).not.toBeNull();

      controller.call((api) => api.setValue('1234567890123456789012345'));
      view.rerender();
      expect(controller.call((api) => api.getValue())).toBe('12345678901234567890');
      const countAtMax = findNodeById(view.root(), 'ta-sel-count');
      expect(countAtMax !== null ? collectNodeText(countAtMax) : []).toEqual(['20 / 20']);
    } finally {
      view.dispose();
    }
  });

  test('enforces invalid, required, readOnly, and disabled semantics and guards', () => {
    const invalidView = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-inv',
        ariaLabel: 'Summary',
        required: true,
        invalid: true,
        validationMessage: 'Description is required.',
      }),
    );
    try {
      const field = findNodeById(invalidView.root(), 'ta-inv-field');
      const msg = findNodeById(invalidView.root(), 'ta-inv-message');
      expect(field).not.toBeNull();
      expect(msg).not.toBeNull();
      if (field !== null && msg !== null) {
        expect(attrOfNode(field, 'aria-invalid')).toBe('true');
        expect(attrOfNode(field, 'aria-required')).toBe('true');
        expect(attrOfNode(field, 'aria-describedby')).toBe('ta-inv-message');
        expect(attrOfNode(field, 'aria-errormessage')).toBe('ta-inv-message');
        expect(attrOfNode(msg, 'aria-live')).toBe('assertive');
        expect(collectNodeText(msg)).toEqual(['Description is required.']);
      }
    } finally {
      invalidView.dispose();
    }

    const roController = createTextareaController();
    const roView = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-ro',
        ariaLabel: 'Read only',
        readOnly: true,
        defaultValue: 'Immutable text',
        controller: roController,
      }),
    );
    try {
      const field = findNodeById(roView.root(), 'ta-ro-field');
      expect(field !== null && isNodeReadOnly(field)).toBe(true);
      roView.focus('ta-ro-field');
      roView.pressKey('Enter');
      roView.pressKey('Backspace');
      expect(roController.call((api) => api.getValue())).toBe('Immutable text');
      roView.pressKey('Home');
      expect(roController.call((api) => api.getSelection())).toEqual([0, 0]);
    } finally {
      roView.dispose();
    }

    const disController = createTextareaController();
    const disSubmits: string[] = [];
    const disView = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-dis',
        ariaLabel: 'Disabled field',
        disabled: true,
        defaultValue: 'Locked',
        controller: disController,
        onSubmit: (v) => disSubmits.push(v),
      }),
    );
    try {
      const field = findNodeById(disView.root(), 'ta-dis-field');
      expect(field).not.toBeNull();
      if (field !== null) {
        expect(isNodeDisabled(field)).toBe(true);
        expect(tabStopInfoOf(field)).toEqual({ tabIndex: null, tabStop: false });
      }
      expect(disController.call((api) => api.setValue('Changed'))).toBe(false);
      expect(disController.call((api) => api.submit())).toBe(false);
      expect(disSubmits).toEqual([]);
      expect(findNodesBySlot(disView.root(), 'textarea-footer')).toEqual([]);
    } finally {
      disView.dispose();
    }
  });

  test('never allocates TextareaState during render, upgrades lazily on click with rows/autoGrow/softWrap, supports pre-allocated state, and configures bounded overflow_y_scroll', () => {
    const beforeCount = textareaMock.created.length;
    const controller = createTextareaController();

    const view = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-lazy',
        ariaLabel: 'Lazy editor',
        rows: 4,
        autoGrow: [2, 6],
        softWrap: false,
        defaultValue: 'Row 1\nRow 2',
        controller,
      }),
    );

    try {
      expect(textareaMock.created.length).toBe(beforeCount);

      const field = findNodeById(view.root(), 'ta-lazy-field');
      expect(field).not.toBeNull();
      if (field !== null) {
        expect(field.calls.some((c) => c.method === 'overflow_y_scroll')).toBe(true);
        expect(typeof readLastCallArg(field, 'min_h')).toBe('number');
        expect(typeof readLastCallArg(field, 'max_h')).toBe('number');
      }

      const hosted = findNodeById(view.root(), 'ta-lazy-hosted');
      expect(hosted).not.toBeNull();
      const cx = makeFakeContext();
      (hosted as unknown as MouseDownNode | null)?.mouseDown.get('left')?.({}, cx);

      expect(textareaMock.created.length).toBe(beforeCount + 1);
      const created = view.host.getTextareaState('ta-lazy:field') as unknown as ReturnType<
        typeof makeFakeTextareaState
      >;
      expect(created).toBeDefined();
      expect(created.layoutConfig()).toEqual({
        rows: 4,
        autoGrow: [2, 6],
        softWrap: false,
      });

      view.rerender();
      expect(findAllNodes(view.root()).some((n) => n.kind === 'Textarea')).toBe(true);

      created.set_value('Updated\nMultiline');
      created.emit('change', {}, cx);
      expect(controller.call((api) => api.getValue())).toBe('Updated\nMultiline');
    } finally {
      view.dispose();
    }

    const preState = makeFakeTextareaState({ placeholder: 'Pre', rows: 5 });
    const preView = mountKit((ctx) =>
      renderTextarea(ctx, {
        id: 'ta-pre',
        ariaLabel: 'Pre-allocated editor',
        textareaState: preState as never,
        rows: 5,
        density: 'compact',
        defaultValue: 'Pre-seeded value',
      }),
    );
    try {
      expect(findAllNodes(preView.root()).some((n) => n.kind === 'Textarea')).toBe(true);
      expect(preState.value()).toBe('Pre-seeded value');
      expect(preState.layoutConfig()).toEqual({ rows: 5, autoGrow: null, softWrap: true });
      const compactField = findNodeById(preView.root(), 'ta-pre-field');
      const regularView = mountKit((ctx) =>
        renderTextarea(ctx, {
          id: 'ta-reg',
          ariaLabel: 'Regular editor',
          rows: 5,
          density: 'regular',
          defaultValue: 'Regular height',
        }),
      );
      const regularField = findNodeById(regularView.root(), 'ta-reg-field');
      expect(
        compactField !== null &&
          regularField !== null &&
          Number(readLastCallArg(compactField, 'min_h')) <
            Number(readLastCallArg(regularField, 'min_h')),
      ).toBe(true);
      regularView.dispose();
    } finally {
      preView.dispose();
    }
  });

  test('renders every scene in TEXTAREA_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    expect(TEXTAREA_CATALOGUE_ENTRY.id).toBe('textarea');
    expect(TEXTAREA_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(TEXTAREA_CATALOGUE_ENTRY.summary).toBe(
      'Edit multiline text with wrapping, selection, and vertical overflow.',
    );

    for (const scene of TEXTAREA_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
