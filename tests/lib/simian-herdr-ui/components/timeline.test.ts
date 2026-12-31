import { describe, expect, test } from 'bun:test';
import type {
  TimelineChangeReason,
  TimelineItemInput,
} from '../../../../src/lib/simian-herdr-ui/components/timeline/timeline.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createTimelineController, renderTimeline, timelinePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/timeline/timeline.ts'
);
const { TIMELINE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/timeline/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const SAMPLE_ITEMS: readonly TimelineItemInput[] = [
  {
    value: 'e1',
    timestamp: '14:00',
    title: 'Relay online',
    detail: 'All channels steady.',
    tone: 'success',
  },
  {
    value: 'e2',
    timestamp: '14:02',
    title: 'First concurrent reading',
    detail: 'Recorded at 14:02.',
    tone: 'info',
  },
  {
    value: 'e3',
    timestamp: '14:02',
    title: 'Second concurrent reading',
    tone: 'warning',
  },
  {
    value: 'e4',
    timestamp: '14:05',
    title: 'Locked entry',
    detail: 'Unavailable for selection.',
    tone: 'danger',
    disabled: true,
  },
  {
    value: 'e5',
    timestamp: null,
    title: 'Unreported event',
    detail: 'No timestamp supplied.',
    tone: 'neutral',
  },
];

function requireNode(node: InspectableNode | null | undefined, label: string): InspectableNode {
  if (node === null || node === undefined) {
    throw new Error(`Expected node ${label} to be mounted`);
  }
  return node;
}

describe('components/timeline', () => {
  test('renders ordered list semantics, two same-time events, Not reported timestamp, and zero spine past final entry', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-ordered',
        label: 'System events',
        selectable: false,
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      const root = view.root();
      expect(roleOfNode(root)).toBe('list');
      expect(attrOfNode(root, 'aria-label')).toBe('System events');
      expect(findDuplicateIds(root)).toEqual([]);

      const rows = findNodesBySlot(root, 'timeline-row');
      expect(rows.length).toBe(SAMPLE_ITEMS.length);
      expect(rows.every((row) => roleOfNode(row) === 'listitem')).toBe(true);
      const firstRow = requireNode(rows[0], 'rows[0]');
      const thirdRow = requireNode(rows[2], 'rows[2]');
      const lastRow = requireNode(rows[4], 'rows[4]');
      expect(attrOfNode(firstRow, 'aria-posinset')).toBe('1');
      expect(attrOfNode(firstRow, 'aria-setsize')).toBe('5');
      expect(attrOfNode(lastRow, 'data-last')).toBe('');

      const timestamps = findNodesBySlot(root, 'timeline-timestamp');
      expect(timestamps.map((node) => collectNodeText(node).join(''))).toEqual([
        '14:00',
        '14:02',
        '14:02',
        '14:05',
        'Not reported',
      ]);
      const reportedTs = requireNode(timestamps[1], 'timestamps[1]');
      const unreportedTs = requireNode(timestamps[4], 'timestamps[4]');
      expect(readLastCallArg(reportedTs, 'text_color')).toBe(tokens.colors.soft);
      expect(readLastCallArg(unreportedTs, 'text_color')).toBe(tokens.colors.unknown);
      expect(attrOfNode(unreportedTs, 'data-unreported')).toBe('');

      const spines = findNodesBySlot(root, 'timeline-spine');
      expect(spines.length).toBe(SAMPLE_ITEMS.length - 1);
      expect(spines.every((spine) => roleOfNode(spine) === 'presentation')).toBe(true);
      const firstSpine = requireNode(spines[0], 'spines[0]');
      expect(readLastCallArg(firstSpine, 'w')).toBe(tokens.stroke.hairline);
      expect(readLastCallArg(firstSpine, 'bg')).toBe(tokens.colors.rule);

      const rails = findNodesBySlot(root, 'timeline-rail');
      expect(rails.length).toBe(SAMPLE_ITEMS.length);
      expect(findNodesBySlot(requireNode(rails[0], 'rails[0]'), 'timeline-spine').length).toBe(1);
      expect(findNodesBySlot(requireNode(rails[4], 'rails[4]'), 'timeline-spine').length).toBe(0);

      const details = findNodesBySlot(root, 'timeline-detail');
      expect(details.length).toBe(4);
      expect(findNodesBySlot(thirdRow, 'timeline-detail').length).toBe(0);

      const entries = findNodesBySlot(root, 'timeline-entry');
      for (const entry of entries) {
        expect(tabStopInfoOf(entry)).toEqual({ tabIndex: null, tabStop: false });
      }
      expect(timelinePrimitive.definitionName).toBe('timeline');
    } finally {
      view.dispose();
    }
  });

  test('supports vertical roving focus with ArrowUp, ArrowDown, Home, and End, skipping disabled entries, and activates via Enter or Space', () => {
    const view = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-roving',
        selectable: true,
        defaultValue: 'e1',
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      const stops = view.tabStops();
      expect(stops.length).toBe(1);
      expect(stops[0]?.idName).toBe('tl-roving-entry-e1');

      const disabledEntry = requireNode(
        findNodeById(view.root(), 'tl-roving-entry-e4'),
        'tl-roving-entry-e4',
      );
      expect(attrOfNode(disabledEntry, 'aria-disabled')).toBe('true');
      expect(attrOfNode(disabledEntry, 'tabindex')).toBe('-1');

      view.focus('tl-roving-entry-e1');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tl-roving-entry-e2');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tl-roving-entry-e3');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tl-roving-entry-e5');

      view.pressKey('Enter');
      const selectedE5 = requireNode(
        findNodeById(view.root(), 'tl-roving-entry-e5'),
        'tl-roving-entry-e5',
      );
      expect(attrOfNode(selectedE5, 'aria-current')).toBe('true');
      expect(attrOfNode(selectedE5, 'data-selected')).toBe('');
      expect(findNodeById(selectedE5, 'tl-roving-entry-e5-edge-left')).not.toBeNull();

      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('tl-roving-entry-e3');
      view.pressKey('Home');
      expect(view.focusedId()).toBe('tl-roving-entry-e1');
      view.pressKey('End');
      expect(view.focusedId()).toBe('tl-roving-entry-e5');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tl-roving-entry-e1');
      view.pressKey('Space');
      expect(
        attrOfNode(
          requireNode(findNodeById(view.root(), 'tl-roving-entry-e1'), 'tl-roving-entry-e1'),
          'aria-current',
        ),
      ).toBe('true');

      view.click('tl-roving-entry-e4');
      expect(
        attrOfNode(
          requireNode(findNodeById(view.root(), 'tl-roving-entry-e1'), 'tl-roving-entry-e1'),
          'aria-current',
        ),
      ).toBe('true');
      expect(
        attrOfNode(
          requireNode(findNodeById(view.root(), 'tl-roving-entry-e4'), 'tl-roving-entry-e4'),
          'aria-current',
        ),
      ).toBeUndefined();
    } finally {
      view.dispose();
    }
  });

  test('renders 8px compact and 10px regular tone-coded nodes and cyan selected left edge rule', () => {
    const tokens = resolveKitTokens();
    const compactView = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-compact',
        density: 'compact',
        selectable: true,
        defaultValue: 'e2',
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      const nodes = findNodesBySlot(compactView.root(), 'timeline-node');
      const n0 = requireNode(nodes[0], 'nodes[0]');
      const n1 = requireNode(nodes[1], 'nodes[1]');
      const n2 = requireNode(nodes[2], 'nodes[2]');
      const n3 = requireNode(nodes[3], 'nodes[3]');
      expect(readLastCallArg(n0, 'w')).toBe(tokens.space.s8);
      expect(readLastCallArg(n0, 'h')).toBe(tokens.space.s8);
      expect(readLastCallArg(n0, 'bg')).toBe(tokens.colors.success);
      expect(readLastCallArg(n1, 'bg')).toBe(tokens.colors.info);
      expect(readLastCallArg(n2, 'bg')).toBe(tokens.colors.warning);
      expect(readLastCallArg(n3, 'bg')).toBe(tokens.colors.disabled);

      const selectedEdge = requireNode(
        findNodeById(compactView.root(), 'tl-compact-entry-e2-edge-left'),
        'tl-compact-entry-e2-edge-left',
      );
      expect(readLastCallArg(selectedEdge, 'bg')).toBe(tokens.colors.accent);
      expect(readLastCallArg(selectedEdge, 'w')).toBe(tokens.stroke.strong);
    } finally {
      compactView.dispose();
    }

    const regularView = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-regular',
        density: 'regular',
        selectable: true,
        defaultValue: 'e1',
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      const nodes = findNodesBySlot(regularView.root(), 'timeline-node');
      const n0 = requireNode(nodes[0], 'regular nodes[0]');
      expect(readLastCallArg(n0, 'w')).toBe(tokens.space.s10);
      expect(readLastCallArg(n0, 'h')).toBe(tokens.space.s10);
    } finally {
      regularView.dispose();
    }
  });

  test('supports controlled mode, cancelable onValueChange details, and imperative controller', () => {
    let blockChanges = true;
    const events: Array<{ value: string; reason: TimelineChangeReason; source: string }> = [];
    const cancelView = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-cancel',
        defaultValue: 'e1',
        onValueChange: (next: string, details: ChangeDetails<TimelineChangeReason>) => {
          events.push({ value: next, reason: details.reason, source: details.source });
          if (blockChanges) details.cancel();
        },
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      cancelView.click('tl-cancel-entry-e2');
      expect(events).toEqual([{ value: 'e2', reason: 'entry-press', source: 'pointer' }]);
      expect(
        attrOfNode(
          requireNode(findNodeById(cancelView.root(), 'tl-cancel-entry-e1'), 'tl-cancel-entry-e1'),
          'aria-current',
        ),
      ).toBe('true');

      blockChanges = false;
      cancelView.click('tl-cancel-entry-e2');
      expect(
        attrOfNode(
          requireNode(findNodeById(cancelView.root(), 'tl-cancel-entry-e2'), 'tl-cancel-entry-e2'),
          'aria-current',
        ),
      ).toBe('true');
    } finally {
      cancelView.dispose();
    }

    let controlledValue = 'e1';
    let allowUpdate = false;
    const controller = createTimelineController();
    const controlledView = mountKit((ctx) =>
      renderTimeline(ctx, {
        id: 'tl-ctrl',
        value: controlledValue,
        controller,
        onValueChange: (next: string) => {
          if (allowUpdate) controlledValue = next;
        },
        items: SAMPLE_ITEMS,
      }),
    );

    try {
      controlledView.click('tl-ctrl-entry-e2');
      controlledView.rerender();
      expect(controller.call((api) => api.value())).toBe('e1');

      allowUpdate = true;
      controller.call((api) => api.select('e3'));
      controlledView.rerender();
      expect(controlledValue).toBe('e3');
      expect(controller.call((api) => api.isSelected('e3'))).toBe(true);
      expect(controller.call((api) => api.isSelectable())).toBe(true);
      expect(
        attrOfNode(
          requireNode(findNodeById(controlledView.root(), 'tl-ctrl-entry-e3'), 'tl-ctrl-entry-e3'),
          'aria-current',
        ),
      ).toBe('true');
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene in TIMELINE_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    for (const scene of TIMELINE_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
