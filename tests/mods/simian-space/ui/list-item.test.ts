import { afterEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

interface TestElement extends RecordedNode {
  id: (name: string) => TestElement;
  child: (value: unknown) => TestElement;
  on_click: (fn: (event: unknown, cx: unknown) => void) => TestElement;
}

function makeDiv(): TestElement {
  return createNode('div') as unknown as TestElement;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { listItem } = await importMod<{
  listItem: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/list-item.ts');

type ListItemTone =
  | 'neutral'
  | 'cyan'
  | 'working'
  | 'blocked'
  | 'done'
  | 'error'
  | 'decision'
  | 'family'
  | 'discrepancy'
  | 'flag'
  | 'paused';

function hasMethod(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

function collectOnClickNodes(root: RecordedNode): RecordedNode[] {
  const found: RecordedNode[] = [];
  if (root.onClick !== null) found.push(root);
  for (const child of root.childNodes) {
    found.push(...collectOnClickNodes(child));
  }
  return found;
}

/**
 * Finds the ancestor path from `root` down to the node matching `targetId`, then dispatches
 * a simulated GPUI click bubbling from target upward until `cx.stop_propagation()` is called.
 */
function dispatchBubblingClick(
  root: RecordedNode,
  targetId: string,
): { stoppedCount: number; visitedIds: Array<string | null> } {
  const path = findPathById(root, targetId);
  if (path === null) {
    throw new Error(`Target node "${targetId}" not found in tree`);
  }

  let propagationStopped = false;
  let stoppedCount = 0;
  const visitedIds: Array<string | null> = [];
  const cx = {
    ...makeFakeContext(),
    stop_propagation: () => {
      propagationStopped = true;
      stoppedCount += 1;
    },
  };

  for (let i = path.length - 1; i >= 0; i -= 1) {
    const node = path[i];
    if (node === undefined) continue;
    if (node.onClick !== null) {
      visitedIds.push(node.idName);
      node.onClick({ click_count: 1 }, cx);
      if (propagationStopped) {
        break;
      }
    }
  }

  return { stoppedCount, visitedIds };
}

function findPathById(node: RecordedNode, targetId: string): RecordedNode[] | null {
  if (node.idName === targetId) return [node];
  for (const child of node.childNodes) {
    const sub = findPathById(child, targetId);
    if (sub !== null) return [node, ...sub];
  }
  return null;
}

describe('listItem primitive', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('renders compact, default, and card kinds with all named zones in their expected layouts', () => {
    const t = uiTokens();

    const compact = listItem(t, {
      id: 'row-compact',
      kind: 'compact',
      leadingZone: makeDiv().child('L'),
      titleZone: makeDiv().child('Title'),
      subtitleZone: makeDiv().child('Sub'),
      metaZone: makeDiv().child('Meta'),
      trailingZone: makeDiv().child('Trail'),
      actionZone: makeDiv().child('Act'),
    });
    expect(compact.kind).toBe('h_flex');
    expect(lastCallArg(compact, 'px')).toBe(8);
    expect(lastCallArg(compact, 'py')).toBe(7);
    expect(collectText(compact)).toEqual(['L', 'Title', 'Sub', 'Meta', 'Trail', 'Act']);

    const standard = listItem(t, {
      id: 'row-default',
      kind: 'default',
      leadingZone: makeDiv().child('L'),
      titleZone: makeDiv().child('Title'),
      subtitleZone: makeDiv().child('Sub'),
      metaZone: makeDiv().child('Meta'),
      trailingZone: makeDiv().child('Trail'),
      actionZone: makeDiv().child('Act'),
    });
    expect(standard.kind).toBe('h_flex');
    expect(lastCallArg(standard, 'px')).toBe(10);
    expect(lastCallArg(standard, 'py')).toBe(8);
    expect(collectText(standard)).toEqual(['L', 'Title', 'Sub', 'Meta', 'Trail', 'Act']);

    const card = listItem(t, {
      id: 'row-card',
      kind: 'card',
      leadingZone: makeDiv().child('L'),
      titleZone: makeDiv().child('Title'),
      metaZone: makeDiv().child('Meta'),
      subtitleZone: makeDiv().child('Sub'),
      trailingZone: makeDiv().child('Trail'),
      actionZone: makeDiv().child('Act'),
    });
    expect(card.kind).toBe('v_flex');
    expect(lastCallArg(card, 'px')).toBe(11);
    expect(lastCallArg(card, 'py')).toBe(11);
    expect(collectText(card)).toEqual(['L', 'Title', 'Trail', 'Meta', 'Sub', 'Act']);
  });

  test('resolves every semantic tone through the closed tone palette for accentBar and tinted surface', () => {
    const t = uiTokens();
    const expectedByTone: Record<
      ListItemTone,
      { accent: string | undefined; fill: string | undefined }
    > = {
      neutral: { accent: t.borderStrong, fill: t.cardBg },
      cyan: { accent: t.cyan, fill: t.cyanFill },
      working: { accent: t.working, fill: t.workingFill },
      blocked: { accent: t.blocked, fill: t.blockedFill },
      done: { accent: t.done, fill: t.doneFill },
      error: { accent: t.error, fill: t.errorFill },
      decision: { accent: t.decision, fill: t.decisionFill },
      family: { accent: t.familyHighlight, fill: t.familyFill },
      discrepancy: { accent: t.discrepancy, fill: t.discrepancyFill },
      flag: { accent: t.cardFlag, fill: t.cardFlagFill },
      paused: { accent: t.paused, fill: t.pausedFill },
    };

    for (const [tone, expected] of Object.entries(expectedByTone) as [
      ListItemTone,
      { accent: string | undefined; fill: string | undefined },
    ][]) {
      const node = listItem(t, {
        tone,
        surface: 'tinted',
        accentBar: true,
        titleZone: makeDiv().child(tone),
      });

      expect(lastCallArg(node, 'bg')).toBe(expected.fill);
      expect(lastCallArg(node, 'border_l')).toBe(2);
      expect(lastCallArg(node, 'border_color')).toBe(expected.accent);
    }
  });

  test('composes independent axes: selected, accentBar reserve, divider, surface plain, and fixed height', () => {
    const t = uiTokens();

    const selectedNeutral = listItem(t, {
      selected: true,
      titleZone: makeDiv().child('Selected neutral'),
    });
    expect(lastCallArg(selectedNeutral, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedNeutral, 'border_l')).toBe(2);
    expect(lastCallArg(selectedNeutral, 'border_color')).toBe(t.cyan);

    // Selected + explicit non-neutral alert accent preserves the alert bar alongside cyan selection fill
    const selectedBlocked = listItem(t, {
      selected: true,
      tone: 'blocked',
      accentBar: true,
      focused: true,
      titleZone: makeDiv().child('Selected blocked'),
    });
    expect(lastCallArg(selectedBlocked, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedBlocked, 'border_l')).toBe(2);
    expect(lastCallArg(selectedBlocked, 'border_color')).toBe(t.blocked);
    expect(findById(selectedBlocked, 'keyboard-focus-mark')).not.toBeNull();

    const reservedPlain = listItem(t, {
      surface: 'plain',
      accentBar: 'reserve',
      divider: true,
      height: 66,
      titleZone: makeDiv().child('Reserved gutter'),
    });
    expect(hasMethod(reservedPlain, 'bg')).toBe(false);
    expect(lastCallArg(reservedPlain, 'h')).toBe(66);
    expect(hasMethod(reservedPlain, 'flex_none')).toBe(true);
    expect(lastCallArg(reservedPlain, 'border_b')).toBe(1);
    expect(lastCallArg(reservedPlain, 'border_l')).toBe(2);
    expect(lastCallArg(reservedPlain, 'border_color')).toBe(t.transparent);
  });

  test('handles dimmed, disabled, tooltip, and keyboard focus mark independently', () => {
    const t = uiTokens();
    let dimmedClicks = 0;
    const dimmedRow = listItem(t, {
      id: 'dimmed-row',
      dimmed: true,
      tooltip: 'Secondary match',
      onClick: () => {
        dimmedClicks += 1;
      },
      titleZone: makeDiv().child('Dimmed'),
    });

    expect(lastCallArg(dimmedRow, 'opacity')).toBe(0.42);
    expect(hasMethod(dimmedRow, 'cursor_pointer')).toBe(true);
    expect(dimmedRow.tooltipText).toBe('Secondary match');
    const dimmedDispatch = dispatchBubblingClick(dimmedRow, 'dimmed-row');
    expect(dimmedClicks).toBe(1);
    expect(dimmedDispatch.stoppedCount).toBe(1);

    let disabledClicks = 0;
    const disabledRow = listItem(t, {
      id: 'disabled-row',
      disabled: true,
      tooltip: 'Unavailable in current state',
      onClick: () => {
        disabledClicks += 1;
      },
      titleZone: makeDiv().child('Disabled'),
    });

    expect(lastCallArg(disabledRow, 'opacity')).toBe(0.45);
    expect(hasMethod(disabledRow, 'cursor_pointer')).toBe(false);
    expect(hasMethod(disabledRow, 'hover')).toBe(false);
    expect(disabledRow.onClick).toBeNull();
    expect(disabledRow.tooltipText).toBe('Unavailable in current state');
    expect(disabledClicks).toBe(0);

    const focusedRow = listItem(t, {
      id: 'focused-row',
      focused: true,
      ariaRole: 'row',
      titleZone: makeDiv().child('Focused'),
    });
    expect(findById(focusedRow, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focusedRow, 'role')).toBe('row');
    expect(hasMethod(focusedRow, 'aria_active_descendant')).toBe(true);

    const unfocusedRow = listItem(t, {
      id: 'unfocused-row',
      focused: false,
      titleZone: makeDiv().child('Unfocused'),
    });
    expect(findById(unfocusedRow, 'keyboard-focus-mark')).toBeNull();
    expect(hasMethod(unfocusedRow, 'aria_active_descendant')).toBe(false);
  });

  test('supports interactive hover styling without attaching on_click handlers for virtualized lists', () => {
    const t = uiTokens();
    const row = listItem(t, {
      id: 'virtual-row',
      interactive: true,
      titleZone: makeDiv().child('Virtualized'),
      trailingZone: makeDiv().child('Badge'),
      actionZone: makeDiv().child('Note'),
    });

    expect(hasMethod(row, 'cursor_pointer')).toBe(true);
    expect(hasMethod(row, 'hover')).toBe(true);
    expect(collectOnClickNodes(row)).toEqual([]);
  });

  test('row click calls stop_propagation and inner actions in actionZone and trailingZone never activate the row', () => {
    const t = uiTokens();
    let rowClicks = 0;
    let trailingActionClicks = 0;
    let footerActionClicks = 0;

    // Deliberately omit cx.stop_propagation() inside the inner buttons to prove
    // listItem's own zone barriers stop clicks from reaching the row handler.
    const cardRow = listItem(t, {
      id: 'parent-card-row',
      kind: 'card',
      onClick: () => {
        rowClicks += 1;
      },
      titleZone: makeDiv().id('card-title').child('Primary title'),
      metaZone: makeDiv().id('card-meta').child('Passive meta'),
      trailingZone: makeDiv()
        .id('inner-trailing-action')
        .on_click(() => {
          trailingActionClicks += 1;
        })
        .child('Pin'),
      actionZone: makeDiv()
        .id('inner-footer-action')
        .on_click(() => {
          footerActionClicks += 1;
        })
        .child('Inspect'),
    });

    const trailingResult = dispatchBubblingClick(cardRow, 'inner-trailing-action');
    expect(trailingActionClicks).toBe(1);
    expect(rowClicks).toBe(0);
    expect(trailingResult.stoppedCount).toBe(1);

    const footerResult = dispatchBubblingClick(cardRow, 'inner-footer-action');
    expect(footerActionClicks).toBe(1);
    expect(rowClicks).toBe(0);
    expect(footerResult.stoppedCount).toBe(1);

    // Passive content in titleZone and metaZone activates the row and stops propagation there
    const titleResult = dispatchBubblingClick(cardRow, 'card-title');
    expect(rowClicks).toBe(1);
    expect(titleResult.stoppedCount).toBe(1);

    const metaResult = dispatchBubblingClick(cardRow, 'card-meta');
    expect(rowClicks).toBe(2);
    expect(metaResult.stoppedCount).toBe(1);

    // Verify the same guarantee on a horizontal default row as well
    let defaultRowClicks = 0;
    let defaultTrailingClicks = 0;
    let defaultActionClicks = 0;
    const defaultRow = listItem(t, {
      id: 'parent-default-row',
      kind: 'default',
      onClick: () => {
        defaultRowClicks += 1;
      },
      titleZone: makeDiv().id('default-title').child('Row title'),
      trailingZone: makeDiv()
        .id('default-trailing-btn')
        .on_click(() => {
          defaultTrailingClicks += 1;
        })
        .child('Menu'),
      actionZone: makeDiv()
        .id('default-action-btn')
        .on_click(() => {
          defaultActionClicks += 1;
        })
        .child('Run'),
    });

    dispatchBubblingClick(defaultRow, 'default-trailing-btn');
    dispatchBubblingClick(defaultRow, 'default-action-btn');
    expect(defaultTrailingClicks).toBe(1);
    expect(defaultActionClicks).toBe(1);
    expect(defaultRowClicks).toBe(0);

    dispatchBubblingClick(defaultRow, 'default-title');
    expect(defaultRowClicks).toBe(1);
  });
});
