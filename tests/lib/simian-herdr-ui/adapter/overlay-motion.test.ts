import { expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { renderAlertDialog } = await import(
  '../../../../src/lib/simian-herdr-ui/components/alert-dialog/alert-dialog.ts'
);
const { renderDialog } = await import(
  '../../../../src/lib/simian-herdr-ui/components/dialog/dialog.ts'
);
const { renderDrawer } = await import(
  '../../../../src/lib/simian-herdr-ui/components/drawer/drawer.ts'
);
const { renderPopover } = await import(
  '../../../../src/lib/simian-herdr-ui/components/popover/popover.ts'
);
const { findNodeById } = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const options = { id: 'enter', triggerLabel: 'Show', title: 'Details' };

function layout(node: InspectableNode | null, notify: () => void) {
  if (!(node && 'onSizeChange' in node) || typeof node.onSizeChange !== 'function') {
    throw new Error('Expected an entrance layout callback');
  }
  node.onSizeChange({ width: 200, height: 160 }, { notify });
}

for (const side of ['left', 'right', 'bottom'] as const) {
  test(`drawer enters from the ${side} edge and settles once`, () => {
    const view = mountKit((ctx) => renderDrawer(ctx, { ...options, side, modal: true }));
    try {
      view.click('enter-trigger');
      const panel = () => findNodeById(view.root(), 'enter-panel');
      const axis = side === 'bottom' ? 'top' : 'left';
      const position = () => panel()?.calls.find((c) => c.method === axis)?.args[0];
      expect(position()).toBe(side === 'left' ? -t.space.s24 : t.space.s24);
      expect(
        panel()?.calls.find((c) => c.method === 'transition' && c.args[0] === axis)?.args[1],
      ).toMatchObject({ duration: t.motion.layerMs, easing: 'ease-out' });
      let notifications = 0;
      const notify = () => {
        notifications += 1;
      };
      const initial = panel();
      layout(initial, notify);
      layout(initial, notify);
      expect(notifications).toBe(1);
      view.rerender();
      expect(position()).toBe(0);
      view.click('enter-close');
      expect(panel()).toBeNull();
    } finally {
      view.dispose();
    }
  });
}

test('dialog and alert dialog ignore stale layout callbacks after reopening', () => {
  for (const alert of [false, true]) {
    const view = mountKit((ctx) =>
      alert ? renderAlertDialog(ctx, options) : renderDialog(ctx, options),
    );
    try {
      const panel = () => findNodeById(view.root(), 'enter-panel');
      view.click('enter-trigger');
      const stale = panel();
      view.click(alert ? 'enter-cancel' : 'enter-close');
      expect(panel()).toBeNull();
      view.click('enter-trigger');
      layout(stale, () => {
        throw new Error('stale callback');
      });
      expect(panel()?.calls.find((c) => c.method === 'top')?.args[0]).toBe(t.space.s8);
      layout(panel(), () => view.rerender());
      expect(panel()?.calls.find((c) => c.method === 'top')?.args[0]).toBe(0);
    } finally {
      view.dispose();
    }
  }
});

test('popup fades in place and skips the entrance under reduced motion', () => {
  for (const reducedMotion of [false, true]) {
    const view = mountKit((ctx) => renderPopover(ctx, options), { reducedMotion });
    try {
      view.click('enter-trigger');
      const surface = () => findNodeById(view.root(), 'enter-surface');
      const transitions = surface()
        ?.calls.filter((c) => c.method === 'transition')
        .map((c) => c.args[0]);
      expect(transitions).toEqual(reducedMotion ? [] : ['opacity']);
      if (!reducedMotion) {
        expect(surface()?.calls.find((c) => c.method === 'opacity')?.args[0]).toBe(t.opacity.muted);
        layout(surface(), () => view.rerender());
        expect(surface()?.calls.find((c) => c.method === 'opacity')?.args[0]).toBe(t.opacity.full);
      }
      view.click('enter-close');
      expect(surface()).toBeNull();
    } finally {
      view.dispose();
    }
  }
});

test('toast enters once without stealing focus and respects local reduced motion', async () => {
  const { renderToast } = await import(
    '../../../../src/lib/simian-herdr-ui/components/toast/toast.ts'
  );
  for (const reducedMotion of [false, true]) {
    const view = mountKit((ctx) =>
      renderToast(ctx, { id: 'notice', title: 'Saved', reducedMotion }),
    );
    try {
      const moving = () => view.root().calls.find((c) => c.method === 'top')?.args[0];
      expect(moving()).toBe(reducedMotion ? undefined : t.space.s8);
      if (!reducedMotion) {
        layout(view.root(), () => view.rerender());
        expect(moving()).toBe(0);
      }
      expect(view.focusedId()).toBeNull();
    } finally {
      view.dispose();
    }
  }
});
