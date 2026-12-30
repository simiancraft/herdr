import { describe, expect, test } from 'bun:test';
import type { BlockedKind } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { requestKindBadge } = await importMod<{
  requestKindBadge: (t: Record<string, string>, kind: BlockedKind) => RecordedNode;
}>('marks/request-kind-badge.ts');

describe('marks/request-kind-badge', () => {
  test('renders every BlockedKind in uppercase with attention border and ink color', () => {
    const t = uiTokens();
    const cases: [BlockedKind, string][] = [
      ['permission', 'PERMISSION'],
      ['question', 'QUESTION'],
      ['auth', 'AUTH'],
    ];
    for (const [kind, label] of cases) {
      const node = requestKindBadge(t, kind);
      expect(collectText(node)).toEqual([label]);
      expect(lastCallArg(node, 'border_color')).toBe(t.blocked);
      expect(lastCallArg(node, 'text_color')).toBe(t.blocked);
      expect(lastCallArg(node, 'border')).toBe(1);
    }
  });
});
