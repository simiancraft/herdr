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
const { alert } = await importMod<{
  alert: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/alert.ts');

function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

function makeActionButton(
  id: string,
  label: string,
  onClick: () => void,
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
      onClick();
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

function dispatchClickBubble(root: RecordedNode, targetId: string): { stopped: boolean } {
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
      node.onClick({ click_count: 1 }, cx);
      if (stopped) break;
    }
  }
  return { stopped };
}

function findByKind(root: RecordedNode, kind: string): RecordedNode | null {
  if (root.kind === kind) return root;
  for (const child of root.childNodes) {
    const found = findByKind(child, kind);
    if (found !== null) return found;
  }
  return null;
}

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('alert primitive', () => {
  test('resolves every tone background, border, and accent token', () => {
    const t = uiTokens();
    const cases: [string, string | undefined, string | undefined, string | undefined][] = [
      ['neutral', t.panelDenseBg, t.borderStrong, t.textMuted],
      ['cyan', t.cyanFill, t.cyan, t.cyan],
      ['attention', t.blockedFill, t.blocked, t.blocked],
      ['danger', t.errorFill, t.error, t.error],
      ['amber', t.decisionFill, t.decision, t.decision],
      ['gold', t.familyFill, t.familyHighlight, t.familyHighlight],
      ['indigo', t.eventInspectionFill, t.eventInspection, t.eventInspection],
      ['slate', t.pausedFill, t.paused, t.paused],
    ];

    for (const [tone, expectedBg, expectedBorder, expectedAccent] of cases) {
      const node = alert(t, {
        tone,
        glyph: '!',
        contentZone: makeZone('msg', tone),
      });
      expect(lastCallArg(node, 'bg')).toBe(expectedBg);
      expect(lastCallArg(node, 'border_color')).toBe(expectedBorder);
      const glyphContainer = node.childNodes[0]?.childNodes[0];
      expect(glyphContainer).toBeDefined();
      if (glyphContainer) {
        expect(lastCallArg(glyphContainer, 'text_color')).toBe(expectedAccent);
      }
    }
  });

  test('resolves card, strip, and accent-left variants', () => {
    const t = uiTokens();
    const cardAlert = alert(t, {
      variant: 'card',
      tone: 'danger',
      contentZone: makeZone('m1', 'Failed'),
    });
    expect(lastCallArg(cardAlert, 'border')).toBe(1);

    const stripAlert = alert(t, {
      variant: 'strip',
      tone: 'danger',
      contentZone: makeZone('m2', 'Action failed'),
    });
    expect(lastCallArg(stripAlert, 'border_t')).toBe(1);
    expect(hasCall(stripAlert, 'flex_none')).toBe(true);

    const accentAlert = alert(t, {
      variant: 'accent-left',
      tone: 'attention',
      contentZone: makeZone('m3', 'Attention notice'),
    });
    expect(lastCallArg(accentAlert, 'border_l')).toBe(2);
  });

  test('renders icon or glyph leading marks alongside title, content, and action zones', () => {
    const t = uiTokens();
    const withIcon = alert(t, {
      id: 'icon-alert',
      tone: 'attention',
      icon: 'attention.svg',
      titleZone: makeZone('title', 'Heading'),
      contentZone: makeZone('body', 'Details'),
      actionZone: makeZone('act', 'Dismiss'),
      tooltip: 'Full detail',
    });
    const svgNode = findByKind(withIcon, 'svg');
    expect(svgNode?.srcPath).toBe('attention.svg');
    expect(svgNode && lastCallArg(svgNode, 'text_color')).toBe(t.blocked);
    expect(collectText(withIcon)).toEqual(['Heading', 'Details', 'Dismiss']);
    expect(withIcon.tooltipText).toBe('Full detail');
    expect(hasCall(withIcon, 'items_start')).toBe(true);

    const withGlyph = alert(t, {
      tone: 'amber',
      glyph: '◆',
      contentZone: makeZone('body', 'Decision waiting'),
    });
    expect(collectText(withGlyph)).toEqual(['◆', 'Decision waiting']);
    expect(hasCall(withGlyph, 'items_center')).toBe(true);
  });

  test('attaches keyboard focus mark with alert role and supports disabled state', () => {
    const t = uiTokens();
    const focusedAlert = alert(t, {
      id: 'focused-alert',
      tone: 'cyan',
      focused: true,
      contentZone: makeZone('body', 'Refreshing'),
    });
    expect(findById(focusedAlert, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focusedAlert, 'role')).toBe('alert');
    expect(hasCall(focusedAlert, 'aria_active_descendant')).toBe(true);

    let clicks = 0;
    const disabledAlert = alert(t, {
      id: 'disabled-alert',
      tone: 'danger',
      disabled: true,
      contentZone: makeZone('body', 'Disabled notice'),
      onClick: () => {
        clicks += 1;
      },
    });
    expect(lastCallArg(disabledAlert, 'disabled')).toBe(true);
    expect(lastCallArg(disabledAlert, 'opacity')).toBe(0.45);
    expect(disabledAlert.onClick).toBeNull();
    dispatchClickBubble(disabledAlert, 'disabled-alert');
    expect(clicks).toBe(0);
  });

  test('nested action inside alert actionZone does not bubble to alert onClick', () => {
    const t = uiTokens();
    let alertClicks = 0;
    let dismissClicks = 0;
    let retryClicks = 0;

    const actionRow = createNode('h_flex');
    const dismissBtn = makeActionButton(
      'alert-dismiss',
      'Dismiss',
      () => {
        dismissClicks += 1;
      },
      true,
    );
    const retryBtn = makeActionButton(
      'alert-retry',
      'Retry',
      () => {
        retryClicks += 1;
      },
      false,
    );
    (actionRow as unknown as { child: (c: unknown) => { child: (c: unknown) => unknown } })
      .child(dismissBtn)
      .child(retryBtn);

    const node = alert(t, {
      id: 'interactive-alert',
      tone: 'danger',
      variant: 'strip',
      contentZone: makeZone('msg', 'Operation failed'),
      actionZone: actionRow,
      onClick: () => {
        alertClicks += 1;
      },
    });

    const dismissResult = dispatchClickBubble(node, 'alert-dismiss');
    expect(dismissResult.stopped).toBe(true);
    expect(dismissClicks).toBe(1);
    expect(alertClicks).toBe(0);

    const retryResult = dispatchClickBubble(node, 'alert-retry');
    expect(retryResult.stopped).toBe(true);
    expect(retryClicks).toBe(1);
    expect(alertClicks).toBe(0);

    const alertResult = dispatchClickBubble(node, 'interactive-alert');
    expect(alertResult.stopped).toBe(true);
    expect(alertClicks).toBe(1);
  });
});
