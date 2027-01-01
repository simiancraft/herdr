/**
 * Pure timestamp-based typeahead prefix matcher (`createTypeahead`).
 *
 * Zero `setTimeout` or `setInterval` timers. Accepts explicit `nowMs` (defaulting
 * to `Date.now()`) so tests exercise multi-character prefix buffering and
 * repeated single-letter cycling deterministically.
 */

import type { KitKeyEvent } from '../define-primitive.ts';

export interface TypeaheadCandidate {
  readonly key: string;
  readonly text: string;
  readonly disabled?: boolean | undefined;
}

export interface TypeaheadOptions {
  readonly timeoutMs?: number | undefined;
}

export interface TypeaheadMatcher {
  readonly getBuffer: (nowMs?: number) => string;
  readonly reset: () => void;
  readonly matchKey: (
    char: string,
    candidates: readonly TypeaheadCandidate[],
    currentKey: string | null,
    nowMs?: number,
  ) => string | null;
  readonly matchFromEvent: (
    event: KitKeyEvent,
    candidates: readonly TypeaheadCandidate[],
    currentKey: string | null,
    nowMs?: number,
  ) => string | null;
}

/**
 * Extracts a single printable typeahead character from `event`, or `null` when
 * modifier keys or non-printable navigation keys are pressed (`Space` excluded
 * when `allowSpaceWhenEmpty` is `false` so `Space` still activates options).
 */
export function extractTypeaheadChar(event: KitKeyEvent, bufferActive: boolean): string | null {
  if (event.modifiers.control || event.modifiers.alt || event.modifiers.platform) {
    return null;
  }
  if (event.key === 'Space') {
    return bufferActive ? ' ' : null;
  }
  const ch = event.keyChar ?? (event.key.length === 1 ? event.key : '');
  if (ch.length === 1 && ch > ' ') {
    return ch;
  }
  return null;
}

/**
 * True for a key of typing, which an open list or menu keeps even when nothing matches it.
 * Space is none: it presses.
 */
export function isTypingKey(event: KitKeyEvent): boolean {
  return event.key === 'Backspace' || extractTypeaheadChar(event, false) !== null;
}

/**
 * Creates a stateful timestamp-windowed typeahead matcher.
 */
export function createTypeahead(options?: TypeaheadOptions): TypeaheadMatcher {
  const timeoutMs =
    options?.timeoutMs !== undefined && options.timeoutMs > 0 ? options.timeoutMs : 500;
  let buffer = '';
  let lastAtMs = -Infinity;

  const activeBuffer = (nowMs: number): string => {
    if (nowMs - lastAtMs > timeoutMs) {
      buffer = '';
    }
    return buffer;
  };

  const matchKey = (
    rawChar: string,
    candidates: readonly TypeaheadCandidate[],
    currentKey: string | null,
    nowMs: number = Date.now(),
  ): string | null => {
    const ch = rawChar.toLowerCase();
    if (ch.length === 0) return null;
    const prev = activeBuffer(nowMs);
    const nextBuf = `${prev}${ch}`;
    buffer = nextBuf;
    lastAtMs = nowMs;

    const enabled = candidates.filter((c) => c.disabled !== true && c.text.trim().length > 0);
    if (enabled.length === 0) return null;

    const curIdx = currentKey !== null ? enabled.findIndex((c) => c.key === currentKey) : -1;
    const isRepeatedSingleChar =
      nextBuf.length > 1 && [...nextBuf].every((letter) => letter === ch);

    const query = isRepeatedSingleChar ? ch : nextBuf;
    const startOffset =
      isRepeatedSingleChar || prev.length === 0 ? curIdx + 1 : Math.max(0, curIdx);

    for (let step = 0; step < enabled.length; step += 1) {
      const candidate = enabled[(startOffset + step) % enabled.length];
      if (candidate?.text.trim().toLowerCase().startsWith(query)) {
        return candidate.key;
      }
    }
    return null;
  };

  return {
    getBuffer: (nowMs = Date.now()) => activeBuffer(nowMs),
    reset: () => {
      buffer = '';
      lastAtMs = -Infinity;
    },
    matchKey,
    matchFromEvent: (event, candidates, currentKey, nowMs = Date.now()) => {
      const ch = extractTypeaheadChar(event, activeBuffer(nowMs).length > 0);
      if (ch === null) return null;
      return matchKey(ch, candidates, currentKey, nowMs);
    },
  };
}
