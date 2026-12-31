/**
 * Pure request, message, and preview-bold wording helpers for Simian Space.
 * Imports ONLY canonical types from `../types.ts` (zero `herdr` or `gpui-kit` dependencies).
 */

import type { BlockedKind, Body } from '../types.ts';

const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
const BOLD_OPEN_BEFORE = new Set(['(', '[', '{', '"', "'", '\u201C', '\u2018']);
const BOLD_CLOSE_AFTER = new Set(['.', ',', ';', ':', '!', '?', ')', ']', '-']);

/**
 * Removes paired `**bold**` markers at word boundaries for compact non-request previews only.
 * Strictly O(n) linear time and idempotent:
 * - Opener `**` must be at the start, after whitespace, or after one of `( [ { " ' “ ‘`,
 *   and followed by a letter or digit.
 * - Inner text may contain no `*`; its last character may not be whitespace, `/` or `\`.
 * - Closer `**` must be at the end, before whitespace, or before one of `. , ; : ! ? ) ] -`.
 * - Never strips backticks, headings, globs, quoted literals like `"**TODO**"`, or unpaired markers.
 */
export function cleanPreviewBold(text: string): string {
  if (text.length < 5) return text;
  const parts: string[] = [];
  let plainStart = 0;
  let i = 0;

  while (i < text.length - 1) {
    if (text[i] === '*' && text[i + 1] === '*') {
      if (text[i + 2] === '*') {
        while (i < text.length && text[i] === '*') {
          i += 1;
        }
        continue;
      }
      const beforeOpen = i > 0 ? text[i - 1] : undefined;
      if (isValidBoldOpenerPrecede(beforeOpen) && isLetterOrDigitAt(text, i + 2)) {
        const k = text.indexOf('*', i + 2);
        if (k === -1) break;
        if (text[k + 1] === '*' && text[k + 2] !== '*') {
          const lastInner = text[k - 1];
          const afterClose = text[k + 2];
          if (
            lastInner !== undefined &&
            !isWhitespaceChar(lastInner) &&
            lastInner !== '/' &&
            lastInner !== '\\' &&
            isValidBoldCloserFollow(afterClose)
          ) {
            if (i > plainStart) parts.push(text.slice(plainStart, i));
            parts.push(text.slice(i + 2, k));
            i = k + 2;
            plainStart = i;
            continue;
          }
          i = k;
          continue;
        }
        let runEnd = k;
        while (runEnd < text.length && text[runEnd] === '*') {
          runEnd += 1;
        }
        i = runEnd;
        continue;
      }
      i += 2;
      continue;
    }
    i += 1;
  }

  if (plainStart === 0) return text;
  if (plainStart < text.length) parts.push(text.slice(plainStart));
  return parts.join('');
}

/**
 * Unknown-as-value helper for nullable inspector messages: returns the trimmed
 * reported text verbatim (never cleaned) when non-empty, otherwise `fallback`.
 */
export function messageLine(message: string | null, fallback: string): string {
  if (message === null) return fallback;
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export const NO_MESSAGE_REPORTED = 'No message reported';
export const NO_TASK_REPORTED = 'No task reported';

/** True when a body is explicitly waiting on a person (shared by Agents row and planet card). */
export function isWaitingOnPerson(body: Pick<Body, 'status'>): boolean {
  return body.status === 'blocked';
}

/** Says what a waiting agent asks for when it reported no text. */
export function formatBlockedKindLabel(kind: BlockedKind): string {
  switch (kind) {
    case 'permission':
      return 'Asks for permission';
    case 'question':
      return 'Asks a question';
    case 'auth':
      return 'Asks for a sign-in';
  }
}

/**
 * Formats an agent's blocked request verbatim for every view (Needs you list,
 * body inspector, Events). Requests are what a person approves and are never cleaned.
 */
export function formatReportedRequest(
  request: string | null,
  fallback = NO_MESSAGE_REPORTED,
): { text: string; known: boolean } {
  if (request !== null) {
    const trimmed = request.trim();
    if (trimmed.length > 0) {
      return { text: trimmed, known: true };
    }
  }
  return { text: fallback, known: false };
}

function isWhitespaceChar(ch: string | undefined): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

function isLetterOrDigitAt(text: string, idx: number): boolean {
  const cp = text.codePointAt(idx);
  return cp !== undefined && LETTER_OR_DIGIT.test(String.fromCodePoint(cp));
}

function isValidBoldOpenerPrecede(ch: string | undefined): boolean {
  return ch === undefined || isWhitespaceChar(ch) || BOLD_OPEN_BEFORE.has(ch);
}

function isValidBoldCloserFollow(ch: string | undefined): boolean {
  return ch === undefined || isWhitespaceChar(ch) || BOLD_CLOSE_AFTER.has(ch);
}
