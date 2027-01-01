import { expect, setSystemTime, test } from 'bun:test';
import type { KitRenderContext } from '../../../../src/lib/simian-herdr-ui/adapter/render-part.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { focusMock } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { releaseHeldKeyboardActivation } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/render-part.ts'
);
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { renderCommand } = await import(
  '../../../../src/lib/simian-herdr-ui/components/command/command.ts'
);
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { KIT_CATALOGUE } = await import('../../../../src/lib/simian-herdr-ui/catalogue.ts');
const { renderDateInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/date-input/date-input.ts'
);
const { renderTokenInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/token-input/token-input.ts'
);
const { renderToolbar } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toolbar/toolbar.ts'
);
const { renderSearch } = await import(
  '../../../../src/lib/simian-herdr-ui/components/search/search.ts'
);
const { findAllNodes, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

type View = ReturnType<typeof mountKit>;
type Handler = (event: unknown, cx: unknown) => void;

const PRESS = {
  button: 'left',
  click_count: 1,
  position: { x: 4, y: 4 },
  local_position: { x: 4, y: 4 },
  modifiers: {},
};

const KEY = { key: 'enter', keystroke: 'enter', modifiers: {} };

const clearButtonsOf = (view: View): string[] =>
  findAllNodes(view.root()).flatMap((node) =>
    node.idName !== null && /^clear(Button)?$/.test(getPartMeta(node)?.slot ?? '')
      ? [node.idName]
      : [],
  );

const nodeOf = (view: View, id: string) => findNodeById(view.root(), id) as RecordedNode | null;

function pressWithPointer(view: View, id: string): void {
  const node = nodeOf(view, id);
  const cx = makeFakeContext();
  node?.mouseDown.get('left')?.(PRESS, cx);
  (node?.onClick as Handler | null | undefined)?.(PRESS, cx);
}

function pressWithKey(view: View, id: string): void {
  view.focus(id);
  view.pressKey('Enter');
}

// Clearing takes the button away, and Herdr takes the keys from a part that is no longer drawn.
for (const [way, press] of [
  ['the pointer', pressWithPointer],
  ['Enter', pressWithKey],
] as const) {
  test(`a clear button that goes away with ${way} passes the keys to its field`, () => {
    const faults: string[] = [];
    const seen = new Set<string>();
    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const first = mountKit((ctx) => scene.render(ctx));
        const ids = clearButtonsOf(first);
        first.dispose();
        for (const id of ids) {
          const view = mountKit((ctx) => scene.render(ctx));
          press(view, id);
          const atOnce = view.host.focusedPartAddress();
          view.rerender();
          const address = view.host.focusedPartAddress();
          const isGone = nodeOf(view, id) === null;
          view.dispose();
          if (!isGone) continue;
          seen.add(entry.id);
          if (address === null || /:clear(Button)?$/.test(address) || address !== atOnce) {
            faults.push(`${entry.id}/${scene.id}: ${id} left the keys with ${address}`);
          }
        }
      }
    }
    expect(faults).toEqual([]);
    for (const id of ['autocomplete', 'combobox', 'command', 'date-input', 'input', 'search']) {
      expect([...seen]).toContain(id);
    }
  });
}

const renderOwnedTokens = (ctx: KitRenderContext) =>
  renderTokenInput(ctx, {
    id: 'owned',
    clearable: true,
    tokens: ['one'],
    onTokensChange: () => {},
  });
const renderOwnedDate = (ctx: KitRenderContext) =>
  renderDateInput(ctx, {
    id: 'owned',
    clearable: true,
    value: '2026-01-02',
    onValueChange: () => {},
  });

/** A search field whose text its owner keeps, as the filter of a list does. */
function mountOwned(text: string) {
  let value = text;
  const view = mountKit((ctx) =>
    renderSearch(ctx, { id: 'find', value, onValueChange: (next) => (value = next) }),
  );
  return { view, value: () => value, field: () => view.host.getInputState('find:input') };
}

test('the field has the keys within the press, also for the first time and a second time', () => {
  const owned = mountOwned('one');
  expect(owned.field()).toBeUndefined();
  for (const word of ['one', 'two']) {
    if (owned.field() !== undefined) {
      owned.field()?.set_value(word);
      (owned.field() as unknown as { emit: (event: string) => void }).emit('change');
      owned.view.rerender();
    }
    expect(owned.value()).toBe(word);
    pressWithPointer(owned.view, 'find-clear');
    expect(focusMock.activeHandle).toBe(owned.field() as unknown as object);
    owned.view.rerender();
    expect(owned.value()).toBe('');
    expect(owned.field()?.value()).toBe('');
    expect(nodeOf(owned.view, 'find-clear')).toBeNull();
    expect(owned.view.host.isTextFieldFocused()).toBe(true);
  }
  owned.view.dispose();
});

test('a press on the page right after it keeps the keys', () => {
  const owned = mountOwned('one');
  pressWithPointer(owned.view, 'find-clear');
  const terminal = {};
  focusMock.activeHandle = terminal;
  (owned.field() as unknown as { emit: (event: string) => void }).emit('blur');
  for (let drawing = 0; drawing < 3; drawing += 1) owned.view.rerender();
  expect(focusMock.activeHandle).toBe(terminal);
  expect(owned.view.host.focusedPartAddress()).toBeNull();
  owned.view.dispose();
});

test('a cleared date is typed anew from its year', () => {
  const entry = KIT_CATALOGUE.find((each) => each.id === 'date-input');
  const scene = entry?.scenes.find((each) => each.id === 'date-input-interactive');
  const view = mountKit((ctx) => scene?.render(ctx));
  view.focus('sink-date-live-segment-year');
  view.pressKey('ArrowRight');
  expect(view.host.focusedPartAddress()).toBe('sink-date-live:segment:month');
  pressWithPointer(view, 'sink-date-live-clear');
  view.rerender();
  expect(view.host.focusedPartAddress()).toBe('sink-date-live:segment:year');
  const tabStops = ['year', 'month', 'day'].filter((each) => {
    const node = nodeOf(view, `sink-date-live-segment-${each}`);
    return node !== null && getPartMeta(node)?.tabStop === true;
  });
  expect(tabStops).toEqual(['year']);
  view.dispose();
});

/** A button that goes away with its press; its release is heard by nobody, as in Herdr. */
test('a part that is back after its press hears the next Enter', () => {
  let isShown = true;
  let presses = 0;
  const view = mountKit((ctx) => {
    const row = div().child(renderButton(ctx, { id: 'stays', label: 'Stays' }));
    if (!isShown) return row;
    const onPress = () => {
      presses += 1;
      isShown = false;
    };
    return row.child(renderButton(ctx, { id: 'goes', label: 'Goes', onPress }));
  });
  const now = Date.now();
  try {
    for (const round of [1, 2, 3]) {
      setSystemTime(now + round * 5_000);
      isShown = true;
      view.rerender();
      view.host.focusBoundary('last', makeFakeContext() as never);
      expect(view.host.focusedPartAddress()).toBe('goes:root');
      nodeOf(view, 'goes')?.onKeyDown?.(KEY, makeFakeContext());
      view.rerender();
      expect(presses).toBe(round);
      expect(nodeOf(view, 'goes')).toBeNull();
    }
  } finally {
    setSystemTime();
    releaseHeldKeyboardActivation();
    view.dispose();
  }
});

test('a held Enter that clears a command field runs no command, and the next Enter does', () => {
  const ran: string[] = [];
  const view = mountKit((ctx) =>
    renderCommand(ctx, {
      id: 'run',
      items: [{ id: 'first', label: 'First' }],
      defaultValue: 'fir',
      onSelect: (id) => ran.push(id),
    }),
  );
  const submit = () => {
    const field = view.host.getInputState('run:input') as unknown as {
      emit: (event: string, detail?: object) => void;
    };
    field.emit('submit', { shift: false });
  };
  const now = Date.now();
  try {
    setSystemTime(now);
    nodeOf(view, 'run-clearButton')?.onKeyDown?.(KEY, makeFakeContext());
    view.rerender();
    for (let repeat = 0; repeat < 60; repeat += 1) {
      setSystemTime(now + 660 + repeat * 40);
      submit();
      nodeOf(view, 'run-input')?.onKeyDown?.(KEY, makeFakeContext());
    }
    expect(ran).toEqual([]);
    nodeOf(view, 'run-input')?.onKeyUp?.(KEY, makeFakeContext());
    submit();
    expect(ran).toEqual(['first']);
  } finally {
    setSystemTime();
    releaseHeldKeyboardActivation();
    view.dispose();
  }
});

test('a clock that was set back holds no key', () => {
  let presses = 0;
  const view = mountKit((ctx) =>
    div()
      .child(renderButton(ctx, { id: 'one', label: 'One' }))
      .child(renderButton(ctx, { id: 'two', label: 'Two', onPress: () => (presses += 1) })),
  );
  try {
    setSystemTime(Date.now() + 65_000);
    nodeOf(view, 'one')?.onKeyDown?.(KEY, makeFakeContext());
    setSystemTime();
    nodeOf(view, 'two')?.onKeyDown?.(KEY, makeFakeContext());
    expect(presses).toBe(1);
  } finally {
    setSystemTime();
    releaseHeldKeyboardActivation();
    view.dispose();
  }
});

test('a part that is back after its press hears the next Enter also when an arrow key reaches it', () => {
  let isShown = true;
  let presses = 0;
  const onPress = () => {
    presses += 1;
    isShown = false;
  };
  const view = mountKit((ctx) =>
    renderToolbar(ctx, {
      id: 'bar',
      ariaLabel: 'Bar',
      groups: [
        {
          id: 'group',
          items: [
            { id: 'stays', label: 'Stays' },
            ...(isShown ? [{ id: 'goes', label: 'Goes', onPress }] : []),
          ],
        },
      ],
    }),
  );
  const keyDown = (key: string) => {
    const address = view.host.focusedPartAddress();
    const node = findAllNodes(view.root()).find((each) => {
      const meta = getPartMeta(each);
      return meta !== undefined && `${meta.instanceId}:${meta.slot}:${meta.key}` === address;
    }) as RecordedNode | undefined;
    node?.onKeyDown?.({ key, keystroke: key, modifiers: {} }, makeFakeContext());
    view.rerender();
  };
  const now = Date.now();
  try {
    for (const round of [1, 2, 3]) {
      setSystemTime(now + round * 5_000);
      view.host.focusBoundary('first', makeFakeContext() as never);
      isShown = true;
      view.rerender();
      keyDown('ArrowRight');
      keyDown('enter');
      expect(presses).toBe(round);
    }
  } finally {
    setSystemTime();
    releaseHeldKeyboardActivation();
    view.dispose();
  }
});

test('a clear asks for the next drawing where the owner keeps the value', () => {
  for (const render of [renderOwnedTokens, renderOwnedDate]) {
    const view = mountKit(render);
    view.host.focusBoundary('first', makeFakeContext() as never);
    view.rerender();
    let asked = 0;
    const cx = { ...makeFakeContext(), notify: () => (asked += 1) };
    nodeOf(view, 'owned-clear')?.mouseDown.get('left')?.(PRESS, cx);
    (nodeOf(view, 'owned-clear')?.onClick as Handler | null | undefined)?.(PRESS, cx);
    expect(asked).toBeGreaterThan(0);
    view.dispose();
  }
});

test('the repeats of a held key stay in the field that got the keys', () => {
  const owned = mountOwned('one');
  for (const key of ['enter', 'space']) {
    owned.field()?.set_value('one');
    (owned.field() as unknown as { emit: (event: string) => void } | undefined)?.emit('change');
    owned.view.rerender();
    const event = { key, keystroke: key, modifiers: {} };
    let heardOutside = 1;
    const cx = { ...makeFakeContext(), stop_propagation: () => (heardOutside = 0) };
    nodeOf(owned.view, 'find-clear')?.onKeyDown?.(event, makeFakeContext());
    owned.view.rerender();
    nodeOf(owned.view, 'find-input')?.onKeyDown?.(event, cx);
    expect(heardOutside).toBe(0);
    nodeOf(owned.view, 'find-input')?.onKeyUp?.(event, makeFakeContext());
    heardOutside = 1;
    nodeOf(owned.view, 'find-input')?.onKeyDown?.(event, cx);
    expect(heardOutside).toBe(1);
  }
  owned.view.dispose();
});
