import { afterEach, describe, expect, test } from 'bun:test';
import { hasCall } from '../../../drawn-tree.ts';
import {
  collectText,
  createNode,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

interface TestElement extends RecordedNode {
  id: (name: string) => TestElement;
  child: (value: unknown) => TestElement;
}

function makeDiv(): TestElement {
  return createNode('div') as unknown as TestElement;
}

const { scrollArea } = await importMod<{
  scrollArea: (options: Record<string, unknown>) => RecordedNode;
}>('ui/scroll-area.ts');

describe('scrollArea primitive', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('defaults to a vertical scroll area with visible scrollbar and mounts contentZone and itemZones', () => {
    const node = scrollArea({
      id: 'panel-scroll',
      gap: 12,
      contentZone: makeDiv().child('Lead'),
      itemZones: [makeDiv().child('First'), makeDiv().child('Second')],
    });

    expect(node.kind).toBe('v_flex');
    expect(node.idName).toBe('panel-scroll');
    expect(hasCall(node, 'w_full')).toBe(true);
    expect(hasCall(node, 'overflow_y_scrollbar')).toBe(true);
    expect(hasCall(node, 'overflow_y_scroll')).toBe(false);
    expect(lastCallArg(node, 'gap')).toBe(12);
    expect(collectText(node)).toEqual(['Lead', 'First', 'Second']);
  });

  test('maps every axis and scrollbar visibility combination through the closed overflow table', () => {
    const cases: readonly {
      axis: 'y' | 'x';
      scrollbar: 'visible' | 'hidden';
      expectedKind: string;
      expectedOverflow: string;
    }[] = [
      {
        axis: 'y',
        scrollbar: 'visible',
        expectedKind: 'v_flex',
        expectedOverflow: 'overflow_y_scrollbar',
      },
      {
        axis: 'y',
        scrollbar: 'hidden',
        expectedKind: 'v_flex',
        expectedOverflow: 'overflow_y_scroll',
      },
      {
        axis: 'x',
        scrollbar: 'visible',
        expectedKind: 'h_flex',
        expectedOverflow: 'overflow_x_scrollbar',
      },
      {
        axis: 'x',
        scrollbar: 'hidden',
        expectedKind: 'h_flex',
        expectedOverflow: 'overflow_x_scroll',
      },
    ];

    for (const c of cases) {
      const node = scrollArea({
        id: 'scroll',
        axis: c.axis,
        scrollbar: c.scrollbar,
        contentZone: makeDiv().child('Body'),
      });

      expect(node.kind).toBe(c.expectedKind);
      expect(hasCall(node, c.expectedOverflow)).toBe(true);
    }
  });

  test('tracks a scroll handle only when provided', () => {
    const handle = {
      offset: () => ({ x: 0, y: 0 }),
      content_size: () => ({ width: 320, height: 600 }),
      viewport_size: () => ({ width: 320, height: 240 }),
      scroll_to_item: () => {},
      release: () => true,
    };
    const withHandle = scrollArea({
      id: 'tracked-scroll',
      handle,
      contentZone: makeDiv().child('Tracked'),
    });
    const withoutHandle = scrollArea({
      id: 'untracked-scroll',
      handle: null,
      contentZone: makeDiv().child('Untracked'),
    });

    expect(lastCallArg(withHandle, 'track_scroll')).toBe(handle);
    expect(hasCall(withoutHandle, 'track_scroll')).toBe(false);
  });

  test('applies definite height or flex fill without conflicting sizing rules', () => {
    const filledY = scrollArea({
      id: 'scroll',
      axis: 'y',
      fill: true,
      contentZone: makeDiv().child('Fill Y'),
    });
    expect(hasCall(filledY, 'flex_1')).toBe(true);
    expect(lastCallArg(filledY, 'min_h')).toBe(0);
    expect(hasCall(filledY, 'h')).toBe(false);

    const fixedY = scrollArea({
      id: 'scroll',
      axis: 'y',
      height: 240,
      fill: true,
      width: 320,
      contentZone: makeDiv().child('Fixed Y'),
    });
    expect(lastCallArg(fixedY, 'h')).toBe(240);
    expect(lastCallArg(fixedY, 'w')).toBe(320);
    expect(hasCall(fixedY, 'flex_none')).toBe(true);
    expect(hasCall(fixedY, 'flex_1')).toBe(false);

    const filledX = scrollArea({
      id: 'scroll',
      axis: 'x',
      fill: true,
      height: 48,
      contentZone: makeDiv().child('Fill X'),
    });
    expect(hasCall(filledX, 'flex_1')).toBe(true);
    expect(lastCallArg(filledX, 'min_w')).toBe(0);
    expect(lastCallArg(filledX, 'h')).toBe(48);
  });

  test('applies uniform padding, per-edge padding, and alignment options', () => {
    const uniform = scrollArea({
      id: 'scroll',
      padding: 14,
      align: 'center',
      contentZone: makeDiv().child('Centered'),
    });
    expect(lastCallArg(uniform, 'p')).toBe(14);
    expect(hasCall(uniform, 'items_center')).toBe(true);

    const edged = scrollArea({
      id: 'scroll',
      padding: { x: 16, y: 10, top: 4, right: 6, bottom: 8, left: 2 },
      align: 'start',
      contentZone: makeDiv().child('Edged'),
    });
    expect(lastCallArg(edged, 'px')).toBe(16);
    expect(lastCallArg(edged, 'py')).toBe(10);
    expect(lastCallArg(edged, 'pt')).toBe(4);
    expect(lastCallArg(edged, 'pr')).toBe(6);
    expect(lastCallArg(edged, 'pb')).toBe(8);
    expect(lastCallArg(edged, 'pl')).toBe(2);
    expect(hasCall(edged, 'items_start')).toBe(true);
  });
});
