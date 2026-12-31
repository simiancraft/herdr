import { describe, expect, test } from 'bun:test';
import type { ResizableChangeReason } from '../../../../src/lib/simian-herdr-ui/components/resizable/resizable.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createResizableController, renderResizable, resizablePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/resizable/resizable.ts'
);
const { RESIZABLE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/resizable/scene.ts'
);
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type RecordedWithMouse = {
  readonly mouseDown: Map<string, (...args: unknown[]) => unknown>;
  readonly mouseUp: Map<string, (...args: unknown[]) => unknown>;
  readonly calls: ReadonlyArray<{ readonly method: string; readonly args: readonly unknown[] }>;
};

function invokeRecordedMethod(node: unknown, method: string, ...args: unknown[]): void {
  const rec = node as RecordedWithMouse;
  const entry = rec.calls.find((c) => c.method === method);
  const fn = entry?.args[0];
  if (typeof fn === 'function') {
    fn(...args);
  }
}

describe('components/resizable', () => {
  test('renders horizontal and vertical orientations with focusable separator ARIA, hit strip, divider, and grip', () => {
    const tokens = resolveKitTokens();
    const horizontal = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-h',
        firstPane: 'Left pane',
        secondPane: 'Right pane',
      }),
    );

    try {
      const root = horizontal.root();
      const handle = findNodeById(root, 'res-h-handle');
      const firstPane = findNodeById(root, 'res-h-first-pane');
      const secondPane = findNodeById(root, 'res-h-second-pane');
      const lines = findNodesBySlot(root, 'resizable-line');
      const grips = findNodesBySlot(root, 'resizable-grip');

      expect(handle).not.toBeNull();
      expect(firstPane).not.toBeNull();
      expect(secondPane).not.toBeNull();
      expect(lines.length).toBe(1);
      expect(grips.length).toBe(1);

      if (handle !== null) {
        expect(roleOfNode(handle)).toBe('separator');
        expect(tabStopInfoOf(handle)).toEqual({ tabIndex: 0, tabStop: true });
        expect(attrOfNode(handle, 'aria-orientation')).toBe('vertical');
        expect(attrOfNode(handle, 'aria-valuenow')).toBe('50');
        expect(attrOfNode(handle, 'aria-valuemin')).toBe('20');
        expect(attrOfNode(handle, 'aria-valuemax')).toBe('80');
        expect(attrOfNode(handle, 'aria-valuetext')).toBe('50%');
        expect(attrOfNode(handle, 'aria-controls')).toBe('res-h-first-pane');
        expect(attrOfNode(handle, 'aria-label')).toBe('Resize panes');
        expect(readLastCallArg(handle, 'w')).toBe(tokens.space.s12);
        expect(handle.calls.some((c) => c.method === 'cursor_pointer')).toBe(true);
      }

      const line = lines[0];
      expect(line).toBeDefined();
      if (line !== undefined) {
        expect(roleOfNode(line)).toBe('presentation');
        expect(readLastCallArg(line, 'w')).toBe(tokens.stroke.hairline);
        expect(readLastCallArg(line, 'bg')).toBe(tokens.colors.edge);
      }

      const grip = grips[0];
      expect(grip).toBeDefined();
      if (grip !== undefined) {
        expect(roleOfNode(grip)).toBe('presentation');
        expect(readLastCallArg(grip, 'w')).toBe(tokens.stroke.strong);
        expect(readLastCallArg(grip, 'h')).toBe(tokens.space.s20);
        expect(readLastCallArg(grip, 'bg')).toBe(tokens.colors.soft);
      }

      if (firstPane !== null && secondPane !== null) {
        expect(readLastCallArg(firstPane, 'flex_grow')).toBe(0.5);
        expect(readLastCallArg(secondPane, 'flex_grow')).toBe(0.5);
        expect(firstPane.calls.some((c) => c.method === 'overflow_hidden')).toBe(true);
        expect(secondPane.calls.some((c) => c.method === 'overflow_hidden')).toBe(true);
      }
      expect(resizablePrimitive.definitionName).toBe('resizable');
    } finally {
      horizontal.dispose();
    }

    const vertical = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-v',
        orientation: 'vertical',
        density: 'compact',
        defaultRatio: 0.35,
        firstPane: 'Top pane',
        secondPane: 'Bottom pane',
      }),
    );

    try {
      const root = vertical.root();
      const handle = findNodeById(root, 'res-v-handle');
      const line = findNodesBySlot(root, 'resizable-line')[0];
      const grip = findNodesBySlot(root, 'resizable-grip')[0];

      expect(handle).not.toBeNull();
      if (handle !== null) {
        expect(attrOfNode(handle, 'aria-orientation')).toBe('horizontal');
        expect(attrOfNode(handle, 'aria-valuenow')).toBe('35');
        expect(readLastCallArg(handle, 'h')).toBe(tokens.space.s10);
        expect(handle.calls.some((c) => c.method === 'cursor_pointer')).toBe(true);
      }
      if (line !== undefined) {
        expect(readLastCallArg(line, 'h')).toBe(tokens.stroke.hairline);
      }
      if (grip !== undefined) {
        expect(readLastCallArg(grip, 'w')).toBe(tokens.space.s20);
        expect(readLastCallArg(grip, 'h')).toBe(tokens.stroke.strong);
      }
    } finally {
      vertical.dispose();
    }
  });

  test('supports horizontal and vertical keyboard stepping, bounds clamping, Shift acceleration, and Enter reset', () => {
    const view = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-keys-h',
        defaultRatio: 0.5,
        minRatio: 0.2,
        maxRatio: 0.8,
        step: 0.05,
        firstPane: 'First',
        secondPane: 'Second',
      }),
    );

    try {
      const readNow = (): string | undefined => {
        const node = findNodeById(view.root(), 'res-keys-h-handle');
        return node !== null ? attrOfNode(node, 'aria-valuenow') : undefined;
      };

      view.focus('res-keys-h-handle');
      view.pressKey('ArrowRight');
      expect(readNow()).toBe('55');

      view.pressKey('ArrowRight', { shift: true });
      expect(readNow()).toBe('65');

      view.pressKey('ArrowLeft');
      expect(readNow()).toBe('60');

      view.pressKey('End');
      expect(readNow()).toBe('80');
      view.pressKey('ArrowRight');
      expect(readNow()).toBe('80');

      view.pressKey('Home');
      expect(readNow()).toBe('20');
      view.pressKey('ArrowLeft');
      expect(readNow()).toBe('20');

      view.pressKey('Enter');
      expect(readNow()).toBe('50');
    } finally {
      view.dispose();
    }

    const vertical = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-keys-v',
        orientation: 'vertical',
        defaultRatio: 0.4,
        minRatio: 0.25,
        maxRatio: 0.75,
        step: 0.1,
        firstPane: 'Top',
        secondPane: 'Bottom',
      }),
    );

    try {
      const readNow = (): string | undefined => {
        const node = findNodeById(vertical.root(), 'res-keys-v-handle');
        return node !== null ? attrOfNode(node, 'aria-valuenow') : undefined;
      };

      vertical.focus('res-keys-v-handle');
      vertical.pressKey('ArrowDown');
      expect(readNow()).toBe('50');
      vertical.pressKey('ArrowUp');
      expect(readNow()).toBe('40');
      vertical.pressKey('End');
      expect(readNow()).toBe('75');
      vertical.pressKey('Home');
      expect(readNow()).toBe('25');
      vertical.pressKey('Enter');
      expect(readNow()).toBe('40');
    } finally {
      vertical.dispose();
    }
  });

  test('supports pointer drag, hover ink emphasis, active cyan grip, double-click reset, and API nudge', () => {
    const tokens = resolveKitTokens();
    const events: Array<{ ratio: number; reason: ResizableChangeReason; source: string }> = [];
    const controller = createResizableController();
    const view = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-ptr',
        defaultRatio: 0.5,
        dragSpan: 200,
        controller,
        onRatioChange: (ratio: number, details: ChangeDetails<ResizableChangeReason>) => {
          events.push({ ratio, reason: details.reason, source: details.source });
        },
        firstPane: 'Left',
        secondPane: 'Right',
      }),
    );

    try {
      const cx = makeFakeContext();
      const handle0 = findNodeById(view.root(), 'res-ptr-handle');
      expect(handle0).not.toBeNull();
      if (handle0 === null) return;

      // Hover emphasizes grip in foreground ink.
      invokeRecordedMethod(handle0, 'on_hover', true, cx);
      view.rerender();
      const hoveredGrip = findNodesBySlot(view.root(), 'resizable-grip')[0];
      expect(hoveredGrip).toBeDefined();
      if (hoveredGrip !== undefined) {
        expect(readLastCallArg(hoveredGrip, 'bg')).toBe(tokens.colors.foreground);
      }

      // Pointer down starts drag and tints grip cyan.
      const handleRec = findNodeById(view.root(), 'res-ptr-handle') as unknown as RecordedWithMouse;
      const mouseDown = handleRec.mouseDown.get('left');
      expect(typeof mouseDown).toBe('function');
      mouseDown?.({ button: 'left', click_count: 1, position: { x: 100, y: 50 } }, cx);
      view.rerender();
      expect(controller.call((api) => api.isDragging())).toBe(true);
      const draggingGrip = findNodesBySlot(view.root(), 'resizable-grip')[0];
      expect(draggingGrip).toBeDefined();
      if (draggingGrip !== undefined) {
        expect(readLastCallArg(draggingGrip, 'bg')).toBe(tokens.colors.accent);
      }

      // Drag move across root shifts ratio by +40 / 200 = +0.2 -> 0.7.
      invokeRecordedMethod(
        view.root(),
        'on_mouse_move',
        { pressed_button: 'left', position: { x: 140, y: 50 }, local_position: { x: 140, y: 50 } },
        cx,
      );
      view.rerender();
      expect(controller.call((api) => api.getRatio())).toBe(0.7);
      expect(controller.call((api) => api.getPercent())).toBe(70);

      // Drag past maxRatio clamps at 0.8.
      invokeRecordedMethod(
        view.root(),
        'on_mouse_move',
        { pressed_button: 'left', position: { x: 300, y: 50 }, local_position: { x: 300, y: 50 } },
        cx,
      );
      view.rerender();
      expect(controller.call((api) => api.getRatio())).toBe(0.8);

      // Release ends drag.
      const rootRec = view.root() as unknown as RecordedWithMouse;
      rootRec.mouseUp.get('left')?.(
        { button: 'left', click_count: 1, position: { x: 300, y: 50 } },
        cx,
      );
      view.rerender();
      expect(controller.call((api) => api.isDragging())).toBe(false);

      // Pointer nudge shifts ratio cleanly.
      controller.call((api) => api.nudge(-0.15));
      view.rerender();
      expect(controller.call((api) => api.getRatio())).toBe(0.65);

      // Double-click on handle resets back to defaultRatio (0.5).
      const handleAfter = findNodeById(
        view.root(),
        'res-ptr-handle',
      ) as unknown as RecordedWithMouse;
      handleAfter.mouseDown.get('left')?.(
        { button: 'left', click_count: 2, position: { x: 130, y: 50 } },
        cx,
      );
      view.rerender();
      expect(controller.call((api) => api.getRatio())).toBe(0.5);

      expect(events.map((e) => `${e.reason}:${e.source}:${e.ratio}`)).toEqual([
        'drag:pointer:0.7',
        'drag:pointer:0.8',
        'nudge:pointer:0.65',
        'reset:pointer:0.5',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled mode, cancelable onRatioChange details, warm focus frame on handle only, and disabled/pending states', () => {
    const tokens = resolveKitTokens();
    let blockChanges = true;
    const cancelable = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-cancel',
        defaultRatio: 0.5,
        onRatioChange: (_ratio: number, details: ChangeDetails<ResizableChangeReason>) => {
          if (blockChanges) details.cancel();
        },
        firstPane: 'A',
        secondPane: 'B',
      }),
    );

    try {
      cancelable.focus('res-cancel-handle');
      cancelable.pressKey('ArrowRight');
      const handle = findNodeById(cancelable.root(), 'res-cancel-handle');
      expect(handle !== null ? attrOfNode(handle, 'aria-valuenow') : undefined).toBe('50');

      blockChanges = false;
      cancelable.pressKey('ArrowRight');
      const handleAfter = findNodeById(cancelable.root(), 'res-cancel-handle');
      expect(handleAfter !== null ? attrOfNode(handleAfter, 'aria-valuenow') : undefined).toBe(
        '55',
      );
    } finally {
      cancelable.dispose();
    }

    let controlledRatio = 0.3;
    let allowParentSync = false;
    const controller = createResizableController();
    const controlled = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-ctrl',
        ratio: controlledRatio,
        focused: true,
        controller,
        onRatioChange: (next: number) => {
          if (allowParentSync) controlledRatio = next;
        },
        firstPane: 'Left',
        secondPane: 'Right',
      }),
    );

    try {
      // Warm focus frame appears on handle only, never on panes or root.
      expect(findNodeById(controlled.root(), 'res-ctrl-handle-focus-ring')).not.toBeNull();
      expect(findNodeById(controlled.root(), 'res-ctrl-focus-ring')).toBeNull();
      expect(findNodeById(controlled.root(), 'res-ctrl-first-pane-focus-ring')).toBeNull();
      expect(findNodeById(controlled.root(), 'res-ctrl-second-pane-focus-ring')).toBeNull();

      controlled.focus('res-ctrl-handle');
      controlled.pressKey('ArrowRight');
      controlled.rerender();
      expect(
        attrOfNode(findNodeById(controlled.root(), 'res-ctrl-handle') as never, 'aria-valuenow'),
      ).toBe('30');

      allowParentSync = true;
      controller.call((api) => api.setRatio(0.6));
      controlled.rerender();
      expect(controlledRatio).toBe(0.6);
      expect(
        attrOfNode(findNodeById(controlled.root(), 'res-ctrl-handle') as never, 'aria-valuenow'),
      ).toBe('60');
    } finally {
      controlled.dispose();
    }

    const disabledView = mountKit((ctx) =>
      renderResizable(ctx, {
        id: 'res-dis',
        defaultRatio: 0.45,
        disabled: true,
        pending: true,
        firstPane: 'Locked',
        secondPane: 'Split',
      }),
    );

    try {
      const root = disabledView.root();
      const handle = findNodeById(root, 'res-dis-handle');
      const line = findNodesBySlot(root, 'resizable-line')[0];
      const grip = findNodesBySlot(root, 'resizable-grip')[0];

      expect(handle).not.toBeNull();
      if (handle !== null) {
        expect(isNodeDisabled(handle)).toBe(true);
        expect(tabStopInfoOf(handle)).toEqual({ tabIndex: null, tabStop: false });
        expect(attrOfNode(handle, 'aria-busy')).toBe('true');
        expect(attrOfNode(handle, 'aria-valuenow')).toBe('45');
      }
      if (line !== undefined) {
        expect(readLastCallArg(line, 'bg')).toBe(tokens.colors.rule);
      }
      if (grip !== undefined) {
        expect(readLastCallArg(grip, 'bg')).toBe(tokens.colors.disabled);
      }

      const resolvedDisabledGrip = resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'resizable',
        part: 'grip',
        variant: 'horizontal',
        states: ['highlighted', 'active', 'disabled'],
      });
      expect(resolvedDisabledGrip.bg).toBe(tokens.colors.disabled);
      expect(resolvedDisabledGrip.hover).toBeUndefined();
      expect(resolvedDisabledGrip.active).toBeUndefined();
    } finally {
      disabledView.dispose();
    }
  });

  test('renders every scene in RESIZABLE_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    for (const scene of RESIZABLE_CATALOGUE_ENTRY.scenes) {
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
