import { expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createKitHost } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { KIT_CATALOGUE } = await import('../../../../src/lib/simian-herdr-ui/catalogue.ts');
const { findAllNodes, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

type Handler = (event: unknown, cx: unknown) => void;
const AT = { x: 12, y: 8 };
const STAYING = ['moment-rows', 'range-strip', 'trend-chart'];
const PRESS = {
  button: 'left',
  click_count: 1,
  position: AT,
  local_position: AT,
  modifiers: {},
};

/** As Herdr does it: one handle has the keys, and a frame takes them from a handle nothing ties. */
function stage() {
  const host = createKitHost();
  let holder: object | null = null;
  let sleepers: (() => void)[] = [];
  const handle = () => {
    const self = {
      focus: () => {
        holder = self;
      },
      is_focused: () => holder === self,
      release: () => true,
    };
    return self;
  };
  const page = handle();
  const cx = {
    ...makeFakeContext(),
    focus_handle: handle,
    spawn: (body: (inner: unknown) => Promise<void>) => {
      body(cx).catch(() => {});
      return { cancel: () => {}, is_done: () => false };
    },
    sleep: () => new Promise<void>((resolve) => sleepers.push(resolve)),
  };
  const paint = (tied: readonly unknown[]) => {
    if (holder !== page && !tied.includes(holder)) holder = null;
  };
  return {
    host,
    cx,
    page,
    press: (address: string) => {
      host.focusPressedPart(address, cx as never);
      host.scheduleFocusSync(cx as never);
    },
    /** A frame that the kit does not draw for. */
    paint,
    draw: (addresses: readonly string[]) => {
      host.beginTabOrderPass();
      for (const address of addresses) host.registerTabStop({ address });
      for (const address of addresses) host.settleFocusSync(address);
      paint(addresses.map((address) => host.getFocusHandle(address)));
    },
    /** The sync looks again, until it has come to its next wait. */
    look: async () => {
      const waiting = sleepers;
      sleepers = [];
      for (const wake of waiting) wake();
      for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    },
    keys: () => (holder === page ? 'page' : holder === null ? 'nobody' : 'part'),
  };
}

const pressOf = (node: unknown) =>
  (node as RecordedNode).mouseDown.get('left') as Handler | undefined;
const clickOf = (node: unknown) => (node as RecordedNode).onClick as Handler | null;

// Herdr takes the keys from a part that no drawing has tied to its new focus handle, and then no
// key reaches anyone. The pointer has read the place before, so the press itself changes nothing.
test('a part that gets the keys for the first time is drawn again, also when nothing else changes', () => {
  const faults: string[] = [];
  const taken = new Set<string>();
  for (const entry of KIT_CATALOGUE) {
    for (const scene of entry.scenes) {
      const first = mountKit((ctx) => scene.render(ctx));
      const ids = findAllNodes(first.root()).flatMap((node) =>
        node.idName !== null && (pressOf(node) !== undefined || clickOf(node) !== null)
          ? [node.idName]
          : [],
      );
      first.dispose();
      for (const id of ids) {
        let drawings = 0;
        const view = mountKit((ctx) => {
          drawings += 1;
          return scene.render(ctx);
        });
        try {
          const hovered = findNodeById(view.root(), id);
          const move = hovered === null ? null : readLastCallArg(hovered, 'on_mouse_move');
          if (typeof move === 'function') {
            move({ position: AT, local_position: AT, modifiers: {} }, makeFakeContext());
            view.rerender();
          }
          const node = findNodeById(view.root(), id);
          if (node === null) continue;
          let isDrawn = false;
          const cx = { ...makeFakeContext(), notify: () => (isDrawn = true) };
          const before = view.host.focusedPartAddress();
          pressOf(node)?.(PRESS, cx);
          clickOf(node)?.(PRESS, cx);
          const after = view.host.focusedPartAddress();
          if (after === null || after === before) continue;
          taken.add(entry.id);
          if (!isDrawn) faults.push(`${entry.id}/${scene.id}: ${id}`);
          // A part that closes gives the focus on, and that takes a second drawing by right.
          drawings = 0;
          view.rerender();
          if (STAYING.includes(entry.id) && drawings !== 1) {
            faults.push(`${entry.id}/${scene.id}: ${id} was focused again after its drawing`);
          }
        } finally {
          view.dispose();
        }
      }
    }
  }
  expect(faults).toEqual([]);
  for (const id of STAYING) expect([...taken]).toContain(id);
}, 30_000);

test('a later press on a part that was drawn with the keys asks for no drawing', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  expect(at.host.isFocusSyncPending()).toBe(true);
  at.draw(['rows:plot']);
  await at.look();
  expect(at.host.isFocusSyncPending()).toBe(false);
  at.press('rows:plot');
  expect(at.host.isFocusSyncPending()).toBe(false);
  expect(at.keys()).toBe('part');
});

// Parts that can be dragged hear every release in the window, also one in a terminal.
test('a part that Tab has reached asks for nothing at the next event', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.host.focusBoundary('first', at.cx as never);
  at.draw(['rows:plot']);
  await at.look();
  expect(at.keys()).toBe('part');
  expect(at.host.isFocusSyncPending()).toBe(false);
});

test('a press on the page at once keeps the keys from the pressed part', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  at.host.clearFocus();
  at.page.focus();
  for (let frame = 0; frame < 3; frame += 1) {
    at.draw(['rows:plot']);
    await at.look();
  }
  expect(at.keys()).toBe('page');
  expect(at.host.isFocusSyncPending()).toBe(false);
});

test('a press elsewhere keeps the keys once the pressed part was drawn', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  at.draw(['rows:plot']);
  await at.look();
  expect(at.keys()).toBe('part');
  at.page.focus();
  for (let frame = 0; frame < 30; frame += 1) {
    at.draw(['rows:plot']);
    await at.look();
  }
  expect(at.keys()).toBe('page');
  expect(at.host.focusedPartAddress()).toBeNull();
});

test('a host that never counts its drawings does not take the keys back later either', async () => {
  const at = stage();
  at.press('chart:plot');
  at.host.settleFocusSync('chart:plot');
  await at.look();
  at.page.focus();
  for (let wait = 0; wait < 30; wait += 1) await at.look();
  expect(at.keys()).toBe('page');
  expect(at.host.isFocusSyncPending()).toBe(false);
});

test('a part that lost the keys in a frame before its drawing gets them back with it', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  at.paint([]);
  expect(at.keys()).toBe('nobody');
  for (let frame = 0; frame < 3; frame += 1) {
    at.draw(['rows:plot']);
    await at.look();
  }
  expect(at.keys()).toBe('part');
});

test('a pressed part that is gone at the next drawing is no longer waited for', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  expect(at.host.isFocusSyncPending()).toBe(true);
  for (let frame = 0; frame < 3; frame += 1) {
    at.draw([]);
    await at.look();
  }
  at.draw([]);
  expect(at.host.isFocusSyncPending()).toBe(false);
  expect(at.host.focusedPartAddress()).toBeNull();
});
