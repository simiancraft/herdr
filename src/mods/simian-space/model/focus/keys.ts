/**
 * Pure keyboard intent mapping and ordered Escape ladder for Simian Space.
 * All key-name spellings and host key-binding definitions live here so `main.ts`
 * holds zero key-name literals and only performs resolved effects.
 *
 * Uses `ReadonlyMap` (never `Record<string, ...>` indexed by a variable key).
 * Imports ONLY from `model/` (zero `io/` or `ui/` imports).
 */

import type { NavState } from '../nav/state.ts';
import { resolveEscape } from '../nav/state.ts';
import type { TopTab } from '../types.ts';
import type { FocusAction, FocusTarget } from './types.ts';

export const FOCUS_KEY_CONTEXT = 'SimianSpace';
export const ACTION_FOCUS_NEXT = 'simian-space:focus-next';
export const ACTION_FOCUS_PREV = 'simian-space:focus-prev';
export const ESCAPE_KEY = 'escape';
export const ACTION_ESCAPE = 'simian-space:escape';

interface ScopedKeyBinding {
  readonly keystroke: string;
  readonly action: string;
  readonly context: string;
}

export const SCOPED_KEY_BINDINGS: readonly ScopedKeyBinding[] = [
  { keystroke: 'tab', action: ACTION_FOCUS_NEXT, context: FOCUS_KEY_CONTEXT },
  { keystroke: 'shift-tab', action: ACTION_FOCUS_PREV, context: FOCUS_KEY_CONTEXT },
  { keystroke: ESCAPE_KEY, action: ACTION_ESCAPE, context: FOCUS_KEY_CONTEXT },
];

export type ActivationKeyToken = 'enter' | 'space';

export interface KeyIntentContext {
  readonly textFieldFocused: boolean;
  readonly canGoBack: boolean;
  readonly activeTab: TopTab;
  readonly modalOpen?: boolean;
  readonly heldActivationKeys?: ReadonlySet<ActivationKeyToken>;
}

export type KeyIntent =
  | { readonly kind: 'none' }
  | { readonly kind: 'consume' }
  | { readonly kind: 'escape-ladder' }
  | { readonly kind: 'back' }
  | {
      readonly kind: 'focus-action';
      readonly action: FocusAction;
      readonly activationKey?: ActivationKeyToken;
    }
  | { readonly kind: 'shortcut'; readonly target: FocusTarget };

type KeyTableEntry =
  | { readonly kind: 'escape' }
  | { readonly kind: 'back' }
  | { readonly kind: 'activate' }
  | { readonly kind: 'arrow'; readonly direction: 'up' | 'down' | 'left' | 'right' }
  | { readonly kind: 'home' }
  | { readonly kind: 'end' }
  | { readonly kind: 'page'; readonly direction: 'up' | 'down' }
  | { readonly kind: 'shortcut'; readonly target: FocusTarget };

/** Single authoritative table of every key-name spelling recognized by Simian Space. */
const KEY_INTENT_TABLE: ReadonlyMap<string, KeyTableEntry> = new Map<string, KeyTableEntry>([
  ['escape', { kind: 'escape' }],
  ['backspace', { kind: 'back' }],
  ['enter', { kind: 'activate' }],
  ['space', { kind: 'activate' }],
  [' ', { kind: 'activate' }],
  ['up', { kind: 'arrow', direction: 'up' }],
  ['arrowup', { kind: 'arrow', direction: 'up' }],
  ['down', { kind: 'arrow', direction: 'down' }],
  ['arrowdown', { kind: 'arrow', direction: 'down' }],
  ['left', { kind: 'arrow', direction: 'left' }],
  ['arrowleft', { kind: 'arrow', direction: 'left' }],
  ['right', { kind: 'arrow', direction: 'right' }],
  ['arrowright', { kind: 'arrow', direction: 'right' }],
  ['home', { kind: 'home' }],
  ['end', { kind: 'end' }],
  ['pageup', { kind: 'page', direction: 'up' }],
  ['pagedown', { kind: 'page', direction: 'down' }],
  ['1', { kind: 'shortcut', target: { kind: 'tab', tab: 'universe' } }],
  ['2', { kind: 'shortcut', target: { kind: 'tab', tab: 'factories' } }],
  ['3', { kind: 'shortcut', target: { kind: 'tab', tab: 'agents' } }],
  ['4', { kind: 'shortcut', target: { kind: 'tab', tab: 'events' } }],
  ['5', { kind: 'shortcut', target: { kind: 'tab', tab: 'debug' } }],
  ['6', { kind: 'shortcut', target: { kind: 'tab', tab: 'components' } }],
  ['m', { kind: 'shortcut', target: { kind: 'motion' } }],
  ['[', { kind: 'shortcut', target: { kind: 'peer-step', delta: -1 } }],
  [']', { kind: 'shortcut', target: { kind: 'peer-step', delta: 1 } }],
]);

/** Returns the canonical activation key token for `key`, or null for non-activation keys. */
export function activationKeyToken(key: string): ActivationKeyToken | null {
  const entry = KEY_INTENT_TABLE.get(key);
  if (entry === undefined || entry.kind !== 'activate') return null;
  return key === 'enter' ? 'enter' : 'space';
}

/** Maps a raw host key event + context into one closed `KeyIntent`. */
export function keyToIntent(key: string, isHeld: boolean, context: KeyIntentContext): KeyIntent {
  const entry = KEY_INTENT_TABLE.get(key);
  if (entry === undefined) return { kind: 'none' };

  if (context.textFieldFocused) {
    return entry.kind === 'escape' ? { kind: 'escape-ladder' } : { kind: 'none' };
  }

  if (context.modalOpen === true) {
    if (entry.kind === 'escape') return { kind: 'escape-ladder' };
    if (entry.kind === 'activate') {
      const token: ActivationKeyToken = key === 'enter' ? 'enter' : 'space';
      if (isHeld || context.heldActivationKeys?.has(token) === true) {
        return { kind: 'consume' };
      }
      return {
        kind: 'focus-action',
        action: { type: 'activate', isHeld: false },
        activationKey: token,
      };
    }
    return { kind: 'consume' };
  }

  switch (entry.kind) {
    case 'escape':
      return { kind: 'escape-ladder' };
    case 'back':
      return context.canGoBack ? { kind: 'back' } : { kind: 'none' };
    case 'activate': {
      const token: ActivationKeyToken = key === 'enter' ? 'enter' : 'space';
      if (isHeld || context.heldActivationKeys?.has(token) === true) {
        return { kind: 'consume' };
      }
      return {
        kind: 'focus-action',
        action: { type: 'activate', isHeld: false },
        activationKey: token,
      };
    }
    case 'arrow':
      return {
        kind: 'focus-action',
        action: { type: 'arrow', direction: entry.direction, defaultTab: context.activeTab },
      };
    case 'home':
      return {
        kind: 'focus-action',
        action: { type: 'home', defaultTab: context.activeTab },
      };
    case 'end':
      return {
        kind: 'focus-action',
        action: { type: 'end', defaultTab: context.activeTab },
      };
    case 'page':
      return {
        kind: 'focus-action',
        action: { type: 'page', direction: entry.direction, defaultTab: context.activeTab },
      };
    case 'shortcut':
      return { kind: 'shortcut', target: entry.target };
  }
}

interface EscapeLadderInput {
  readonly aboutOpen?: boolean;
  readonly textFieldFocused: boolean;
  readonly hasVisibleHint: boolean;
  readonly canCancelBoardConfig: boolean;
  readonly isOverlay: boolean;
  readonly nav: NavState;
}

type EscapeLadderStep =
  | { readonly kind: 'close-about' }
  | { readonly kind: 'blur-input' }
  | { readonly kind: 'dismiss-hint' }
  | { readonly kind: 'cancel-board-config' }
  | { readonly kind: 'nav-escape'; readonly nextState: NavState }
  | { readonly kind: 'close-overlay' }
  | { readonly kind: 'none' };

/**
 * Resolves Escape through the single ordered Simian Space ladder:
 * 1. Dismiss the About modal (never touches underlying selection, scroll, or camera)
 * 2. Blur a focused text input back to the view root
 * 3. Dismiss a visible keyboard focus hint
 * 4. Cancel board settings editing (when a prior config exists to restore)
 * 5. Navigation escape (replay / inspector / focused phase)
 * 6. Close temporary overlay (when mounted as an overlay)
 * 7. No-op
 */
export function resolveEscapeLadder(input: EscapeLadderInput): EscapeLadderStep {
  if (input.aboutOpen === true) {
    return { kind: 'close-about' };
  }
  if (input.textFieldFocused) {
    return { kind: 'blur-input' };
  }
  if (input.hasVisibleHint) {
    return { kind: 'dismiss-hint' };
  }
  if (input.canCancelBoardConfig) {
    return { kind: 'cancel-board-config' };
  }
  const { nextState, shouldCloseOverlay } = resolveEscape(input.nav);
  if (nextState !== input.nav) {
    return { kind: 'nav-escape', nextState };
  }
  if (shouldCloseOverlay && input.isOverlay) {
    return { kind: 'close-overlay' };
  }
  return { kind: 'none' };
}
