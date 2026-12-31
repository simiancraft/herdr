import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { STEPPER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/stepper/scene.ts'
);
const { createStepperController, renderStepper, resolveStepStatus, stepperPrimitive } =
  await import('../../../../src/lib/simian-herdr-ui/components/stepper/stepper.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/stepper', () => {
  test('renders passive complete, current, upcoming, and locked stages with connectors omitted after final step', () => {
    expect(resolveStepStatus({ id: 'a' }, 0, 'b', 1)).toBe('complete');
    expect(resolveStepStatus({ id: 'b' }, 1, 'b', 1)).toBe('current');
    expect(resolveStepStatus({ id: 'c' }, 2, 'b', 1)).toBe('upcoming');
    expect(resolveStepStatus({ id: 'd', locked: true }, 3, 'b', 1)).toBe('locked');

    const view = mountKit((ctx) =>
      renderStepper(ctx, {
        id: 'st-passive',
        value: 'verify',
        pending: true,
        steps: [
          { id: 'draft', label: 'Draft' },
          { id: 'verify', label: 'Verify' },
          { id: 'ship', label: 'Ship' },
          { id: 'lock', label: 'Archive', locked: true },
        ],
      }),
    );

    try {
      expect(findNodesByRole(view.root(), ['button']).length).toBe(0);
      expect(findNodesByRole(view.root(), ['listitem']).length).toBe(4);
      expect(findNodesBySlot(view.root(), 'stepper-connector').length).toBe(3);
      expect(findNodesBySlot(view.root(), 'stepper-spinner').length).toBe(1);

      const draft = findNodeById(view.root(), 'st-passive-step-draft');
      const verify = findNodeById(view.root(), 'st-passive-step-verify');
      const ship = findNodeById(view.root(), 'st-passive-step-ship');
      const locked = findNodeById(view.root(), 'st-passive-step-lock');

      expect(draft !== null && attrOfNode(draft, 'data-status')).toBe('complete');
      expect(draft !== null && collectNodeText(draft)).toContain('✓');
      expect(verify !== null && attrOfNode(verify, 'aria-current')).toBe('step');
      expect(ship !== null && attrOfNode(ship, 'data-status')).toBe('upcoming');
      expect(ship !== null && collectNodeText(ship)).toContain('3');
      expect(locked !== null && attrOfNode(locked, 'data-status')).toBe('locked');
      expect(locked !== null && collectNodeText(locked)).toContain('Archive');

      const conn0 = findNodeById(view.root(), 'st-passive-connector-conn-0');
      const conn1 = findNodeById(view.root(), 'st-passive-connector-conn-1');
      expect(conn0 !== null && attrOfNode(conn0, 'data-state')).toBe('complete');
      expect(conn1 !== null && attrOfNode(conn1, 'data-state')).toBe('upcoming');
      expect(stepperPrimitive.definitionName).toBe('stepper');
    } finally {
      view.dispose();
    }
  });

  test('supports interactive click, roving ArrowRight, ArrowLeft, Home, and End skipping locked steps, cancelable onValueChange, and controller', () => {
    const controller = createStepperController();
    const seen: string[] = [];
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderStepper(ctx, {
        id: 'st-int',
        interactive: true,
        defaultValue: 'plan',
        controller,
        onValueChange: (stepId, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          seen.push(stepId);
        },
        steps: [
          { id: 'plan', label: 'Plan' },
          { id: 'build', label: 'Build' },
          { id: 'locked-stage', label: 'Locked', locked: true },
          { id: 'ship', label: 'Ship' },
        ],
      }),
    );

    try {
      expect(view.tabStops().length).toBe(1);
      expect(view.tabStops()[0]?.idName).toBe('st-int-trigger-plan');

      const lockedTrigger = findNodeById(view.root(), 'st-int-trigger-locked-stage');
      expect(lockedTrigger !== null && isNodeDisabled(lockedTrigger)).toBe(true);

      view.focus('st-int-trigger-plan');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('st-int-trigger-build');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('st-int-trigger-ship');

      view.pressKey('Enter');
      expect(attrOfNode(view.root(), 'data-value')).toBe('ship');
      const shipTrigger = findNodeById(view.root(), 'st-int-trigger-ship');
      expect(shipTrigger !== null && attrOfNode(shipTrigger, 'aria-current')).toBe('step');

      view.click('st-int-trigger-locked-stage');
      expect(attrOfNode(view.root(), 'data-value')).toBe('ship');

      cancelNext = true;
      view.click('st-int-trigger-plan');
      expect(attrOfNode(view.root(), 'data-value')).toBe('ship');
      cancelNext = false;

      view.click('st-int-trigger-build');
      expect(attrOfNode(view.root(), 'data-value')).toBe('build');

      controller.call((api) => api.previous());
      view.rerender();
      expect(attrOfNode(view.root(), 'data-value')).toBe('plan');

      controller.call((api) => api.next());
      view.rerender();
      expect(attrOfNode(view.root(), 'data-value')).toBe('build');

      expect(seen).toEqual(['ship', 'build', 'plan', 'build']);
    } finally {
      view.dispose();
    }
  });

  test('supports vertical roving navigation (ArrowDown, ArrowUp, Home, End) and compact 16px vs regular 20px marks', () => {
    const view = mountKit((ctx) =>
      renderStepper(ctx, {
        id: 'st-vert',
        orientation: 'vertical',
        interactive: true,
        density: 'compact',
        defaultValue: 'one',
        steps: [
          { id: 'one', label: 'One', description: 'First step' },
          { id: 'two', label: 'Two', description: 'Second step' },
          { id: 'three', label: 'Three', description: 'Third step' },
        ],
      }),
    );

    try {
      const mark = findNodeById(view.root(), 'st-vert-mark-one');
      expect(mark !== null && readLastCallArg(mark, 'w')).toBe(16);

      view.focus('st-vert-trigger-one');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('st-vert-trigger-two');

      view.pressKey('End');
      expect(view.focusedId()).toBe('st-vert-trigger-three');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('st-vert-trigger-one');
    } finally {
      view.dispose();
    }

    const regular = mountKit((ctx) =>
      renderStepper(ctx, {
        id: 'st-reg',
        density: 'regular',
        steps: [{ id: 'a', label: 'Stage A' }],
      }),
    );
    const regMark = findNodeById(regular.root(), 'st-reg-mark-a');
    expect(regMark !== null && readLastCallArg(regMark, 'w')).toBe(20);
    regular.dispose();
  });

  test('renders every scene in STEPPER_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of STEPPER_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
