import { describe, expect, test } from 'bun:test';
import type { RecordedNode } from '../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { KIT_CATALOGUE, KIT_CATALOGUE_BY_ID } = await import(
  '../../../src/lib/simian-herdr-ui/catalogue.ts'
);
const { NEUTRAL_SKIN } = await import('../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { resolveKitTokens, simianSpaceTokens } = await import(
  '../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const { attrOfNode, findAllNodes, findDuplicateIds, findNodeById, pressOutside, readLastCallArg } =
  await import('../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('catalogue', () => {
  test('KIT_CATALOGUE contains unique entries and unique scene IDs', () => {
    expect(KIT_CATALOGUE.length).toBeGreaterThanOrEqual(3);
    expect(KIT_CATALOGUE_BY_ID.size).toBe(KIT_CATALOGUE.length);

    const seenSceneIds = new Set<string>();
    for (const entry of KIT_CATALOGUE) {
      expect(KIT_CATALOGUE_BY_ID.get(entry.id)).toBe(entry);
      expect(entry.parts.length).toBeGreaterThan(0);
      expect(entry.scenes.length).toBeGreaterThanOrEqual(entry.id === 'galactic-backdrop' ? 1 : 2);
      for (const scene of entry.scenes) {
        expect(seenSceneIds.has(scene.id)).toBe(false);
        seenSceneIds.add(scene.id);
      }
    }
  });

  test.each([
    ['neutral', NEUTRAL_SKIN, resolveKitTokens()],
    ['simian-space', SIMIAN_SPACE_SKIN, simianSpaceTokens()],
  ] as const)(
    'every scene of every entry draws something, with no element ID twice, in each density and without one (%s)',
    (_skinName, skin, tokens) => {
      const empty: string[] = [];
      const doubled: string[] = [];
      for (const entry of KIT_CATALOGUE) {
        for (const scene of entry.scenes) {
          for (const density of ['regular', 'compact', undefined] as const) {
            const view = mountKit((ctx) => scene.render(ctx), { skin, tokens, density });
            try {
              const root = view.root();
              const place = `${entry.id}/${scene.id} ${density ?? 'no density'}`;
              if (root.childNodes.length === 0) empty.push(place);
              const ids = findDuplicateIds(root);
              if (ids.length > 0) doubled.push(`${place}: ${ids.join(', ')}`);
            } finally {
              view.dispose();
            }
          }
        }
      }

      expect(empty).toEqual([]);
      expect(doubled).toEqual([]);
    },
    30_000,
  );

  test('every hosted text field across KIT_CATALOGUE survives focus, render, mid-text typing, render, and blur under strict host render checks', () => {
    const cx = makeFakeContext();
    const exercisedComponents = new Set<string>();
    let totalFieldsExercised = 0;

    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const view = mountKit((ctx) => {
          ctx.host?.beginTabOrderPass();
          return scene.render(ctx);
        });
        try {
          let moved = view.host.focusBoundary('first', cx as never);
          let guard = 0;
          const seenStates = new Set<object>();

          while (moved && guard < 120) {
            guard += 1;
            const addr = view.host.focusedPartAddress();
            const activeState =
              addr !== null
                ? ((view.host.getInputState(addr) ?? view.host.getTextareaState(addr)) as
                    | {
                        value: () => string;
                        selected_range: () => { start: number; end: number };
                        set_selected_range: (range: { start: number; end: number }) => void;
                        replace: (text: string) => void;
                        blur: () => void;
                        emit: (event: string, payload?: unknown, cx?: unknown) => void;
                      }
                    | undefined)
                : undefined;

            if (activeState !== undefined && !seenStates.has(activeState)) {
              seenStates.add(activeState);
              exercisedComponents.add(entry.id);
              totalFieldsExercised += 1;

              // 1. Render while focused (strict stand-in throws on any render-forbidden host call).
              view.rerender();

              // 2. Move caret to middle, type a character, and emit native change.
              const prevValue = activeState.value();
              const mid = Math.floor(prevValue.length / 2);
              activeState.set_selected_range({ start: mid, end: mid });
              activeState.replace('z');
              const valueAfterType = activeState.value();
              const caretAfterType = activeState.selected_range();
              activeState.emit('change', {}, cx);

              // 3. Render after typing; if the edit was accepted (not readOnly), caret stays intact.
              view.rerender();
              if (activeState.value() === valueAfterType) {
                expect(activeState.selected_range()).toEqual(caretAfterType);
              }

              // 4. Leave the field (blur) and render again.
              activeState.blur();
              activeState.emit('blur', {}, cx);
              view.rerender();
            }

            const step = view.host.moveFocus('next', cx as never);
            moved = step === 'moved';
          }
        } finally {
          view.dispose();
        }
      }
    }

    expect(totalFieldsExercised).toBeGreaterThanOrEqual(20);
    for (const required of [
      'input',
      'textarea',
      'search',
      'password-input',
      'combobox',
      'command',
      'autocomplete',
    ]) {
      expect(exercisedComponents.has(required)).toBe(true);
    }
  });

  test('every popup of every entry opens, closes on Escape and on a choice, and gives the focus back, again and again', () => {
    const faults: string[] = [];
    const opened = new Set<string>();

    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const view = mountKit((ctx) => scene.render(ctx));
        try {
          const triggers = findAllNodes(view.root())
            .filter((node) => attrOfNode(node, 'aria-haspopup') !== undefined)
            .map((node) => node.idName ?? '');
          for (const id of triggers) {
            const isOpen = () => {
              const trigger = findNodeById(view.root(), id);
              return trigger !== null && attrOfNode(trigger, 'aria-expanded') === 'true';
            };
            // The second time round, every part of the popup already has its focus handle.
            for (const way of ['Enter', 'ArrowDown', 'press', 'Enter', 'ArrowDown', 'press']) {
              for (const end of ['Enter', 'Escape']) {
                view.focus(id);
                if (isOpen()) view.pressKey('Escape');
                if (way === 'press') view.click(id);
                else view.pressKey(way);
                if (!isOpen()) continue;
                opened.add(entry.id);
                view.pressKey('ArrowDown');
                view.pressKey(end);
                // A choice may leave a popup open; the focus then stays where the choice was.
                if (isOpen() ? end === 'Escape' : view.focusedId() !== id) {
                  faults.push(`${id}: ${way}, ${end}, focus on ${view.focusedId()}`);
                }
              }
            }
          }
        } finally {
          view.dispose();
        }
      }
    }

    expect(faults).toEqual([]);
    expect([...opened].sort()).toEqual([
      'alert-dialog',
      'combobox',
      'date-picker',
      'dialog',
      'drawer',
      'hover-card',
      'menubar',
      'popover',
      'preferences',
      'select',
      'trigger-menu',
    ]);
  }, 30_000);

  test('a part that takes the keys when it is pressed keeps the press from the page around it', () => {
    const pressOf = (node: unknown) =>
      (node as RecordedNode).mouseDown.get('left') as
        | ((event: unknown, cx: unknown) => void)
        | undefined;
    const faults: string[] = [];
    const held = new Set<string>();
    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const ids = (root: ReturnType<ReturnType<typeof mountKit>['root']>) =>
          findAllNodes(root).flatMap((node) =>
            node.idName !== null && pressOf(node) !== undefined ? [node.idName] : [],
          );
        const first = mountKit((ctx) => scene.render(ctx));
        const pressed = ids(first.root());
        first.dispose();
        for (const id of pressed) {
          // Each on a host of its own: nothing has had the keys before.
          const view = mountKit((ctx) => scene.render(ctx));
          try {
            const node = findNodeById(view.root(), id);
            const before = view.host.focusedPartAddress();
            let isStopped = false;
            const at = { x: 12, y: 8 };
            if (node !== null)
              pressOf(node)?.(
                { button: 'left', click_count: 1, position: at, local_position: at, modifiers: {} },
                { ...makeFakeContext(), stop_propagation: () => (isStopped = true) },
              );
            const after = view.host.focusedPartAddress();
            if (after === before || after === null) continue;
            held.add(entry.id);
            if (!isStopped) faults.push(`${entry.id}/${scene.id}: ${id}`);
          } finally {
            view.dispose();
          }
        }
      }
    }
    expect(faults).toEqual([]);
    for (const id of ['moment-rows', 'range-strip', 'viewport']) expect([...held]).toContain(id);
  }, 30_000);

  test.each(['select', 'trigger-menu', 'menubar'])(
    'an open %s keeps typed keys from the page, also when nothing matches them',
    (id) => {
      const scene = KIT_CATALOGUE_BY_ID.get(id)?.scenes[0];
      if (scene === undefined) throw new Error(`No scene of ${id}`);
      const seen: string[] = [];
      const view = mountKit((ctx) =>
        div()
          .id('page')
          .on_key_down((event) => seen.push(event.key))
          .child(scene.render(ctx)),
      );
      try {
        const triggers = findAllNodes(view.root()).filter(
          (node) => attrOfNode(node, 'aria-haspopup') !== undefined,
        );
        const isExpanded = (node: (typeof triggers)[number]) =>
          attrOfNode(node, 'aria-expanded') === 'true';
        const trigger = (triggers.find(isExpanded) ?? triggers[0])?.idName;
        if (trigger === null || trigger === undefined) throw new Error(`No trigger of ${id}`);
        const isOpen = () => {
          const node = findNodeById(view.root(), trigger);
          return node !== null && isExpanded(node);
        };
        view.focus(trigger);
        if (isOpen()) view.pressKey('Escape');
        view.pressKey('2');
        expect(seen).toEqual(['2']);
        seen.length = 0;
        // After a press the trigger keeps the focus; after Enter an entry of the menu has it.
        for (const way of ['press', 'Enter']) {
          if (isOpen()) view.pressKey('Escape');
          if (way === 'press') view.click(trigger);
          else view.pressKey(way);
          expect(isOpen()).toBe(true);
          for (const key of ['2', 'm', 'q', 'Backspace']) view.pressKey(key);
          expect([way, isOpen(), seen]).toEqual([way, true, []]);
        }
      } finally {
        view.dispose();
      }
    },
  );

  test('a second press on the trigger of every popup closes it, and a press beside both closes it', () => {
    const faults: string[] = [];
    const entries = new Set<string>();

    for (const entry of KIT_CATALOGUE) {
      for (const scene of entry.scenes) {
        const view = mountKit((ctx) => scene.render(ctx));
        const expanded = (id: string): boolean => {
          const trigger = findNodeById(view.root(), id);
          return trigger !== null && attrOfNode(trigger, 'aria-expanded') === 'true';
        };
        const isPopupOpen = (id: string): boolean =>
          expanded(id) &&
          findAllNodes(view.root()).some((n) => readLastCallArg(n, 'on_mouse_down_out'));
        try {
          const triggers = findAllNodes(view.root()).filter(
            (node) => attrOfNode(node, 'aria-expanded') !== undefined && node.idName !== null,
          );
          for (const { idName } of triggers) {
            const id = idName ?? '';
            if (!isPopupOpen(id)) view.press(id);
            if (!isPopupOpen(id)) continue;
            entries.add(entry.id);

            // The list stays at its text field, and a hover card where the pointer is.
            const stays = id.endsWith('-editor') || entry.id === 'hover-card';
            view.press(id);
            if (expanded(id) !== stays) faults.push(`${id}: second press`);
            if (!expanded(id)) view.press(id);
            if (!expanded(id)) faults.push(`${id}: third press`);

            pressOutside(view.root(), makeFakeContext());
            view.rerender();
            if (expanded(id)) faults.push(`${id}: press beside it`);
          }
        } finally {
          view.dispose();
        }
      }
    }

    expect(faults).toEqual([]);
    expect([...entries].sort()).toEqual([
      'autocomplete',
      'combobox',
      'date-picker',
      'hover-card',
      'menubar',
      'navigation-menu',
      'popover',
      'preferences',
      'select',
      'trigger-menu',
    ]);
  }, 30_000);

  // Draws every entry again at each focus stop, about 1,500 drawings a skin: on a busy machine
  // both together can take longer than the 5 s Bun allows, so each skin has a test and its own limit.
  test.each([
    ['neutral', undefined],
    ['simian-space', SIMIAN_SPACE_SKIN],
  ] as const)(
    'after focus moves across any entry in KIT_CATALOGUE, exactly one part shows a focus outline (%s)',
    (skinName, skin) => {
      const cx = makeFakeContext();
      const multiViolations: string[] = [];
      const zeroOnTextFields: string[] = [];
      const textFieldEntryIds = new Set([
        'input',
        'textarea',
        'search',
        'password-input',
        'combobox',
        'command',
        'autocomplete',
      ]);
      for (const entry of KIT_CATALOGUE) {
        const view = mountKit(
          (ctx) => {
            ctx.host?.beginTabOrderPass();
            return div()
              .id(`entry-wrap-${entry.id}`)
              .children(entry.scenes.map((scene) => scene.render(ctx)));
          },
          skin !== undefined ? { skin } : undefined,
        );
        try {
          let moved = view.host.focusBoundary('first', cx as never);
          let steps = 0;
          while (moved && steps < 60) {
            steps += 1;
            const tree = view.rerender();
            const rings = findAllNodes(tree)
              .filter((n) => n.idName?.endsWith('-focus-ring') === true)
              .map((n) => n.idName as string);
            if (rings.length > 1) {
              multiViolations.push(
                `${skinName}/${entry.id}@${view.host.focusedPartAddress()}: [${rings.join(', ')}]`,
              );
              break;
            }
            if (rings.length === 0 && textFieldEntryIds.has(entry.id)) {
              const addr = view.host.focusedPartAddress();
              const isDisabledStop = addr?.includes('disabled') === true;
              if (!isDisabledStop) {
                zeroOnTextFields.push(`${skinName}/${entry.id}@${addr}`);
              }
            }
            moved = view.host.moveFocus('next', cx as never) === 'moved';
          }
        } finally {
          view.dispose();
        }
      }

      expect(multiViolations).toEqual([]);
      expect(zeroOnTextFields).toEqual([]);
    },
    30_000,
  );
});
