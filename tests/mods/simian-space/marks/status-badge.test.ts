import { describe, expect, test } from 'bun:test';
import type { AgentStatus } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { statusBadge } = await importMod<{
  statusBadge: (
    t: Record<string, string>,
    status: AgentStatus,
    options?: { compact?: boolean; suffix?: string; tooltip?: string; lastKnown?: boolean },
  ) => RecordedNode;
}>('marks/status-badge.ts');

describe('marks/status-badge', () => {
  test('pairs every AgentStatus with its distinct glyph, label, foreground color, and fill', () => {
    const t = uiTokens();
    const cases: [AgentStatus, string, string, string | undefined, string | undefined][] = [
      ['working', '◈', 'Working', t.working, t.workingFill],
      ['blocked', '!', 'Needs you', t.blocked, t.blockedFill],
      ['done', '●', 'Finished', t.done, t.doneFill],
      ['idle', '○', 'Idle', t.idle, t.cardBg],
      ['error', '×', 'Error', t.error, t.errorFill],
      ['unknown', '?', 'Unknown', t.textDim, t.cardBg],
    ];
    for (const [status, glyph, label, color, fill] of cases) {
      const node = statusBadge(t, status);
      expect(collectText(node)).toEqual([glyph, label]);
      expect(lastCallArg(node, 'text_color')).toBe(color);
      expect(lastCallArg(node, 'border_color')).toBe(color);
      expect(lastCallArg(node, 'bg')).toBe(fill);
      expect(lastCallArg(node, 'px')).toBe(7);
      expect(node.tooltipText).toBeNull();
    }
  });

  test('applies compact padding, suffix text, and optional tooltip', () => {
    const t = uiTokens();
    const node = statusBadge(t, 'done', {
      compact: true,
      suffix: 'unseen',
      tooltip: 'Finished result not yet viewed',
    });
    expect(lastCallArg(node, 'px')).toBe(5);
    expect(node.tooltipText).toBe('Finished result not yet viewed');
    expect(collectText(node).join(' ')).toContain('Finished');
    expect(collectText(node).join(' ')).toContain('unseen');
  });

  test('renders inline Last known when wide and stacked secondary line when compact', () => {
    const t = uiTokens();
    const live = statusBadge(t, 'working', { lastKnown: false });
    expect(live.childNodes).toHaveLength(0);
    expect(collectText(live)).toEqual(['◈', 'Working']);

    const wideLastKnown = statusBadge(t, 'working', { lastKnown: true });
    expect(wideLastKnown.childNodes).toHaveLength(0);
    expect(collectText(wideLastKnown)).toEqual(['◈', 'Working · Last known']);

    const compactLastKnown = statusBadge(t, 'working', { compact: true, lastKnown: true });
    expect(compactLastKnown.childNodes).toHaveLength(1);
    expect(collectText(compactLastKnown)).toEqual(['◈', 'Working', 'Last known']);
  });
});
