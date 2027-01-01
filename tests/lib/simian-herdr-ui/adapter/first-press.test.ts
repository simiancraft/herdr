import { expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { cutShort } from '../cut-short.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { CutRender } = await import('../../../../src/lib/simian-herdr-ui/adapter/cut-render.ts');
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
  const cutRender = new CutRender();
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
  let shown: readonly unknown[] = [];
  const paint = (tied: readonly unknown[]) => {
    shown = tied;
    if (holder !== page && !tied.includes(holder)) holder = null;
  };
  const build = (addresses: readonly string[], register?: () => void) => {
    host.beginTabOrderPass();
    for (const address of addresses) host.registerTabStop({ address });
    register?.();
    for (const address of addresses) host.settleFocusSync(address);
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
    draw: (addresses: readonly string[], register?: () => void) => {
      cutRender.draw(() => build(addresses, register));
      paint(addresses.map((address) => host.getFocusHandle(address)));
    },
    /** The parts are built, and then Herdr ends the render; the drawing before it stays. */
    cut: (addresses: readonly string[], register?: () => void) => {
      cutShort((hold) =>
        cutRender.draw(() => {
          build(addresses, register);
          hold();
        }),
      );
      paint(shown);
    },
    /** A view that draws without counting. */
    settle: (address: string) => cutRender.draw(() => host.settleFocusSync(address)),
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
  at.settle('chart:plot');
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

/** A popup that stands open with the keys in it, opened by a press on its trigger. */
async function openPopup() {
  const at = stage();
  at.draw(['menu:trigger']);
  at.press('menu:trigger');
  const isOpen = () => at.host.registerModalLayer({ id: 'menu', addresses: ['menu:item'] });
  const both = ['menu:trigger', 'menu:item'];
  at.draw(both, isOpen);
  await at.look();
  return { at, both, isOpen };
}

test('a popup that opens or closes does not take the keys back from a press elsewhere', async () => {
  const opened = await openPopup();
  expect(opened.at.host.focusedPartAddress()).toBe('menu:item');
  opened.at.draw(opened.both, opened.isOpen);
  opened.at.page.focus();
  for (let i = 0; i < 3; i += 1) await opened.at.look();
  expect(opened.at.keys()).toBe('page');

  const { at, both, isOpen } = await openPopup();
  at.draw(both, isOpen);
  await at.look();
  expect(at.keys()).toBe('part');
  at.host.releaseModalLayer('menu');
  at.host.scheduleFocusSync(at.cx as never);
  at.draw(['menu:trigger']);
  await at.look();
  expect(at.host.focusedPartAddress()).toBe('menu:trigger');
  // The trigger was on the screen all the time, so its next drawing need not come first.
  at.page.focus();
  for (let i = 0; i < 3; i += 1) {
    at.draw(['menu:trigger']);
    await at.look();
  }
  expect(at.keys()).toBe('page');
});

test('a part that the next frame does not draw yet still gets the keys', async () => {
  const { at, both, isOpen } = await openPopup();
  // Nothing ties the item in this frame, so Herdr takes the keys from it.
  at.draw(['menu:trigger'], isOpen);
  expect(at.keys()).toBe('nobody');
  await at.look();
  expect(at.keys()).toBe('part');
  at.draw(both, isOpen);
  expect(at.host.focusedPartAddress()).toBe('menu:item');
});

test('a popup that lost the keys in a frame before its drawing gets them back with it', async () => {
  const { at, both, isOpen } = await openPopup();
  at.paint([]);
  expect(at.keys()).toBe('nobody');
  at.draw(both, isOpen);
  await at.look();
  expect(at.keys()).toBe('part');
});

test('a press after a popup was closed from outside is settled by its first drawing', async () => {
  const { at, both, isOpen } = await openPopup();
  at.draw(both, isOpen);
  await at.look();
  at.host.releaseModalLayer('menu', false);
  at.draw(['menu:trigger', 'rows:plot']);
  at.press('rows:plot');
  at.draw(['menu:trigger', 'rows:plot']);
  at.page.focus();
  for (let i = 0; i < 3; i += 1) await at.look();
  expect(at.keys()).toBe('page');
});

// Herdr goes on showing the last finished drawing. A part that this one tied keeps the keys through a
// cut; a new one loses them, and no later drawing gives them back.
test('a popup gets the keys again when Herdr cuts its first drawing with them', async () => {
  const first = await openPopup();
  first.at.cut(first.both, first.isOpen);
  expect(first.at.keys()).toBe('nobody');
  await first.at.look();
  expect(first.at.keys()).toBe('part');

  const { at, both, isOpen } = await openPopup();
  at.cut(both, isOpen);
  at.draw(both, isOpen);
  expect(at.keys()).toBe('nobody');
  await at.look();
  expect(at.host.focusedPartAddress()).toBe('menu:item');
});

test('a pressed part gets the keys again when Herdr cuts its first drawing', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  at.cut(['rows:plot']);
  expect(at.keys()).toBe('nobody');
  for (let frame = 0; frame < 3; frame += 1) {
    await at.look();
    at.draw(['rows:plot']);
  }
  expect(at.keys()).toBe('part');
});

/** A popup that gives the keys back to its trigger as it closes, like a dialog and a drawer. */
async function closePopup() {
  const { at, both, isOpen } = await openPopup();
  at.draw(both, isOpen);
  await at.look();
  at.host.focusPart('menu:trigger');
  at.host.releaseModalLayer('menu');
  at.host.scheduleFocusSync(at.cx as never);
  expect(at.host.focusedPartAddress()).toBe('menu:trigger');
  return at;
}

test('a press elsewhere right after a popup has closed keeps the keys', async () => {
  const before = await closePopup();
  before.page.focus();
  before.draw(['menu:trigger']);
  for (let i = 0; i < 3; i += 1) await before.look();
  expect(before.keys()).toBe('page');

  const after = await closePopup();
  after.draw(['menu:trigger']);
  after.page.focus();
  for (let i = 0; i < 3; i += 1) await after.look();
  expect(after.keys()).toBe('page');

  const cut = await closePopup();
  cut.cut(['menu:trigger']);
  expect(cut.host.focusedPartAddress()).toBe('menu:trigger');
  cut.page.focus();
  for (let i = 0; i < 3; i += 1) await cut.look();
  expect(cut.keys()).toBe('page');
});

test('a popup that closes gives the keys back to a text field that had opened it', async () => {
  const at = stage();
  let given = 0;
  const field = () =>
    at.host.registerTabStop({
      address: 'field:input',
      isTextEditor: true,
      onFocus: () => {
        given += 1;
      },
    });
  at.draw([], field);
  at.host.focusEditorPart('field:input');
  at.host.scheduleFocusSync(at.cx as never);
  const open = () => {
    field();
    at.host.registerModalLayer({ id: 'menu', addresses: ['menu:item'] });
  };
  at.draw(['menu:item'], open);
  await at.look();
  at.draw(['menu:item'], open);
  await at.look();
  expect(at.host.focusedPartAddress()).toBe('menu:item');
  expect(given).toBe(0);

  at.host.focusPart('field:input');
  at.host.releaseModalLayer('menu');
  at.host.scheduleFocusSync(at.cx as never);
  at.draw([], field);
  await at.look();
  expect(given).toBe(1);
});

test('a press into a text field settles the part pressed before it', async () => {
  const at = stage();
  at.draw(['rows:plot']);
  at.press('rows:plot');
  at.draw(['rows:plot']);
  let given = 0;
  const field = () =>
    at.host.registerTabStop({
      address: 'field:input',
      isTextEditor: true,
      onFocus: () => {
        given += 1;
      },
    });
  at.host.focusEditorPart('field:input');
  at.draw(['rows:plot'], field);
  for (let i = 0; i < 3; i += 1) await at.look();
  expect(given).toBe(0);
});
