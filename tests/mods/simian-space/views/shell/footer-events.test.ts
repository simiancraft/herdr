import { describe, expect, test } from 'bun:test';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import type { SnapshotIndex } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { TimelineEvent } from '../../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin, type RecordedNode } from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens, textWidth } =
  await importMod<typeof import('../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );
const { footerEvents } = await importMod<
  typeof import('../../../../../src/mods/simian-space/views/shell/footer-events.ts')
>('views/shell/footer-events.ts');
const { renderBottomBar } = await importMod<{
  renderBottomBar: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/bottom-bar.ts');

const modePresentation = shellModePresentation('live');

function inputFor(titles: readonly string[], windowWidth: number, isReplaying = false) {
  const eventsDesc = titles.map(
    (title, i): TimelineEvent => ({
      id: `e${i}`,
      atMs: 1_760_000_000_000 - i,
      kind: 'completion',
      title,
      detail: null,
      bodyId: 'agent',
      cardNumber: null,
      systemId: null,
    }),
  );
  const eventById = new Map(eventsDesc.map((event) => [event.id, event]));
  // The foot bar reads no other part of the index.
  const bodyById = new Map([['agent', { status: 'done' }]]);
  const index = { eventsDesc, eventById, bodyById } as unknown as SnapshotIndex;
  return { index, replayEventId: isReplaying ? 'e0' : null, modePresentation, windowWidth };
}

function shown(titles: readonly string[], windowWidth: number, isReplaying = false) {
  const { events, nameMaxWidth } = footerEvents(inputFor(titles, windowWidth, isReplaying));
  return { names: events.map((event) => event.title), nameMaxWidth };
}

/** The width of a drawn row: its own, or its margins, its frame, and what stands in it. */
function drawnWidth(node: RecordedNode, inherited = 0): number {
  const last = (method: string): number | null => {
    const value = node.calls.filter((call) => call.method === method).at(-1)?.args[0];
    return typeof value === 'number' ? value : null;
  };
  const own = last('size') ?? last('w');
  if (own !== null) return own;
  const size = last('text_size') ?? inherited;
  const words = node.texts.reduce((sum, text) => sum + textWidth(text, size), 0);
  const inner = node.childNodes.map((child) => drawnWidth(child, size));
  const gaps = (last('gap') ?? 0) * Math.max(0, inner.length + node.texts.length - 1);
  const margins = 2 * (last('px') ?? 0) + (last('pl') ?? 0) + 2 * (last('border') ?? 0);
  return margins + words + gaps + inner.reduce((sum, width) => sum + width, 0);
}

describe('views/shell/footer-events', () => {
  test('a narrow foot bar shows the newest events whose whole names fit, oldest first', () => {
    const titles = ['layout', 'dock', 'prism', 'scout'];
    expect(shown(titles, 360).names).toEqual(['layout']);
    expect(shown(titles, 420).names).toEqual(['dock', 'layout']);
    expect(shown(titles, 1200).names).toEqual(['scout', 'prism', 'dock', 'layout']);
  });

  test('never more than six, and the newest always', () => {
    expect(shown('abcdefgh'.split(''), 2000).names).toEqual(['f', 'e', 'd', 'c', 'b', 'a']);
    expect(shown(['layout'], 100).names).toEqual(['layout']);
    expect(shown([], 360).names).toEqual([]);
  });

  test('a name too long for the room is cut to it, or leaves its sign alone', () => {
    const long = ['Procedural sprites approved'];
    const { nameMaxWidth } = shown(long, 360);
    expect(nameMaxWidth).toBeGreaterThanOrEqual(56);
    expect(nameMaxWidth).toBeLessThan(shown(long, 900).nameMaxWidth);
    expect(shown(long, 360, true).nameMaxWidth).toBe(0);
  });

  test('counts every control of the bar as wide as it is drawn', () => {
    const titles = ['layout', 'dock'];
    for (const isReplaying of [false, true]) {
      const bar = renderBottomBar({
        ...inputFor(titles, 2000, isReplaying),
        t: uiTokens(),
        tab: 'universe',
        reducedMotion: false,
        nowMs: 1_760_000_000_000,
        handlers: {},
      });
      const needed = drawnWidth(bar);
      expect(needed).toBeGreaterThan(300);
      expect(shown(titles, needed, isReplaying).names).toEqual(['dock', 'layout']);
      expect(shown(titles, needed - 1, isReplaying).names).toEqual(['layout']);
    }
  });
});
