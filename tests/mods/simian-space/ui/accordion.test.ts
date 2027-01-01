import { describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { accordion } = await importMod<{
  accordion: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/accordion.ts');

function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

function makeButton(id: string, label: string, onClick: () => void, stopProp = true): RecordedNode {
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

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('accordion primitive', () => {
  test('omits contentZone when collapsed and mounts it with bottom border when expanded', () => {
    const t = uiTokens();
    const collapsed = accordion(t, {
      id: 'phase-box',
      headerId: 'phase-header',
      expanded: false,
      headerZone: makeZone('hdr', 'BUILD'),
      contentZone: makeZone('body', 'Station rows'),
      onToggle: () => {},
    });
    expect(signsOf(collapsed)).toBe('[chevron-right] BUILD');
    expect(findById(collapsed, 'body')).toBeNull();
    const collapsedHeader = findById(collapsed, 'phase-header');
    expect(collapsedHeader).not.toBeNull();
    expect(collapsedHeader && hasCall(collapsedHeader, 'border_b')).toBe(false);

    const expanded = accordion(t, {
      id: 'phase-box',
      headerId: 'phase-header',
      expanded: true,
      headerZone: makeZone('hdr', 'BUILD'),
      contentZone: makeZone('body', 'Station rows'),
      onToggle: () => {},
    });
    expect(signsOf(expanded)).toBe('[chevron-down] BUILD Station rows');
    expect(findById(expanded, 'body')).not.toBeNull();
    const expandedHeader = findById(expanded, 'phase-header');
    expect(expandedHeader && lastCallArg(expandedHeader, 'border_b')).toBe(1);
  });

  test('resolves tone, surface, indicator, and bordered axes via closed tables', () => {
    const t = uiTokens();
    const toneCases: [string, string | undefined][] = [
      ['neutral', t.borderStrong],
      ['cyan', t.cyan],
      ['amber', t.decision],
      ['gold', t.familyHighlight],
      ['violet', t.discrepancy],
    ];
    for (const [tone, expectedBorder] of toneCases) {
      const node = accordion(t, {
        headerId: `hdr-${tone}`,
        expanded: false,
        tone,
        headerZone: makeZone('t', tone),
        onToggle: () => {},
      });
      expect(lastCallArg(node, 'border_color')).toBe(expectedBorder);
    }

    const surfaceCases: [string, string | undefined][] = [
      ['dense', t.panelDenseBg],
      ['panel', t.panelBg],
      ['card', t.cardBg],
      ['transparent', t.transparent],
    ];
    for (const [surface, expectedBg] of surfaceCases) {
      const node = accordion(t, {
        headerId: `hdr-${surface}`,
        expanded: false,
        surface,
        indicator: 'none',
        bordered: false,
        headerZone: makeZone('t', surface),
        onToggle: () => {},
      });
      expect(lastCallArg(node, 'bg')).toBe(expectedBg);
      expect(hasCall(node, 'border')).toBe(false);
      expect(collectText(node)).toEqual([surface]);
    }
  });

  test('supports tooltip, keyboard focus mark, and disabled state on header', () => {
    const t = uiTokens();
    const focusedNode = accordion(t, {
      headerId: 'acc-focused',
      expanded: false,
      focused: true,
      tooltip: 'Toggle section',
      headerZone: makeZone('t', 'Section'),
      onToggle: () => {},
    });
    const header = findById(focusedNode, 'acc-focused');
    expect(header?.tooltipText).toBe('Toggle section');
    expect(header && findById(header, 'keyboard-focus-mark')).not.toBeNull();
    expect(header && hasCall(header, 'aria_active_descendant')).toBe(true);

    let toggles = 0;
    const disabledNode = accordion(t, {
      headerId: 'acc-disabled',
      expanded: false,
      disabled: true,
      headerZone: makeZone('t', 'Unavailable'),
      onToggle: () => {
        toggles += 1;
      },
    });
    const disabledHeader = findById(disabledNode, 'acc-disabled');
    expect(disabledHeader && lastCallArg(disabledHeader, 'disabled')).toBe(true);
    expect(disabledHeader && lastCallArg(disabledHeader, 'opacity')).toBe(0.45);
    expect(disabledHeader?.onClick).toBeNull();
    expect(lastCallArg(disabledNode, 'border_color')).toBe(t.hairline);
    dispatchClickBubble(disabledNode, 'acc-disabled');
    expect(toggles).toBe(0);
  });

  test('extra action in trailingZone never toggles the accordion header', () => {
    const t = uiTokens();
    let headerToggles = 0;
    let exitsClicks = 0;
    let passiveTrailingClicks = 0;

    const trailingGroup = createNode('h_flex');
    const exitsBtn = makeButton(
      'phase-exits-btn',
      'Exits',
      () => {
        exitsClicks += 1;
      },
      true,
    );
    const passiveBtn = makeButton(
      'phase-extra-btn',
      'More',
      () => {
        passiveTrailingClicks += 1;
      },
      false,
    );
    (trailingGroup as unknown as { child: (c: unknown) => { child: (c: unknown) => unknown } })
      .child(exitsBtn)
      .child(passiveBtn);

    const node = accordion(t, {
      headerId: 'phase-header',
      expanded: true,
      headerZone: makeZone('phase-title', 'DELIVERY'),
      trailingZone: trailingGroup,
      contentZone: makeZone('phase-body', 'Rows'),
      onToggle: () => {
        headerToggles += 1;
      },
    });

    const exitsResult = dispatchClickBubble(node, 'phase-exits-btn');
    expect(exitsResult.stopped).toBe(true);
    expect(exitsClicks).toBe(1);
    expect(headerToggles).toBe(0);

    const passiveResult = dispatchClickBubble(node, 'phase-extra-btn');
    expect(passiveResult.stopped).toBe(true);
    expect(passiveTrailingClicks).toBe(1);
    expect(headerToggles).toBe(0);

    const headerResult = dispatchClickBubble(node, 'phase-header');
    expect(headerResult.stopped).toBe(true);
    expect(headerToggles).toBe(1);
  });
});
