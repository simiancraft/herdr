/**
 * Pure issue kind classifier for Simian Space (Architecture Rule 4).
 * Imports ONLY `./types.ts` (zero `herdr` or `gpui-kit` imports) so `bun test` can verify it.
 *
 * Priority: native issue type, then repository labels, then a recognized Conventional-style
 * title prefix. Any two sources (or any two labels) that disagree yield `unknown` with
 * `conflict: true`.
 */

import type { IssueKind, KindSource } from './types.ts';

type RecognizedKind = Exclude<IssueKind, 'unknown'>;

export interface KindInput {
  issueType?: string | null;
  labels?: readonly string[];
  title?: string | null;
}

export interface KindResult {
  kind: IssueKind;
  kindSource: KindSource;
  conflict: boolean;
}

const ISSUE_TYPE_ENTRIES: readonly (readonly [string, RecognizedKind])[] = [
  ['feature', 'feature'],
  ['enhancement', 'feature'],
  ['story', 'feature'],
  ['epic', 'feature'],
  ['bug', 'fix'],
  ['fix', 'fix'],
  ['defect', 'fix'],
  ['incident', 'fix'],
  ['regression', 'fix'],
  ['test', 'test'],
  ['tests', 'test'],
  ['testing', 'test'],
  ['qa', 'test'],
  ['refactor', 'refactor'],
  ['refactoring', 'refactor'],
  ['cleanup', 'refactor'],
  ['tech-debt', 'refactor'],
  ['tech debt', 'refactor'],
  ['docs', 'docs'],
  ['doc', 'docs'],
  ['documentation', 'docs'],
];

const ISSUE_TYPE_MAP: ReadonlyMap<string, RecognizedKind> = new Map(ISSUE_TYPE_ENTRIES);

const LABEL_TERM_MAP: ReadonlyMap<string, RecognizedKind> = new Map([
  ...ISSUE_TYPE_ENTRIES,
  ['feat', 'feature'],
  ['bugfix', 'fix'],
  ['hotfix', 'fix'],
]);

const TITLE_PREFIX_MAP: ReadonlyMap<string, RecognizedKind> = new Map([
  ['feat', 'feature'],
  ['feature', 'feature'],
  ['fix', 'fix'],
  ['bug', 'fix'],
  ['bugfix', 'fix'],
  ['hotfix', 'fix'],
  ['test', 'test'],
  ['tests', 'test'],
  ['refactor', 'refactor'],
  ['docs', 'docs'],
  ['doc', 'docs'],
]);

const LABEL_PREFIX_PATTERN = /^(?:type|kind|category|issue-type)\s*[:/]\s*(.+)$/i;
const TITLE_PREFIX_PATTERN = /^([a-z]+)(?:\([^)\r\n]+\))?!?:/i;

function normalizeToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function classifyIssueType(issueType: string | null | undefined): RecognizedKind | null {
  if (typeof issueType !== 'string') return null;
  const normalized = normalizeToken(issueType);
  if (normalized.length === 0) return null;
  return ISSUE_TYPE_MAP.get(normalized) ?? null;
}

function classifySingleLabel(rawLabel: string): RecognizedKind | null {
  const trimmed = rawLabel.trim();
  if (trimmed.length === 0) return null;
  const prefixed = LABEL_PREFIX_PATTERN.exec(trimmed);
  const candidate = prefixed?.[1] ?? trimmed;
  const normalized = normalizeToken(candidate);
  return LABEL_TERM_MAP.get(normalized) ?? null;
}

function classifyLabels(labels: readonly string[] | undefined): {
  kind: RecognizedKind | null;
  conflict: boolean;
} {
  if (!labels || labels.length === 0) {
    return { kind: null, conflict: false };
  }
  const found = new Set<RecognizedKind>();
  for (const label of labels) {
    const kind = classifySingleLabel(label);
    if (kind !== null) {
      found.add(kind);
    }
  }
  if (found.size === 0) {
    return { kind: null, conflict: false };
  }
  if (found.size > 1) {
    return { kind: null, conflict: true };
  }
  const [only] = found;
  return { kind: only ?? null, conflict: false };
}

function classifyTitle(title: string | null | undefined): RecognizedKind | null {
  if (typeof title !== 'string') return null;
  const trimmed = title.trimStart();
  if (trimmed.length === 0) return null;
  const match = TITLE_PREFIX_PATTERN.exec(trimmed);
  const prefix = match?.[1];
  if (!prefix) return null;
  return TITLE_PREFIX_MAP.get(prefix.toLowerCase()) ?? null;
}

export function classifyIssueKind(input: KindInput): KindResult {
  const labelOutcome = classifyLabels(input.labels);
  if (labelOutcome.conflict) {
    return { kind: 'unknown', kindSource: null, conflict: true };
  }

  const issueTypeKind = classifyIssueType(input.issueType);
  const labelKind = labelOutcome.kind;
  const titleKind = classifyTitle(input.title);

  const candidates: { kind: RecognizedKind; source: Exclude<KindSource, null> }[] = [];
  if (issueTypeKind !== null) {
    candidates.push({ kind: issueTypeKind, source: 'issue-type' });
  }
  if (labelKind !== null) {
    candidates.push({ kind: labelKind, source: 'label' });
  }
  if (titleKind !== null) {
    candidates.push({ kind: titleKind, source: 'title-prefix' });
  }

  const first = candidates[0];
  if (!first) {
    return { kind: 'unknown', kindSource: null, conflict: false };
  }

  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (candidate && candidate.kind !== first.kind) {
      return { kind: 'unknown', kindSource: null, conflict: true };
    }
  }

  return { kind: first.kind, kindSource: first.source, conflict: false };
}
