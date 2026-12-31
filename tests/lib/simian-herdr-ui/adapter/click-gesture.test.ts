import { describe, expect, test } from 'bun:test';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { clearClickGesture, onPressClick } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/click-gesture.ts'
);
const { createClickGestureTracker } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/click-gesture.ts'
);
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);

const NO_MODS = { shift: false, control: false, alt: false, platform: false };

function mouseEv(x: number, y: number, clickCount = 1, button = 'left') {
  return {
    button,
    click_count: clickCount,
    position: { x, y },
    modifiers: NO_MODS,
  };
}

function makeSpyCx() {
  let stopped = false;
  const base = makeFakeContext();
  return {
    ...base,
    stop_propagation: () => {
      stopped = true;
      base.stop_propagation();
    },
    get stopped() {
      return stopped;
    },
  };
}

describe('onPressClick element binder', () => {
  test('activates across a redraw between mouse-down and mouse-up and never fires twice', () => {
    const tracker = createClickGestureTracker();
    const calls: number[] = [];

    const renderBtn = () => {
      const el = div().id('nav-universe');
      onPressClick(el, 'nav-universe', (ev) => calls.push(ev.click_count ?? 0), { tracker });
      return el as unknown as RecordedNode;
    };

    const firstRender = renderBtn();
    const cx1 = makeSpyCx();
    firstRender.mouseDown.get('left')?.(mouseEv(112, 140, 1), cx1);

    // Redraw creates a brand-new element instance with the same id.
    const secondRender = renderBtn();
    const cx2 = makeSpyCx();
    secondRender.mouseUp.get('left')?.(mouseEv(113, 141, 1), cx2);
    // Late native click from the host must not activate a second time.
    secondRender.onClick?.({ click_count: 1, modifiers: NO_MODS }, cx2);

    expect(calls).toEqual([1]);
    expect(cx1.stopped).toBe(false);
    expect(cx2.stopped).toBe(true);
  });

  test('respects stopPropagation and stopMouseDown options', () => {
    const tracker = createClickGestureTracker();
    let count = 0;

    const passThrough = div().id('tile-1');
    onPressClick(passThrough, 'tile-1', () => (count += 1), {
      tracker,
      stopPropagation: false,
    });
    const passNode = passThrough as unknown as RecordedNode;
    const cxDown = makeSpyCx();
    const cxUp = makeSpyCx();
    passNode.mouseDown.get('left')?.(mouseEv(10, 10), cxDown);
    passNode.mouseUp.get('left')?.(mouseEv(10, 10), cxUp);
    expect(count).toBe(1);
    expect(cxDown.stopped).toBe(false);
    expect(cxUp.stopped).toBe(false);

    const isolated = div().id('modal-btn');
    onPressClick(isolated, 'modal-btn', () => (count += 1), {
      tracker,
      stopMouseDown: true,
    });
    const isoNode = isolated as unknown as RecordedNode;
    const cxIsoDown = makeSpyCx();
    const cxIsoUp = makeSpyCx();
    isoNode.mouseDown.get('left')?.(mouseEv(20, 20), cxIsoDown);
    isoNode.mouseUp.get('left')?.(mouseEv(20, 20), cxIsoUp);
    expect(count).toBe(2);
    expect(cxIsoDown.stopped).toBe(true);
    expect(cxIsoUp.stopped).toBe(true);
  });

  test('nested elements: one gesture activates only the inner button even if outer native click arrives late', () => {
    const tracker = createClickGestureTracker();
    const activated: string[] = [];

    const buildNested = () => {
      const inner = div().id('card-action-btn');
      onPressClick(inner, 'card-action-btn', () => activated.push('inner'), { tracker });
      const outer = div().id('clickable-card');
      onPressClick(outer, 'clickable-card', () => activated.push('outer'), { tracker });
      return {
        inner: inner as unknown as RecordedNode,
        outer: outer as unknown as RecordedNode,
      };
    };

    const frame1 = buildNested();
    // Press on inner button bubbles mouse-down to outer card.
    frame1.inner.mouseDown.get('left')?.(mouseEv(50, 50), makeSpyCx());
    frame1.outer.mouseDown.get('left')?.(mouseEv(50, 50), makeSpyCx());

    // Redraw occurs before release.
    const frame2 = buildNested();
    const cxInner = makeSpyCx();
    frame2.inner.mouseUp.get('left')?.(mouseEv(50, 50), cxInner);
    // Even if outer mouse-up or a late outer native click fires, outer must stay silent.
    frame2.outer.mouseUp.get('left')?.(mouseEv(50, 50), makeSpyCx());
    frame2.outer.onClick?.({ click_count: 1, modifiers: NO_MODS }, makeSpyCx());

    expect(activated).toEqual(['inner']);
    expect(cxInner.stopped).toBe(true);
  });

  test('disappearing element between press and release drops the gesture and keeps next press clean', () => {
    const tracker = createClickGestureTracker();
    const activated: string[] = [];

    const menuEl = div().id('menu-item');
    onPressClick(menuEl, 'menu-item', () => activated.push('menu'), { tracker });
    const menuNode = menuEl as unknown as RecordedNode;
    menuNode.mouseDown.get('left')?.(mouseEv(60, 60), makeFakeContext());

    // Menu disappears on redraw; underneath element receives the release at the same coordinates.
    const underEl = div().id('under-btn');
    onPressClick(underEl, 'under-btn', () => activated.push('under'), { tracker });
    const underNode = underEl as unknown as RecordedNode;
    underNode.mouseUp.get('left')?.(mouseEv(60, 60), makeFakeContext());
    underNode.onClick?.({ click_count: 1, modifiers: NO_MODS }, makeFakeContext());
    expect(activated).toEqual([]);

    // Next fresh press on the underneath button activates normally.
    underNode.mouseDown.get('left')?.(mouseEv(60, 60), makeFakeContext());
    underNode.mouseUp.get('left')?.(mouseEv(60, 60), makeFakeContext());
    expect(activated).toEqual(['under']);
  });

  test('dialog opening on press or release does not receive the opening gesture', () => {
    const tracker = createClickGestureTracker();
    let dialogOpen = false;
    let dismissCount = 0;

    // Case 1: dialog opens on mouse-down; releasing over its backdrop must not dismiss it.
    const openOnDownEl = div().id('open-on-down');
    onPressClick(openOnDownEl, 'open-on-down', () => {}, {
      tracker,
      onMouseDown: () => {
        dialogOpen = true;
      },
    });
    const backdropEl = div().id('dialog-backdrop');
    onPressClick(
      backdropEl,
      'dialog-backdrop',
      () => {
        dismissCount += 1;
        dialogOpen = false;
      },
      { tracker, stopMouseDown: true },
    );

    const openDownNode = openOnDownEl as unknown as RecordedNode;
    const backdropNode = backdropEl as unknown as RecordedNode;
    openDownNode.mouseDown.get('left')?.(mouseEv(200, 200), makeFakeContext());
    expect(dialogOpen).toBe(true);
    backdropNode.mouseUp.get('left')?.(mouseEv(200, 200), makeFakeContext());
    backdropNode.onClick?.({ click_count: 1, modifiers: NO_MODS }, makeFakeContext());
    expect(dialogOpen).toBe(true);
    expect(dismissCount).toBe(0);

    // Next distinct click on the backdrop dismisses it cleanly.
    backdropNode.mouseDown.get('left')?.(mouseEv(200, 200), makeFakeContext());
    backdropNode.mouseUp.get('left')?.(mouseEv(200, 200), makeFakeContext());
    expect(dialogOpen).toBe(false);
    expect(dismissCount).toBe(1);

    // Case 2: dialog opens on release; a late click or release on its backdrop must not dismiss it.
    const openOnReleaseEl = div().id('open-on-release');
    onPressClick(
      openOnReleaseEl,
      'open-on-release',
      () => {
        dialogOpen = true;
      },
      { tracker },
    );
    const openReleaseNode = openOnReleaseEl as unknown as RecordedNode;
    openReleaseNode.mouseDown.get('left')?.(mouseEv(220, 220), makeFakeContext());
    openReleaseNode.mouseUp.get('left')?.(mouseEv(220, 220), makeFakeContext());
    expect(dialogOpen).toBe(true);
    backdropNode.mouseUp.get('left')?.(mouseEv(220, 220), makeFakeContext());
    backdropNode.onClick?.({ click_count: 1, modifiers: NO_MODS }, makeFakeContext());
    expect(dialogOpen).toBe(true);
    expect(dismissCount).toBe(1);
  });

  test('renderPart kit button activates on release after redraw and keeps keyboard activation working', () => {
    clearClickGesture();
    const sources: string[] = [];

    const tree = mountKit((ctx) =>
      renderButton(ctx, {
        id: 'kit-btn',
        label: 'Launch',
        onPress: (details) => {
          sources.push(details.source);
        },
      }),
    );

    const firstBtn = tree.root() as unknown as RecordedNode;
    expect(firstBtn.idName).toBe('kit-btn');
    firstBtn.mouseDown.get('left')?.(mouseEv(40, 40), makeFakeContext());

    // Simulate a redraw between press and release.
    const secondBtn = tree.rerender() as unknown as RecordedNode;
    expect(secondBtn.idName).toBe('kit-btn');
    secondBtn.mouseUp.get('left')?.(mouseEv(41, 41), makeFakeContext());
    // Late native click must not double-activate.
    secondBtn.onClick?.({ click_count: 1, modifiers: NO_MODS }, makeFakeContext());
    expect(sources).toEqual(['pointer']);

    // Keyboard activation immediately after pointer press is not swallowed.
    secondBtn.onKeyDown?.(
      { key: 'enter', keystroke: 'enter', is_held: false, modifiers: NO_MODS },
      makeFakeContext(),
    );
    secondBtn.onKeyUp?.(
      { key: 'enter', keystroke: 'enter', modifiers: NO_MODS },
      makeFakeContext(),
    );
    expect(sources).toEqual(['pointer', 'keyboard']);
  });
});
