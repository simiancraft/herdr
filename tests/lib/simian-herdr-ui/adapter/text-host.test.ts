import { describe, expect, test } from 'bun:test';
import {
  inputMock,
  makeFakeContext,
  makeFakeInputState,
  type makeFakeTextareaState,
  setupKitTestEnv,
  textareaMock,
} from '../standin.ts';

await setupKitTestEnv();

const { createKitHost, formatPartAddress } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/host.ts'
);
const { renderHostedInputEditor, renderHostedTextareaEditor } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/text-host.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { collectNodeText, findAllNodes, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

type MouseDownNode = {
  readonly mouseDown: Map<string, (ev: unknown, cx: unknown) => void>;
};

describe('adapter/text-host & KitHost retained text states', () => {
  test('never calls InputState.new or TextareaState.new during render, and displays placeholder, caret, selection, and masked text', () => {
    const tokens = resolveKitTokens();
    const host = createKitHost();
    const beforeInputs = inputMock.created.length;
    const beforeTextareas = textareaMock.created.length;

    const placeholderNode = renderHostedInputEditor({
      id: 'ed-ph',
      address: formatPartAddress('in-1', 'input', ''),
      host,
      tokens,
      value: '',
      placeholder: 'Type query...',
      focused: true,
      onValueChange: () => {},
    });
    expect(inputMock.created.length).toBe(beforeInputs);
    expect(collectNodeText(placeholderNode as never)).toEqual(['Type query...']);
    expect(findNodeById(placeholderNode as never, 'ed-ph-caret')).not.toBeNull();

    const selectionNode = renderHostedInputEditor({
      id: 'ed-sel',
      address: formatPartAddress('in-2', 'input', ''),
      host,
      tokens,
      value: 'hello world',
      selectionRange: [6, 11],
      onValueChange: () => {},
    });
    expect(inputMock.created.length).toBe(beforeInputs);
    const selChip = findNodeById(selectionNode as never, 'ed-sel-selection');
    expect(selChip).not.toBeNull();
    expect(selChip !== null ? collectNodeText(selChip) : []).toEqual(['world']);

    const maskedNode = renderHostedInputEditor({
      id: 'ed-mask',
      address: formatPartAddress('in-3', 'input', ''),
      host,
      tokens,
      value: 'secret',
      masked: true,
      onValueChange: () => {},
    });
    expect(collectNodeText(maskedNode as never)).toEqual(['••••••']);

    const textareaPreview = renderHostedTextareaEditor({
      id: 'ta-prev',
      address: formatPartAddress('ta-1', 'textarea', ''),
      host,
      tokens,
      value: 'Line one\nLine two',
      focused: true,
      onValueChange: () => {},
    });
    expect(textareaMock.created.length).toBe(beforeTextareas);
    expect(findNodeById(textareaPreview as never, 'ta-prev-caret')).not.toBeNull();
    host.dispose();
  });

  test('lazily allocates InputState on mouse_down, syncs changes/submit/focus/blur, guards readOnly, and releases on dispose()', () => {
    const tokens = resolveKitTokens();
    const host = createKitHost();
    const addr = formatPartAddress('in-live', 'input', '');
    let value = 'alpha';
    const submitted: boolean[] = [];
    const focusStates: boolean[] = [];

    const firstPass = renderHostedInputEditor({
      id: 'in-live-ed',
      address: addr,
      host,
      tokens,
      value,
      placeholder: 'Name',
      step: 5,
      min: 0,
      max: 100,
      onValueChange: (next) => {
        value = next;
      },
      onSubmit: ({ shift }) => {
        submitted.push(shift);
      },
      onFocusChange: (focused) => {
        focusStates.push(focused);
      },
    });
    expect(host.getInputState(addr)).toBeUndefined();

    const cx = makeFakeContext();
    (firstPass as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);

    const created = host.getInputState(addr) as unknown as ReturnType<typeof makeFakeInputState>;
    expect(created).toBeDefined();
    expect(created.value()).toBe('alpha');
    expect(created.focusCalls).toBe(1);
    expect(created.stepConfig()).toEqual({ step: 5, min: 0, max: 100 });

    const secondPass = renderHostedInputEditor({
      id: 'in-live-ed',
      address: addr,
      host,
      tokens,
      value,
      onValueChange: (next) => {
        value = next;
      },
      onSubmit: ({ shift }) => {
        submitted.push(shift);
      },
      onFocusChange: (focused) => {
        focusStates.push(focused);
      },
    });
    expect(findAllNodes(secondPass as never).some((n) => n.kind === 'Input')).toBe(true);

    created.set_value('bravo');
    created.emit('change', {}, cx);
    expect(value).toBe('bravo');

    created.emit('submit', { shift: true }, cx);
    expect(submitted).toEqual([true]);

    // Read-only guard restores committed value on attempted native edit.
    renderHostedInputEditor({
      id: 'in-live-ed',
      address: addr,
      host,
      tokens,
      value,
      readOnly: true,
      onValueChange: (next) => {
        value = next;
      },
      onFocusChange: (focused) => {
        focusStates.push(focused);
      },
    });
    created.set_value('mutated');
    created.emit('change', {}, cx);
    expect(value).toBe('bravo');
    expect(created.value()).toBe('bravo');

    created.emit('blur', {}, cx);
    expect(focusStates).toEqual([true, false]);

    host.dispose();
    expect(created.isReleased()).toBe(true);
  });

  test('supports pre-allocated InputState and lazy/pre-allocated TextareaState with rows, autoGrow, and softWrap', () => {
    const tokens = resolveKitTokens();
    const host = createKitHost();
    const preInput = makeFakeInputState({ placeholder: 'Pre' });
    let inputVal = 'seed';

    const mountedPre = renderHostedInputEditor({
      id: 'pre-in',
      address: formatPartAddress('pre-in', 'input', ''),
      host,
      inputState: preInput as never,
      tokens,
      value: inputVal,
      masked: true,
      loading: true,
      selectionRange: [1, 3],
      onValueChange: (next) => {
        inputVal = next;
      },
    });
    expect(findAllNodes(mountedPre as never).some((n) => n.kind === 'Input')).toBe(true);
    expect(preInput.value()).toBe('seed');
    expect(preInput.isMasked()).toBe(true);
    expect(preInput.isLoading()).toBe(true);
    expect(preInput.selected_range()).toEqual({ start: 1, end: 3 });

    const taAddr = formatPartAddress('ta-live', 'textarea', '');
    let taVal = 'row 1';
    const taPass1 = renderHostedTextareaEditor({
      id: 'ta-live-ed',
      address: taAddr,
      host,
      tokens,
      value: taVal,
      rows: 4,
      autoGrow: [2, 8],
      softWrap: true,
      onValueChange: (next) => {
        taVal = next;
      },
    });

    const cx = makeFakeContext();
    (taPass1 as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
    const createdTa = host.getTextareaState(taAddr) as unknown as ReturnType<
      typeof makeFakeTextareaState
    >;
    expect(createdTa).toBeDefined();
    expect(createdTa.layoutConfig()).toEqual({ rows: 4, autoGrow: [2, 8], softWrap: true });

    const taPass2 = renderHostedTextareaEditor({
      id: 'ta-live-ed',
      address: taAddr,
      host,
      tokens,
      value: taVal,
      onValueChange: (next) => {
        taVal = next;
      },
    });
    expect(findAllNodes(taPass2 as never).some((n) => n.kind === 'Textarea')).toBe(true);

    createdTa.set_value('row 1\nrow 2');
    createdTa.emit('change', {}, cx);
    expect(taVal).toBe('row 1\nrow 2');

    host.dispose();
    expect(createdTa.isReleased()).toBe(true);
  });
});
