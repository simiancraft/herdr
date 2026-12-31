import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { emptyStatePrimitive, renderEmptyState } = await import(
  '../../../../src/lib/simian-herdr-ui/components/empty-state/empty-state.ts'
);
const { EMPTY_STATE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/empty-state/scene.ts'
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

describe('components/empty-state', () => {
  test('renders centered transparent status root with heading, soft reason, and 6px gap', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-basic',
        heading: 'No workspaces yet',
        reason: 'Create a workspace to begin.',
      }),
    );

    try {
      const root = view.root();
      expect(emptyStatePrimitive.definitionName).toBe('empty-state');
      expect(roleOfNode(root)).toBe('status');
      expect(attrOfNode(root, 'data-kind')).toBe('empty');
      expect(attrOfNode(root, 'data-has-reason')).toBe('');
      expect(attrOfNode(root, 'data-has-action')).toBeUndefined();
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });
      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.transparent);
      expect(readLastCallArg(root, 'gap')).toBe(tokens.space.s6);
      expect(root.calls.some((c) => c.method === 'items_center')).toBe(true);
      expect(root.calls.some((c) => c.method === 'justify_center')).toBe(true);

      const headings = findNodesBySlot(root, 'empty-state-heading');
      expect(headings.length).toBe(1);
      const heading = headings[0];
      expect(heading).toBeDefined();
      if (heading !== undefined) {
        expect(roleOfNode(heading)).toBe('heading');
        expect(attrOfNode(heading, 'aria-level')).toBe('3');
        expect(collectNodeText(heading)).toEqual(['No workspaces yet']);
        expect(readLastCallArg(heading, 'text_color')).toBe(tokens.colors.foreground);
      }

      const reasons = findNodesBySlot(root, 'empty-state-reason');
      expect(reasons.length).toBe(1);
      const reason = reasons[0];
      expect(reason).toBeDefined();
      if (reason !== undefined) {
        expect(collectNodeText(reason)).toEqual(['Create a workspace to begin.']);
        expect(readLastCallArg(reason, 'text_color')).toBe(tokens.colors.soft);
      }

      expect(findNodesBySlot(root, 'empty-state-action').length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('omits reason when empty or whitespace and omits action when neither actionZone nor actionLabel is given', () => {
    const view = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-minimal',
        heading: 'Nothing here',
        reason: '   ',
        actionLabel: '   ',
        headingLevel: 2,
        ariaLabel: 'Empty panel status',
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'aria-label')).toBe('Empty panel status');
      expect(attrOfNode(root, 'data-has-reason')).toBeUndefined();
      expect(attrOfNode(root, 'data-has-action')).toBeUndefined();
      expect(findNodesBySlot(root, 'empty-state-heading').length).toBe(1);
      expect(
        attrOfNode(findNodesBySlot(root, 'empty-state-heading')[0] ?? root, 'aria-level'),
      ).toBe('2');
      expect(findNodesBySlot(root, 'empty-state-reason').length).toBe(0);
      expect(findNodesBySlot(root, 'empty-state-action').length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('renders actionLabel with renderButton separated by 12px and invokes onAction via pointer and keyboard', () => {
    const tokens = resolveKitTokens();
    const sources: string[] = [];
    const view = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-filtered',
        kind: 'filtered',
        heading: 'No matching entries',
        reason: 'Adjust or clear filters to see all rows.',
        actionLabel: 'Clear filters',
        onAction: (details) => {
          sources.push(details.source);
        },
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'data-kind')).toBe('filtered');
      expect(attrOfNode(root, 'data-has-action')).toBe('');

      const actions = findNodesBySlot(root, 'empty-state-action');
      expect(actions.length).toBe(1);
      const actionSlot = actions[0];
      expect(actionSlot).toBeDefined();
      if (actionSlot !== undefined) {
        const rootGap = Number(readLastCallArg(root, 'gap'));
        const actionMt = Number(readLastCallArg(actionSlot, 'mt'));
        expect(rootGap).toBe(tokens.space.s6);
        expect(rootGap + actionMt).toBe(tokens.space.s12);
      }

      const btn = findNodeById(root, 'empty-filtered-action-button');
      expect(btn).not.toBeNull();
      if (btn !== null) {
        expect(roleOfNode(btn)).toBe('button');
        expect(collectNodeText(btn)).toEqual(['Clear filters']);
        expect(tabStopInfoOf(btn)).toEqual({ tabIndex: 0, tabStop: true });
      }

      view.click('empty-filtered-action-button');
      expect(sources).toEqual(['pointer']);

      view.focus('empty-filtered-action-button');
      view.pressKey('Enter');
      expect(sources).toEqual(['pointer', 'keyboard']);
    } finally {
      view.dispose();
    }
  });

  test('renders custom actionZone when provided and prefers actionZone over actionLabel', () => {
    const view = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-custom-action',
        kind: 'unavailable',
        heading: 'Feed offline',
        reason: 'Upstream service is unreachable.',
        actionLabel: 'Ignored fallback',
        actionZone: div().id('custom-recovery-zone').child('Check connection'),
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'data-kind')).toBe('unavailable');
      expect(findNodesBySlot(root, 'empty-state-action').length).toBe(1);
      expect(findNodeById(root, 'custom-recovery-zone')).not.toBeNull();
      expect(findNodeById(root, 'empty-custom-action-action-button')).toBeNull();
      expect(collectNodeText(root)).toContain('Check connection');
    } finally {
      view.dispose();
    }
  });

  test('applies compact and regular density metrics across padding, typography, and action button height', () => {
    const tokens = resolveKitTokens();
    const compactView = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-compact',
        density: 'compact',
        heading: 'No matches',
        reason: 'Clear filters to restore results.',
        actionLabel: 'Clear filters',
      }),
    );
    const regularView = mountKit((ctx) =>
      renderEmptyState(ctx, {
        id: 'empty-regular',
        density: 'regular',
        heading: 'No matches',
        reason: 'Clear filters to restore results.',
        actionLabel: 'Clear filters',
      }),
    );

    try {
      const compactRoot = compactView.root();
      const regularRoot = regularView.root();
      expect(readLastCallArg(compactRoot, 'px')).toBe(tokens.space.s12);
      expect(readLastCallArg(compactRoot, 'py')).toBe(tokens.space.s16);
      expect(readLastCallArg(regularRoot, 'px')).toBe(tokens.space.s20);
      expect(readLastCallArg(regularRoot, 'py')).toBe(tokens.space.s24);

      const compactBtn = findNodeById(compactRoot, 'empty-compact-action-button');
      const regularBtn = findNodeById(regularRoot, 'empty-regular-action-button');
      expect(compactBtn).not.toBeNull();
      expect(regularBtn).not.toBeNull();
      if (compactBtn !== null && regularBtn !== null) {
        expect(readLastCallArg(compactBtn, 'h')).toBe(tokens.density.compact.hitH);
        expect(readLastCallArg(regularBtn, 'h')).toBe(tokens.density.regular.hitH);
      }
    } finally {
      compactView.dispose();
      regularView.dispose();
    }
  });

  test('syncs primitive options and renders every EMPTY_STATE_CATALOGUE_ENTRY scene cleanly', () => {
    const inst = emptyStatePrimitive.create({
      id: 'empty-sync',
      heading: 'No items',
    });
    expect(inst.api.getKind()).toBe('empty');
    expect(inst.api.getHeading()).toBe('No items');
    expect(inst.api.getReason()).toBe('');
    expect(inst.api.hasAction()).toBe(false);

    inst.setOptions({
      id: 'empty-sync',
      kind: 'unavailable',
      heading: 'Feed offline',
      reason: 'Retry shortly.',
      hasAction: true,
    });
    expect(inst.api.getKind()).toBe('unavailable');
    expect(inst.api.getHeading()).toBe('Feed offline');
    expect(inst.api.getReason()).toBe('Retry shortly.');
    expect(inst.api.hasAction()).toBe(true);
    inst.destroy();

    expect(EMPTY_STATE_CATALOGUE_ENTRY.category).toBe('basics');
    expect(EMPTY_STATE_CATALOGUE_ENTRY.parts).toEqual(['root', 'heading', 'reason', 'action']);

    for (const scene of EMPTY_STATE_CATALOGUE_ENTRY.scenes) {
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
