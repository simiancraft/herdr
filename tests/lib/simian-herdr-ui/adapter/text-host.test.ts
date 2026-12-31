import { describe, expect, test } from 'bun:test';
import {
  inputMock,
  makeFakeContext,
  makeFakeInputState,
  makeFakeTextareaState,
  mountKit,
  runInHostRender,
  setupKitTestEnv,
  textareaMock,
} from '../standin.ts';

await setupKitTestEnv();

const { createKitHost, formatPartAddress } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/host.ts'
);
const { createHostedSelectionSource, renderHostedInputEditor, renderHostedTextareaEditor } =
  await import('../../../../src/lib/simian-herdr-ui/adapter/text-host.ts');
const { createInputController, renderInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/input/input.ts'
);
const { renderAutocomplete } = await import(
  '../../../../src/lib/simian-herdr-ui/components/autocomplete/autocomplete.ts'
);
const { renderCombobox } = await import(
  '../../../../src/lib/simian-herdr-ui/components/combobox/combobox.ts'
);
const { COMBOBOX_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/combobox/scene.ts'
);
const { INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/input/scene.ts'
);
const { TEXTAREA_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/textarea/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { collectNodeText, findAllNodes, findNodeById, readLastCallArg } = await import(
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

  test('stand-in mirrors host render restrictions with exact error messages', () => {
    const inp = makeFakeInputState({ value: 'hello world' });
    const ta = makeFakeTextareaState({ value: 'line 1\nline 2', rows: 3 });

    runInHostRender(() => {
      expect(() => makeFakeInputState({ value: 'x' })).toThrow(
        'InputState.new(...) cannot run during render; create state in init() or in an event handler and keep it on the view',
      );
      expect(() => makeFakeTextareaState({ value: 'x' })).toThrow(
        'TextareaState.new(...) cannot run during render; create state in init() or in an event handler and keep it on the view',
      );
      expect(() => inp.set_selected_range({ start: 0, end: 2 })).toThrow(
        'set_selected_range cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() => inp.replace('z')).toThrow(
        'replace cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() => inp.replace_with_token({ id: 't', text: '@t' })).toThrow(
        'replace_with_token cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() =>
        inp.replace_range_with_token({ start: 0, end: 1 }, { id: 't', text: '@t' }),
      ).toThrow(
        'replace_range_with_token cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() => ta.set_selected_range({ start: 0, end: 2 })).toThrow(
        'set_selected_range cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() => ta.replace('z')).toThrow(
        'replace cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() => ta.replace_with_token({ id: 't', text: '@t' })).toThrow(
        'replace_with_token cannot run during render or layout; mutate state from an event handler or task',
      );
      expect(() =>
        ta.replace_range_with_token({ start: 0, end: 1 }, { id: 't', text: '@t' }),
      ).toThrow(
        'replace_range_with_token cannot run during render or layout; mutate state from an event handler or task',
      );

      // Host-allowed methods stay callable during render.
      expect(inp.value()).toBe('hello world');
      expect(inp.selected_range()).toEqual({ start: 11, end: 11 });
      inp.set_value('hello world');
      inp.set_masked(true);
      inp.set_loading(true);
      inp.set_step(2);
      inp.set_min(0);
      inp.set_max(10);
      ta.set_rows(4);
      ta.set_auto_grow(2, 6);
      ta.set_soft_wrap(false);
    });
  });

  test('supports pre-allocated InputState and lazy/pre-allocated TextareaState without mutating selection during render', () => {
    const tokens = resolveKitTokens();
    const host = createKitHost();
    const preInput = makeFakeInputState({ placeholder: 'Pre' });
    let inputVal = 'seed';
    const observedSelections: Array<readonly [number, number]> = [];

    const mountedPre = runInHostRender(() =>
      renderHostedInputEditor({
        id: 'pre-in',
        address: formatPartAddress('pre-in', 'input', ''),
        host,
        inputState: preInput as never,
        tokens,
        value: inputVal,
        masked: true,
        loading: true,
        selectionRange: [1, 3],
        selectionRequest: { id: 1, range: [1, 3] },
        onValueChange: (next) => {
          inputVal = next;
        },
        onSelectionChange: (range) => {
          observedSelections.push(range);
        },
      }),
    );
    expect(findAllNodes(mountedPre as never).some((n) => n.kind === 'Input')).toBe(true);
    expect(preInput.value()).toBe('seed');
    expect(preInput.isMasked()).toBe(true);
    expect(preInput.isLoading()).toBe(true);
    // Render never calls set_selected_range; the pending request waits for an event.
    expect(preInput.selected_range()).toEqual({ start: 0, end: 0 });

    const cx = makeFakeContext();
    preInput.emit('focus', {}, cx);
    expect(preInput.selected_range()).toEqual({ start: 1, end: 3 });
    expect(observedSelections[observedSelections.length - 1]).toEqual([1, 3]);

    // Once applied, user caret edits own selection and later renders or focus events never revert it.
    preInput.set_selected_range({ start: 2, end: 2 });
    preInput.replace('X');
    preInput.emit('change', {}, cx);
    expect(inputVal).toBe('seXed');
    expect(preInput.selected_range()).toEqual({ start: 3, end: 3 });
    expect(observedSelections[observedSelections.length - 1]).toEqual([3, 3]);

    runInHostRender(() =>
      renderHostedInputEditor({
        id: 'pre-in',
        address: formatPartAddress('pre-in', 'input', ''),
        host,
        inputState: preInput as never,
        tokens,
        value: inputVal,
        selectionRange: [1, 3],
        selectionRequest: { id: 1, range: [1, 3] },
        onValueChange: (next) => {
          inputVal = next;
        },
        onSelectionChange: (range) => {
          observedSelections.push(range);
        },
      }),
    );
    expect(preInput.selected_range()).toEqual({ start: 3, end: 3 });

    const taAddr = formatPartAddress('ta-live', 'textarea', '');
    let taVal = 'row 1';
    const taPass1 = runInHostRender(() =>
      renderHostedTextareaEditor({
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
      }),
    );

    (taPass1 as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
    const createdTa = host.getTextareaState(taAddr) as unknown as ReturnType<
      typeof makeFakeTextareaState
    >;
    expect(createdTa).toBeDefined();
    expect(createdTa.layoutConfig()).toEqual({ rows: 4, autoGrow: [2, 8], softWrap: true });

    const taPass2 = runInHostRender(() =>
      renderHostedTextareaEditor({
        id: 'ta-live-ed',
        address: taAddr,
        host,
        tokens,
        value: taVal,
        onValueChange: (next) => {
          taVal = next;
        },
      }),
    );
    expect(findAllNodes(taPass2 as never).some((n) => n.kind === 'Textarea')).toBe(true);

    createdTa.set_value('row 1\nrow 2');
    createdTa.emit('change', {}, cx);
    expect(taVal).toBe('row 1\nrow 2');

    host.dispose();
    expect(createdTa.isReleased()).toBe(true);
  });

  test('applies explicit kit selection requests (selectAll, autocomplete completion, combobox commit) once in events and never repeats them on render', () => {
    const ctrl = createInputController();
    const view = mountKit((ctx) =>
      renderInput(ctx, {
        id: 'own-in',
        defaultValue: 'Orbital relay',
        controller: ctrl,
      }),
    );
    const cx = makeFakeContext();
    try {
      const surface = findNodeById(view.root(), 'own-in-surface');
      expect(surface).not.toBeNull();
      (surface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();

      const nativeState = inputMock.created[inputMock.created.length - 1];
      expect(nativeState).toBeDefined();
      if (nativeState === undefined) return;

      // Move caret into the middle and type: native editor owns caret across rerenders.
      nativeState.set_selected_range({ start: 7, end: 7 });
      nativeState.replace('-2');
      nativeState.emit('change', {}, cx);
      view.rerender();
      expect(nativeState.value()).toBe('Orbital-2 relay');
      expect(nativeState.selected_range()).toEqual({ start: 9, end: 9 });
      expect(ctrl.current()?.getSelection()).toEqual([9, 9]);

      // Explicit kit request (selectAll in an event handler) applies once right away.
      ctrl.current()?.selectAll();
      expect(nativeState.selected_range()).toEqual({ start: 0, end: 15 });
      view.rerender();

      // User moves caret afterward; the next render does NOT repeat selectAll.
      nativeState.set_selected_range({ start: 4, end: 4 });
      view.rerender();
      expect(nativeState.selected_range()).toEqual({ start: 4, end: 4 });
    } finally {
      view.dispose();
    }

    // Autocomplete suggestion completion applies caret once in the click event and survives render.
    const acView = mountKit((ctx) =>
      renderAutocomplete(ctx, {
        id: 'own-ac',
        defaultValue: 'orb',
        suggestions: [{ id: 's1', value: 'orbital-relay', label: 'Orbital relay' }],
      }),
    );
    try {
      const acSurface = findNodeById(acView.root(), 'own-ac-hosted-editor');
      (acSurface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      acView.rerender();
      const acState = inputMock.created[inputMock.created.length - 1];
      expect(acState).toBeDefined();
      if (acState === undefined) return;
      acState.set_selected_range({ start: 1, end: 1 });
      acState.replace('r');
      acState.emit('change', {}, cx);
      acView.rerender();

      acState.set_value('orb');
      acState.emit('change', {}, cx);
      acView.rerender();
      const sug = findNodeById(acView.root(), 'own-ac-suggestion-s1');
      expect(sug).not.toBeNull();
      if (sug !== null) acView.click(sug);
      expect(acState.value()).toBe('orbital-relay');
      expect(acState.selected_range()).toEqual({ start: 13, end: 13 });
      acState.set_selected_range({ start: 3, end: 3 });
      acView.rerender();
      expect(acState.selected_range()).toEqual({ start: 3, end: 3 });
    } finally {
      acView.dispose();
    }

    // Combobox option commit resets query cleanly in the click event without breaking render.
    const cbView = mountKit((ctx) =>
      renderCombobox(ctx, {
        id: 'own-cb',
        defaultOpen: true,
        options: [
          { value: 'alpha', label: 'Alpha relay' },
          { value: 'beta', label: 'Beta relay' },
        ],
      }),
    );
    try {
      const cbSurface = findNodeById(cbView.root(), 'own-cb-input');
      (cbSurface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      cbView.rerender();
      const cbState = inputMock.created[inputMock.created.length - 1];
      expect(cbState).toBeDefined();
      if (cbState === undefined) return;
      cbState.set_value('alp');
      cbState.emit('change', {}, cx);
      cbView.rerender();
      const opt = findNodeById(cbView.root(), 'own-cb-option-alpha');
      expect(opt).not.toBeNull();
      if (opt !== null) cbView.click(opt);
      expect(cbState.value()).toBe('');
      expect(cbState.selected_range()).toEqual({ start: 0, end: 0 });
      cbView.rerender();
    } finally {
      cbView.dispose();
    }

    // Sanity check createHostedSelectionSource helper returns null when requestId is 0.
    const emptySource = createHostedSelectionSource(
      {
        subscribe: () => () => {},
        getState: () => ({ value: 'a', selectionStart: 1, selectionEnd: 1, selectionRequestId: 0 }),
      },
      (cur) => cur.value,
    );
    expect(emptySource.read()).toEqual({ value: 'a', request: null });
  });

  test('parent slot keyDown never steals printable keys or arrows once a native editor is mounted', () => {
    const view = mountKit((ctx) => renderInput(ctx, { id: 'nat-key', defaultValue: 'Orbital' }));
    const cx = makeFakeContext();
    try {
      const surface = findNodeById(view.root(), 'nat-key-surface');
      expect(surface).not.toBeNull();
      (surface as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();

      const editorNode = findNodeById(view.root(), 'nat-key-editor');
      expect(editorNode).not.toBeNull();
      let stopped = false;
      const keyCx = {
        ...cx,
        stop_propagation: () => {
          stopped = true;
        },
      };
      editorNode?.onKeyDown?.(
        {
          key: 'a',
          key_char: 'a',
          modifiers: { shift: false, control: false, alt: false, platform: false, function: false },
        },
        keyCx,
      );
      editorNode?.onKeyDown?.(
        {
          key: 'left',
          modifiers: { shift: false, control: false, alt: false, platform: false, function: false },
        },
        keyCx,
      );
      expect(stopped).toBe(false);
      const nativeState = inputMock.created[inputMock.created.length - 1];
      expect(nativeState?.value()).toBe('Orbital');
    } finally {
      view.dispose();
    }
  });

  test('clicking through Input fields keeps exactly one focus outline and clears showcase focused state', () => {
    const scene = INPUT_CATALOGUE_ENTRY.scenes[0];
    expect(scene).toBeDefined();
    if (scene === undefined) return;
    const view = mountKit((ctx) => {
      ctx.host?.beginTabOrderPass();
      return scene.render(ctx);
    });
    const cx = makeFakeContext();
    const listRings = () =>
      findAllNodes(view.root())
        .filter((n) => n.idName?.endsWith('-focus-ring') === true)
        .map((n) => n.idName);
    try {
      // Showcase example starts with its static focused outline.
      expect(listRings()).toEqual(['sink-input-caret-field-focus-ring']);

      // Click field 1 -> only field 1 outlined.
      const f1 = findNodeById(view.root(), 'sink-input-caret-surface');
      (f1 as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();
      expect(listRings()).toEqual(['sink-input-caret-field-focus-ring']);

      // Click field 2 -> field 1 loses its showcase outline; only field 2 outlined.
      const f2 = findNodeById(view.root(), 'sink-input-selection-surface');
      (f2 as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();
      expect(listRings()).toEqual(['sink-input-selection-field-focus-ring']);

      // Click field 3 -> field 2 loses its outline; only field 3 outlined.
      const f3 = findNodeById(view.root(), 'sink-input-placeholder-surface');
      (f3 as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();
      expect(listRings()).toEqual(['sink-input-placeholder-field-focus-ring']);
    } finally {
      view.dispose();
    }
  });

  test('multiline Textarea preview stacks newline-separated lines vertically under one another before click', () => {
    const scene = TEXTAREA_CATALOGUE_ENTRY.scenes[0];
    expect(scene).toBeDefined();
    if (scene === undefined) return;
    const view = mountKit((ctx) => scene.render(ctx));
    try {
      const preview = findNodeById(view.root(), 'sink-textarea-caret-hosted');
      expect(preview).not.toBeNull();
      expect(preview?.kind).toBe('v_flex');
      expect(preview?.childNodes.length).toBe(2);
      expect(collectNodeText(preview?.childNodes[0] as never)).toEqual(['First line of notes']);
      expect(
        findNodeById(preview?.childNodes[0] as never, 'sink-textarea-caret-hosted-caret'),
      ).not.toBeNull();
      expect(collectNodeText(preview?.childNodes[1] as never)).toEqual([
        'Second line ready for input',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('clicking Combobox query input preserves "rel" and open popup even when surface on_mouse_down_out fires first', () => {
    const scene = COMBOBOX_CATALOGUE_ENTRY.scenes[0];
    expect(scene).toBeDefined();
    if (scene === undefined) return;
    const view = mountKit((ctx) => {
      ctx.host?.beginTabOrderPass();
      return scene.render(ctx);
    });
    const cx = makeFakeContext();
    try {
      const surface = findNodeById(view.root(), 'sink-combobox-filtered-surface');
      const editor = findNodeById(view.root(), 'sink-combobox-filtered-input');
      expect(surface).not.toBeNull();
      expect(editor).not.toBeNull();
      const outHandler =
        surface !== null
          ? (readLastCallArg(surface, 'on_mouse_down_out') as
              | ((ev: unknown, cx: unknown) => void)
              | undefined)
          : undefined;
      expect(typeof outHandler).toBe('function');

      // Mirror real GPUI event order: surface on_mouse_down_out fires right before trigger on_mouse_down.
      outHandler?.({}, cx);
      (editor as unknown as MouseDownNode).mouseDown.get('left')?.({}, cx);
      view.rerender();

      const nativeState = inputMock.created[inputMock.created.length - 1];
      expect(nativeState).toBeDefined();
      expect(nativeState?.value()).toBe('rel');
      expect(findNodeById(view.root(), 'sink-combobox-filtered-surface')).not.toBeNull();

      // Typing "a" appends to "rel" -> "rela" instead of leaving "a".
      nativeState?.replace('a');
      nativeState?.emit('change', {}, cx);
      view.rerender();
      expect(nativeState?.value()).toBe('rela');
    } finally {
      view.dispose();
    }
  });
});
