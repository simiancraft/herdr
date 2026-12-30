import { describe, expect, test } from 'bun:test';
import {
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../../src/lib/simian-herdr-ui/define-primitive.ts';
import {
  auditRoleAttributes,
  findUnmetSlotNeeds,
  isUnneeded,
} from '../../../src/lib/simian-herdr-ui/roles.ts';
import {
  type ChangeDetails,
  createChange,
  createController,
} from '../../../src/lib/simian-herdr-ui/store.ts';

interface CounterOptions extends PrimitiveBaseOptions {
  readonly value?: number | undefined;
  readonly defaultValue?: number | undefined;
  readonly onValueChange?:
    | ((value: number, details: ChangeDetails<'press' | 'imperative'>) => void)
    | undefined;
  readonly controller?:
    | ReturnType<typeof createController<{ increment: () => boolean }>>
    | undefined;
}

const counterPrimitive = definePrimitive({
  name: 'counter',
  options: {
    value: 'number',
    defaultValue: 'number',
    onValueChange: 'callback',
    controller: 'value',
  },
  state: (opts: CounterOptions) => ({
    value: opts.value ?? opts.defaultValue ?? 0,
  }),
  sync: (opts: CounterOptions) => (opts.value !== undefined ? { value: opts.value } : {}),
  api: (ctx) => {
    const change = createChange(ctx);
    return {
      increment: () =>
        change('value', change.latest('value') + 1, {
          reason: 'press',
          source: 'pointer',
        }),
    };
  },
  slots: (slot) => ({
    root: slot({
      role: 'button',
      focus: 'tab-stop',
      press: ({ api }) => {
        api.increment();
      },
      state: (s) => ({ count: s.value }),
      attrs: (s) => ({ 'data-count': String(s.value) }),
    }),
  }),
  agent: {
    actions: ['increment'],
  },
});

/**
 * Compile-time negative type assertions verifying that invalid `definePrimitive`
 * slot definitions fail `tsc`. Never invoked at runtime beyond verifying the
 * function compiles cleanly with `@ts-expect-error` directives in place.
 */
function verifyCompileTimeSlotConstraints(): void {
  if (Date.now() < 0) {
    definePrimitive({
      name: 'bad-missing-focus',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Focusable role "button" without `focus` must fail to compile.
        root: slot({
          role: 'button',
          press: () => {},
        }),
      }),
    });

    definePrimitive({
      name: 'bad-missing-press',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Pressable role "button" without `press` must fail to compile.
        root: slot({
          role: 'button',
          focus: 'tab-stop',
        }),
      }),
    });

    definePrimitive({
      name: 'bad-keyed-role-without-keys',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Keyed role "tablist" without `keys` must fail to compile.
        list: slot({
          role: 'tablist',
        }),
      }),
    });

    definePrimitive({
      name: 'bad-keys-without-handler-on-keyed-role',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Declaring `keys` on a keyed role without `on.keyDown` must fail to compile.
        list: slot({
          role: 'tablist',
          keys: ['ArrowRight', 'ArrowLeft'],
        }),
      }),
    });

    definePrimitive({
      name: 'bad-keys-without-handler-on-unroled-slot',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Declaring `keys` on any slot without `on.keyDown` must fail to compile.
        root: slot({
          keys: ['Escape'],
        }),
      }),
    });

    definePrimitive({
      name: 'bad-switch-without-aria-checked',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error Role "switch" requires `attrs` returning `aria-checked`.
        root: slot({
          role: 'switch',
          focus: 'tab-stop',
          press: () => {},
          attrs: () => ({}),
        }),
      }),
    });

    definePrimitive({
      name: 'bad-disallowed-aria-on-button',
      state: () => ({}),
      api: () => ({}),
      slots: (slot) => ({
        // @ts-expect-error `aria-checked` is not allowed on role "button".
        root: slot({
          role: 'button',
          focus: 'tab-stop',
          press: () => {},
          attrs: () => ({ 'aria-checked': 'true' }),
        }),
      }),
    });
  }
}

describe('definePrimitive & kernel store/roles', () => {
  test('enforces compile-time negative constraints via typechecked helper', () => {
    expect(typeof verifyCompileTimeSlotConstraints).toBe('function');
  });

  test('manages uncontrolled state, cancelable change callbacks, and imperative controllers', () => {
    const controller = createController<{ increment: () => boolean }>();
    const observed: Array<{ val: number; reason: string }> = [];
    let shouldCancel = false;

    const inst = counterPrimitive({
      id: 'ctr-1',
      defaultValue: 2,
      controller,
      onValueChange: (val, details) => {
        observed.push({ val, reason: details.reason });
        if (shouldCancel) details.cancel();
      },
    });

    expect(inst.name).toBe('counter');
    expect(inst.id).toBe('ctr-1');
    expect(inst.getState().value).toBe(2);

    const rootPart = inst.part('root');
    expect(rootPart.dataSlot).toBe('counter');
    expect(rootPart.state.count).toBe(2);
    expect(rootPart.attrs['data-count']).toBe('2');

    rootPart.press({ source: 'pointer' });
    expect(inst.getState().value).toBe(3);
    expect(observed).toEqual([{ val: 3, reason: 'press' }]);

    shouldCancel = true;
    expect(controller.call((api) => api.increment())).toBe(false);
    expect(inst.getState().value).toBe(3);

    inst.destroy();
    expect(controller.current()).toBeNull();
  });

  test('supports controlled mode via setOptions and rejects mixed controlled/uncontrolled usage', () => {
    const proposals: number[] = [];
    const inst = counterPrimitive({
      id: 'ctr-ctrl',
      value: 10,
      onValueChange: (next) => proposals.push(next),
    });

    inst.part('root').press({ source: 'keyboard' });
    expect(proposals).toEqual([11]);
    expect(inst.getState().value).toBe(10);

    inst.setOptions({ id: 'ctr-ctrl', value: 11 });
    expect(inst.getState().value).toBe(11);

    expect(() =>
      counterPrimitive({
        id: 'ctr-mixed',
        value: 1,
        defaultValue: 0,
      }),
    ).toThrow(/cannot specify both controlled/);

    expect(() => {
      inst.setOptions({ id: 'ctr-ctrl' });
    }).toThrow(/switched between controlled and uncontrolled/);
  });

  test('validates runtime role needs, ARIA audits, and agent action surfaces', () => {
    expect(findUnmetSlotNeeds('button', {})).toEqual(['focus', 'press']);
    expect(findUnmetSlotNeeds('tablist', { keys: ['ArrowRight'] })).toEqual(['keyDown']);
    expect(
      findUnmetSlotNeeds('tablist', {
        keys: { none: 'Managed by parent input' },
      }),
    ).toEqual([]);
    expect(isUnneeded({ none: 'reason' })).toBe(true);
    expect(isUnneeded('tab-stop')).toBe(false);

    expect(auditRoleAttributes('switch', {})).toEqual({
      notAllowed: [],
      missing: ['aria-checked'],
    });
    expect(
      auditRoleAttributes('presentation', {
        'aria-label': 'bad',
        'aria-checked': 'true',
      }),
    ).toEqual({
      notAllowed: ['aria-label', 'aria-checked'],
      missing: [],
    });
  });
});
