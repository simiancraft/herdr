import { describe, expect, test } from 'bun:test';
import type { FakeInputState, RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { inputMock, makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { createNumberInputController, numberInputPrimitive, renderNumberInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/number-input/number-input.ts'
);
const { NUMBER_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/number-input/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  isNodeDisabled,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/number-input', () => {
  test('steps and clamps on ArrowUp, ArrowDown, Shift+Arrow, PageUp, PageDown, Home, and End with required spinbutton ARIA', () => {
    const changes: Array<{ value: number | null; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-keys',
        ariaLabel: 'Latency budget',
        defaultValue: 20,
        min: 10,
        max: 100,
        step: 2,
        unit: 'ms',
        onValueChange: (next, details) => {
          changes.push({ value: next, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const spin = () => findNodeById(view.root(), 'ni-keys-spinbutton');
      const spinBefore = spin();
      expect(spinBefore).not.toBeNull();
      if (spinBefore !== null) {
        expect(roleOfNode(spinBefore)).toBe('spinbutton');
        expect(gpuiRoleOfNode(spinBefore)).toBe('spin_button');
        expect(attrOfNode(spinBefore, 'aria-valuenow')).toBe('20');
        expect(attrOfNode(spinBefore, 'aria-valuetext')).toBe('20 ms');
        expect(attrOfNode(spinBefore, 'aria-valuemin')).toBe('10');
        expect(attrOfNode(spinBefore, 'aria-valuemax')).toBe('100');
      }

      const unitNode = findNodeById(view.root(), 'ni-keys-unit');
      expect(unitNode !== null ? collectNodeText(unitNode) : []).toEqual(['ms']);

      view.focus('ni-keys-spinbutton');

      view.pressKey('ArrowUp');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('22');

      view.pressKey('ArrowDown');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('20');

      view.pressKey('ArrowUp', { shift: true });
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('40');

      view.pressKey('ArrowDown', { shift: true });
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('20');

      view.pressKey('PageUp');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('40');

      view.pressKey('PageDown');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('20');

      view.pressKey('PageDown');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('10');

      view.pressKey('ArrowDown');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('10');

      view.pressKey('End');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('100');

      view.pressKey('ArrowUp');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('100');

      view.pressKey('Home');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('10');

      expect(changes[0]).toEqual({ value: 22, reason: 'step-key', source: 'keyboard' });
      expect(changes[changes.length - 1]).toEqual({
        value: 10,
        reason: 'step-key',
        source: 'keyboard',
      });
    } finally {
      view.dispose();
    }

    const emptyUnbounded = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-empty',
        defaultValue: null,
        step: 0.5,
        precision: 1,
      }),
    );
    try {
      const spinNode = findNodeById(emptyUnbounded.root(), 'ni-empty-spinbutton');
      expect(spinNode).not.toBeNull();
      if (spinNode !== null) {
        expect(attrOfNode(spinNode, 'aria-valuenow')).toBe('0');
        expect(attrOfNode(spinNode, 'aria-valuetext')).toBe('Empty');
        expect(attrOfNode(spinNode, 'aria-valuemin')).toBeUndefined();
        expect(attrOfNode(spinNode, 'aria-valuemax')).toBeUndefined();
      }
      expect(findNodesBySlot(emptyUnbounded.root(), 'number-input-unit').length).toBe(0);

      emptyUnbounded.focus('ni-empty-spinbutton');
      emptyUnbounded.pressKey('Home');
      emptyUnbounded.pressKey('End');
      expect(
        attrOfNode(
          findNodeById(emptyUnbounded.root(), 'ni-empty-spinbutton') as never,
          'aria-valuetext',
        ),
      ).toBe('Empty');

      emptyUnbounded.pressKey('ArrowUp');
      const afterFirst = findNodeById(emptyUnbounded.root(), 'ni-empty-spinbutton');
      expect(afterFirst !== null ? attrOfNode(afterFirst, 'aria-valuenow') : null).toBe('0');
      expect(afterFirst !== null ? attrOfNode(afterFirst, 'aria-valuetext') : null).toBe('0.0');

      emptyUnbounded.pressKey('ArrowUp');
      const afterSecond = findNodeById(emptyUnbounded.root(), 'ni-empty-spinbutton');
      expect(afterSecond !== null ? attrOfNode(afterSecond, 'aria-valuenow') : null).toBe('0.5');
      expect(afterSecond !== null ? attrOfNode(afterSecond, 'aria-valuetext') : null).toBe('0.5');
    } finally {
      emptyUnbounded.dispose();
    }
  });

  test('handles increment and decrement clicks, boundary disabling, showControls, disabled, and readOnly', () => {
    const view = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-btn',
        ariaLabel: 'Workers',
        defaultValue: 2,
        min: 1,
        max: 3,
        step: 1,
        unit: 'workers',
      }),
    );

    try {
      const dec = () => findNodeById(view.root(), 'ni-btn-decrement');
      const inc = () => findNodeById(view.root(), 'ni-btn-increment');
      const spin = () => findNodeById(view.root(), 'ni-btn-spinbutton');

      expect(dec() !== null ? collectNodeText(dec() as never) : []).toEqual(['−']);
      expect(inc() !== null ? collectNodeText(inc() as never) : []).toEqual(['+']);
      expect(isNodeDisabled(dec() as never)).toBe(false);
      expect(isNodeDisabled(inc() as never)).toBe(false);

      view.click('ni-btn-decrement');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('1');
      expect(isNodeDisabled(dec() as never)).toBe(true);
      expect(isNodeDisabled(inc() as never)).toBe(false);

      view.click('ni-btn-increment');
      view.click('ni-btn-increment');
      expect(attrOfNode(spin() as never, 'aria-valuenow')).toBe('3');
      expect(isNodeDisabled(dec() as never)).toBe(false);
      expect(isNodeDisabled(inc() as never)).toBe(true);
    } finally {
      view.dispose();
    }

    const noControls = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-nocontrols',
        defaultValue: 10,
        showControls: false,
      }),
    );
    expect(findNodesBySlot(noControls.root(), 'number-input-controls').length).toBe(0);
    expect(findNodesBySlot(noControls.root(), 'number-input-decrement').length).toBe(0);
    expect(findNodesBySlot(noControls.root(), 'number-input-increment').length).toBe(0);
    noControls.dispose();

    const roView = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-ro',
        defaultValue: 5,
        min: 0,
        max: 10,
        readOnly: true,
      }),
    );
    expect(isNodeDisabled(findNodeById(roView.root(), 'ni-ro-decrement') as never)).toBe(true);
    expect(isNodeDisabled(findNodeById(roView.root(), 'ni-ro-increment') as never)).toBe(true);
    roView.click('ni-ro-increment');
    expect(
      attrOfNode(findNodeById(roView.root(), 'ni-ro-spinbutton') as never, 'aria-valuenow'),
    ).toBe('5');
    roView.dispose();

    const disView = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-dis',
        defaultValue: 5,
        min: 0,
        max: 10,
        disabled: true,
      }),
    );
    expect(isNodeDisabled(findNodeById(disView.root(), 'ni-dis-spinbutton') as never)).toBe(true);
    expect(isNodeDisabled(findNodeById(disView.root(), 'ni-dis-decrement') as never)).toBe(true);
    expect(isNodeDisabled(findNodeById(disView.root(), 'ni-dis-increment') as never)).toBe(true);
    disView.focus('ni-dis-spinbutton');
    disView.pressKey('ArrowUp');
    expect(
      attrOfNode(findNodeById(disView.root(), 'ni-dis-spinbutton') as never, 'aria-valuenow'),
    ).toBe('5');
    disView.dispose();
  });

  test('lazily allocates InputState on click with stepConfig sync, parses typed drafts, and flags malformed drafts', () => {
    const beforeInputs = inputMock.created.length;
    const submitted: Array<number | null> = [];
    const view = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-live',
        ariaLabel: 'Threshold',
        defaultValue: 25,
        min: 0,
        max: 100,
        step: 5,
        unit: '%',
        onSubmit: (val) => submitted.push(val),
      }),
    );

    try {
      expect(inputMock.created.length).toBe(beforeInputs);
      const addr = formatPartAddress('ni-live', 'spinbutton', '');
      expect(view.host.getInputState(addr)).toBeUndefined();

      const editor = findNodeById(view.root(), 'ni-live-editor') as unknown as RecordedNode | null;
      expect(editor).not.toBeNull();
      const cx = makeFakeContext();
      editor?.mouseDown.get('left')?.({}, cx);

      const inputState = view.host.getInputState(addr) as unknown as FakeInputState | undefined;
      expect(inputState).toBeDefined();
      expect(inputState?.value()).toBe('25');
      expect(inputState?.stepConfig()).toEqual({ step: 5, min: 0, max: 100 });

      view.rerender();
      expect(findAllNodes(view.root()).some((n) => n.kind === 'Input')).toBe(true);

      inputState?.set_value('42');
      inputState?.emit('change', {}, cx);
      view.rerender();
      const spinValid = findNodeById(view.root(), 'ni-live-spinbutton');
      expect(spinValid !== null ? attrOfNode(spinValid, 'aria-valuenow') : null).toBe('42');
      expect(spinValid !== null ? attrOfNode(spinValid, 'aria-valuetext') : null).toBe('42%');
      expect(spinValid !== null ? attrOfNode(spinValid, 'aria-invalid') : null).toBeUndefined();

      inputState?.set_value('12px');
      inputState?.emit('change', {}, cx);
      view.rerender();
      const spinInvalid = findNodeById(view.root(), 'ni-live-spinbutton');
      expect(spinInvalid !== null ? attrOfNode(spinInvalid, 'aria-valuenow') : null).toBe('42');
      expect(spinInvalid !== null ? attrOfNode(spinInvalid, 'aria-invalid') : null).toBe('true');
      const msg = findNodeById(view.root(), 'ni-live-message');
      expect(msg !== null ? collectNodeText(msg) : []).toEqual(['Enter a valid number']);

      inputState?.set_value('');
      inputState?.emit('change', {}, cx);
      view.rerender();
      const emptyMsg = findNodeById(view.root(), 'ni-live-message');
      expect(emptyMsg !== null ? collectNodeText(emptyMsg) : []).toEqual(['Value is required']);

      inputState?.set_value('250');
      inputState?.emit('change', {}, cx);
      inputState?.emit('submit', { shift: false }, cx);
      view.rerender();
      const spinClamped = findNodeById(view.root(), 'ni-live-spinbutton');
      expect(spinClamped !== null ? attrOfNode(spinClamped, 'aria-valuenow') : null).toBe('100');
      expect(spinClamped !== null ? attrOfNode(spinClamped, 'aria-invalid') : null).toBeUndefined();
      expect(submitted).toEqual([100]);

      view.dispose();
      expect(inputState?.isReleased()).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('supports cancelable onValueChange, allowEmpty, controller API, and controlled mode', () => {
    let cancelNext = true;
    const controller = createNumberInputController();
    const cancelView = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-cancel',
        defaultValue: 30,
        min: 0,
        max: 100,
        step: 5,
        allowEmpty: true,
        controller,
        onValueChange: (_next, details) => {
          if (cancelNext) details.cancel();
        },
      }),
    );

    try {
      cancelView.click('ni-cancel-increment');
      expect(controller.call((api) => api.getValue())).toBe(30);

      controller.call((api) => api.setDraft('80'));
      expect(controller.call((api) => api.getValue())).toBe(30);
      expect(controller.call((api) => api.getDraft())).toBe('30');

      cancelNext = false;
      controller.call((api) => api.setDraft(''));
      expect(controller.call((api) => api.getValue())).toBeNull();
      expect(controller.call((api) => api.isInvalid())).toBe(false);

      controller.call((api) => api.setValue(45));
      expect(controller.call((api) => api.getValue())).toBe(45);

      controller.call((api) => api.reset());
      expect(controller.call((api) => api.getValue())).toBe(30);
      expect(numberInputPrimitive.definitionName).toBe('number-input');
    } finally {
      cancelView.dispose();
    }

    let controlledValue: number | null = 10;
    const controlledView = mountKit((ctx) =>
      renderNumberInput(ctx, {
        id: 'ni-ctrl',
        value: controlledValue,
        min: 0,
        max: 50,
        step: 5,
        onValueChange: (next) => {
          controlledValue = next;
        },
      }),
    );
    try {
      controlledView.click('ni-ctrl-increment');
      expect(controlledValue).toBe(15);
      controlledView.rerender();
      const spin = findNodeById(controlledView.root(), 'ni-ctrl-spinbutton');
      expect(spin !== null ? attrOfNode(spin, 'aria-valuenow') : null).toBe('15');
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene in NUMBER_INPUT_CATALOGUE_ENTRY cleanly with zero duplicate IDs', () => {
    expect(NUMBER_INPUT_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(NUMBER_INPUT_CATALOGUE_ENTRY.summary).toBe(
      'Edit a numeric value with units, bounds, and optional increment controls.',
    );
    for (const scene of NUMBER_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      if (scene.id === 'number-input-bounded') {
        expect(
          isNodeDisabled(findNodeById(view.root(), 'sink-number-min-bound-decrement') as never),
        ).toBe(true);
        expect(
          isNodeDisabled(findNodeById(view.root(), 'sink-number-max-bound-increment') as never),
        ).toBe(true);
      }
      view.dispose();
    }
  });
});
