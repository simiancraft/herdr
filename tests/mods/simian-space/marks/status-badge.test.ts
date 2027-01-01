import { describe, expect, test } from 'bun:test';
import type { AgentStatus } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  signsOf,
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
  test('pairs every AgentStatus with its icon, label, foreground color, and fill', () => {
    const t = uiTokens();
    const cases: [AgentStatus, string, string, string | undefined, string | undefined][] = [
      ['working', '[working] ', 'Working', t.working, t.workingFill],
      ['blocked', '[attention] ', 'Needs you', t.blocked, t.blockedFill],
      ['done', '[finished] ', 'Finished', t.done, t.doneFill],
      ['idle', '[idle] ', 'Idle', t.idle, t.cardBg],
      ['error', '[failed] ', 'Failed', t.error, t.errorFill],
      ['unknown', '', 'Unknown', t.textDim, t.cardBg],
    ];
    for (const [status, icon, label, color, fill] of cases) {
      const node = statusBadge(t, status);
      expect(signsOf(node)).toBe(`${icon}${label}`);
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
    expect(signsOf(live)).toBe('[working] Working');

    const wideLastKnown = statusBadge(t, 'working', { lastKnown: true });
    expect(collectText(wideLastKnown)).toEqual(['Working · Last known']);

    const compactLastKnown = statusBadge(t, 'working', { compact: true, lastKnown: true });
    expect(collectText(compactLastKnown)).toEqual(['Working', 'Last known']);
  });
});
