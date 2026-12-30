import { describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { card } = await importMod<{
  card: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/card.ts');

function makeZone(id: string, label: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(label);
  return node;
}

function makeButton(
  id: string,
  label: string,
  onClick: (cx: { stop_propagation: () => void }) => void,
  stopProp = true,
): RecordedNode {
  const node = createNode('div');
  (
    node as unknown as {
      id: (v: string) => {
        on_click: (fn: (_e: unknown, cx: { stop_propagation: () => void }) => void) => {
          child: (c: string) => unknown;
        };
      };
    }
  )
    .id(id)
    .on_click((_e, cx) => {
      if (stopProp) cx.stop_propagation();
      onClick(cx);
    })
    .child(label);
  return node;
}

function findPathById(root: RecordedNode, id: string): RecordedNode[] | null {
  if (root.idName === id) return [root];
  for (const child of root.childNodes) {
    const sub = findPathById(child, id);
    if (sub !== null) return [root, ...sub];
  }
  return null;
}

function dispatchClickBubble(
  root: RecordedNode,
  targetId: string,
  event: Record<string, unknown> = { click_count: 1 },
): { stopped: boolean } {
  const path = findPathById(root, targetId);
  if (path === null) {
    throw new Error(`Target id not found: ${targetId}`);
  }
  let stopped = false;
  const cx = {
    stop_propagation: () => {
      stopped = true;
    },
  };
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const node = path[i];
    if (node?.onClick) {
      node.onClick(event, cx);
      if (stopped) break;
    }
  }
  return { stopped };
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('card primitive', () => {
  test('resolves every surface background token', () => {
    const t = uiTokens();
    const cases: [string, string | undefined][] = [
      ['panel', t.panelBg],
      ['dense', t.panelDenseBg],
      ['card', t.cardBg],
      ['scrim', t.scrimCard],
      ['soft', t.scrimSoft],
    ];
    for (const [surface, expectedBg] of cases) {
      const node = card(t, { surface, contentZone: makeZone('c', surface) });
      expect(lastCallArg(node, 'bg')).toBe(expectedBg);
    }
  });

  test('resolves every tone border token', () => {
    const t = uiTokens();
    const cases: [string, string | undefined][] = [
      ['neutral', t.hairline],
      ['strong', t.borderStrong],
      ['muted', t.hairline],
      ['transparent', t.transparent],
      ['cyan', t.cyan],
      ['success', t.working],
      ['warning', t.blocked],
      ['danger', t.error],
      ['amber', t.decision],
      ['gold', t.familyHighlight],
      ['violet', t.discrepancy],
      ['slate', t.paused],
    ];
    for (const [tone, expectedBorder] of cases) {
      const node = card(t, { tone, contentZone: makeZone('c', tone) });
      expect(lastCallArg(node, 'border')).toBe(1);
      expect(lastCallArg(node, 'border_color')).toBe(expectedBorder);
    }
  });

  test('supports left accent bar mode instead of full border', () => {
    const t = uiTokens();
    const node = card(t, {
      surface: 'card',
      tone: 'warning',
      accentBar: true,
      contentZone: makeZone('c', 'Blocked item'),
    });
    expect(lastCallArg(node, 'border_l')).toBe(2);
    expect(hasCall(node, 'border')).toBe(false);
    expect(lastCallArg(node, 'border_color')).toBe(t.blocked);
  });

  test('resolves padding and gap scale tables', () => {
    const t = uiTokens();
    const padCases: [string, number][] = [
      ['xs', 6],
      ['sm', 8],
      ['compact', 10],
      ['inset', 11],
      ['md', 12],
    ];
    for (const [padding, expectedPx] of padCases) {
      const node = card(t, { padding, gap: 'xxs' });
      expect(lastCallArg(node, 'p')).toBe(expectedPx);
    }

    const gapCases: [string, number][] = [
      ['xxs', 2],
      ['tiny', 3],
      ['xs', 4],
      ['tight', 5],
      ['sm', 6],
      ['snug', 7],
      ['compact', 8],
      ['md', 10],
    ];
    for (const [gap, expectedPx] of gapCases) {
      const node = card(t, { padding: 'xs', gap });
      expect(lastCallArg(node, 'gap')).toBe(expectedPx);
    }
  });

  test('composes selected, tone, and keyboard focus axes independently', () => {
    const t = uiTokens();
    const selectedNeutral = card(t, {
      id: 'neutral-sel',
      selected: true,
      tone: 'neutral',
    });
    expect(lastCallArg(selectedNeutral, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedNeutral, 'border_color')).toBe(t.cyan);
    expect(findById(selectedNeutral, 'keyboard-focus-mark')).toBeNull();

    const selectedBlockedFocused = card(t, {
      id: 'blocked-sel-focused',
      selected: true,
      tone: 'warning',
      focused: true,
      tooltip: 'Needs attention',
      onClick: () => {},
    });
    expect(lastCallArg(selectedBlockedFocused, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedBlockedFocused, 'border_color')).toBe(t.blocked);
    expect(selectedBlockedFocused.tooltipText).toBe('Needs attention');
    expect(findById(selectedBlockedFocused, 'keyboard-focus-mark')).not.toBeNull();
    expect(hasCall(selectedBlockedFocused, 'aria_active_descendant')).toBe(true);
    expect(lastCallArg(selectedBlockedFocused, 'role')).toBe('button');
  });

  test('applies dimmed opacity while remaining clickable, and disabled suppresses interaction', () => {
    const t = uiTokens();
    let dimmedClicks = 0;
    const dimmedNode = card(t, {
      id: 'dimmed-card',
      dimmed: true,
      onClick: () => {
        dimmedClicks += 1;
      },
    });
    expect(lastCallArg(dimmedNode, 'opacity')).toBe(0.5);
    expect(hasCall(dimmedNode, 'cursor_pointer')).toBe(true);
    expect(dimmedNode.onClick).not.toBeNull();
    dispatchClickBubble(dimmedNode, 'dimmed-card');
    expect(dimmedClicks).toBe(1);

    let disabledClicks = 0;
    const disabledNode = card(t, {
      id: 'disabled-card',
      tone: 'warning',
      disabled: true,
      onClick: () => {
        disabledClicks += 1;
      },
    });
    expect(lastCallArg(disabledNode, 'disabled')).toBe(true);
    expect(lastCallArg(disabledNode, 'opacity')).toBe(0.45);
    expect(lastCallArg(disabledNode, 'border_color')).toBe(t.hairline);
    expect(hasCall(disabledNode, 'cursor_pointer')).toBe(false);
    expect(hasCall(disabledNode, 'hover')).toBe(false);
    expect(disabledNode.onClick).toBeNull();
    dispatchClickBubble(disabledNode, 'disabled-card');
    expect(disabledClicks).toBe(0);
  });

  test('arranges named header, content, footer, and action zones in order', () => {
    const t = uiTokens();
    const node = card(t, {
      id: 'zoned-card',
      headerZone: makeZone('h', 'Header'),
      actionZone: makeZone('a', 'Action'),
      contentZone: makeZone('b', 'Body'),
      footerZone: makeZone('f', 'Footer'),
    });
    expect(collectText(node)).toEqual(['Header', 'Action', 'Body', 'Footer']);

    const footerWithAction = card(t, {
      id: 'footer-action-card',
      contentZone: makeZone('b', 'Body'),
      footerZone: makeZone('f', 'Meta'),
      actionZone: makeZone('a', 'Open'),
    });
    expect(collectText(footerWithAction)).toEqual(['Body', 'Meta', 'Open']);
  });

  test('inner button consuming click never triggers card onClick', () => {
    const t = uiTokens();
    let cardClicks = 0;
    let lastClickCount = 0;
    let contentButtonClicks = 0;
    let actionButtonClicks = 0;

    const node = card(t, {
      id: 'outer-card',
      headerZone: makeZone('hdr', 'Title'),
      actionZone: makeButton(
        'card-action-btn',
        'Inspect',
        () => {
          actionButtonClicks += 1;
        },
        false,
      ),
      contentZone: makeButton(
        'inner-content-btn',
        'Inner action',
        () => {
          contentButtonClicks += 1;
        },
        true,
      ),
      onClick: (_cx: unknown, event: { click_count: number }) => {
        cardClicks += 1;
        lastClickCount = event.click_count;
      },
    });

    const contentResult = dispatchClickBubble(node, 'inner-content-btn');
    expect(contentResult.stopped).toBe(true);
    expect(contentButtonClicks).toBe(1);
    expect(cardClicks).toBe(0);

    const actionResult = dispatchClickBubble(node, 'card-action-btn');
    expect(actionResult.stopped).toBe(true);
    expect(actionButtonClicks).toBe(1);
    expect(cardClicks).toBe(0);

    const cardResult = dispatchClickBubble(node, 'outer-card', { click_count: 2 });
    expect(cardResult.stopped).toBe(true);
    expect(cardClicks).toBe(1);
    expect(lastClickCount).toBe(2);
  });
});
