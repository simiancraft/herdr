/**
 * Headless `keyboard-hint` primitive and GPUI adapter renderer.
 *
 * Passive keycap group and optional action caption displaying single keys,
 * long key names, and modifier chords with zero interactive button hover or
 * press affordance. Preserves legible values when the owning command is disabled.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';

interface KeyboardHintKeycapProps extends BaseSlotProps {
  readonly id: string;
  readonly keyLabel: string;
}

interface KeyboardHintJoinerProps extends BaseSlotProps {
  readonly id: string;
}

interface KeyboardHintOptions extends PrimitiveBaseOptions {
  readonly keys: readonly string[];
  readonly action?: string | undefined;
  readonly joiner?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}

interface KeyboardHintPartState {
  readonly disabled: boolean;
  readonly keyCount: number;
  readonly hasAction: boolean;
}

interface KeyboardHintStoreState extends KeyboardHintPartState {
  readonly keys: readonly string[];
  readonly action: string;
  readonly joiner: string;
  readonly ariaLabel: string;
}

interface KeyboardHintRenderOptions extends Omit<KeyboardHintOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: KeyboardHintPrimitiveInstance | undefined;
}

export const keyboardHintPrimitive = definePrimitive({
  name: 'keyboard-hint',
  options: {
    keys: 'list',
    action: 'string',
    joiner: 'string',
    disabled: 'boolean',
    ariaLabel: 'string',
  },
  state: (options: KeyboardHintOptions): KeyboardHintStoreState => buildKeyboardHintState(options),
  sync: (options: KeyboardHintOptions): Partial<KeyboardHintStoreState> =>
    buildKeyboardHintState(options),
  api: (context) => ({
    getKeys: (): readonly string[] => context.store.get().keys,
    getAction: (): string => context.store.get().action,
    isDisabled: (): boolean => context.store.get().disabled,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, KeyboardHintPartState>({
      state: projectKeyboardHintPartState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-key-count': String(s.keyCount),
      }),
    }),
    keys: slot<BaseSlotProps, KeyboardHintPartState>({
      role: 'presentation',
      present: (s) => s.keyCount > 0,
      state: projectKeyboardHintPartState,
    }),
    keycap: slot<KeyboardHintKeycapProps, KeyboardHintPartState>({
      props: { id: 'string', keyLabel: 'string' },
      state: projectKeyboardHintPartState,
      attrs: (s, { props }) => ({
        'data-key': props.keyLabel,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    joiner: slot<KeyboardHintJoinerProps, KeyboardHintPartState>({
      role: 'presentation',
      props: { id: 'string' },
      present: (s) => s.joiner.length > 0,
      state: projectKeyboardHintPartState,
    }),
    action: slot<BaseSlotProps, KeyboardHintPartState>({
      present: (s) => s.hasAction,
      state: projectKeyboardHintPartState,
    }),
  }),
});

type KeyboardHintPrimitiveInstance = ReturnType<typeof keyboardHintPrimitive.create>;

/** Renders a `keyboard-hint` component into a GPUI `NativeElement` using the active skin. */
export function renderKeyboardHint(
  context: KitRenderContext | undefined,
  options: KeyboardHintRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, tooltip, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(keyboardHintPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const shared = { instance, context, density };

  const keyNodes: Array<NativeElement | null> = [];
  for (let i = 0; i < s.keys.length; i += 1) {
    const keyLabel = s.keys[i];
    if (keyLabel === undefined) continue;
    if (i > 0 && s.joiner.length > 0) {
      keyNodes.push(
        renderPart({
          ...shared,
          part: instance.part('joiner', { id: `join-${i}` }),
          children: [s.joiner],
        }),
      );
    }
    keyNodes.push(
      renderPart({
        ...shared,
        part: instance.part('keycap', { id: `k-${i}`, keyLabel }),
        container: 'row',
        children: [keyLabel],
      }),
    );
  }

  const keysEl = renderPart({
    ...shared,
    part: instance.part('keys'),
    container: 'row',
    children: keyNodes,
  });

  const actionEl = renderPart({
    ...shared,
    part: instance.part('action'),
    children: s.action.length > 0 ? [s.action] : [],
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip,
    children: [keysEl, actionEl],
  });

  return rootEl ?? div().id(options.id);
}

function buildKeyboardHintState(options: KeyboardHintOptions): KeyboardHintStoreState {
  const keys = options.keys.map((k) => k.trim()).filter((k) => k.length > 0);
  const action = options.action !== undefined ? options.action.trim() : '';
  const joiner = options.joiner ?? '';
  const chord = keys.join(' + ');
  const fallbackLabel =
    action.length > 0 && chord.length > 0 ? `${action} (${chord})` : chord || action;

  return {
    keys,
    action,
    joiner,
    disabled: options.disabled === true,
    keyCount: keys.length,
    hasAction: action.length > 0,
    ariaLabel: options.ariaLabel ?? fallbackLabel,
  };
}

function projectKeyboardHintPartState(s: KeyboardHintStoreState): KeyboardHintPartState {
  return {
    disabled: s.disabled,
    keyCount: s.keyCount,
    hasAction: s.hasAction,
  };
}
