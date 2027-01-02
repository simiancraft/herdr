import { describe, expect, test } from 'bun:test';
import {
  CLICK_DRAG_THRESHOLD_PX,
  createClickGestureTracker,
} from '../../../../src/lib/simian-herdr-ui/behaviors/click-gesture.ts';

describe('click-gesture tracker', () => {
  test('activates once on release when native click is dropped after a redraw', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'nav-agents',
      button: 'left',
      position: { x: 100, y: 200 },
      clickCount: 1,
      nowMs: 1000,
    });

    // Redraw occurs between press and release; tracker state survives.
    const up = tracker.onMouseUp({
      id: 'nav-agents',
      button: 'left',
      position: { x: 102, y: 201 },
      clickCount: 1,
      nowMs: 1040,
    });
    expect(up).toEqual({ shouldActivate: true, clickCount: 1 });
  });

  test('activates once when native click arrives first and suppresses the following release', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'btn-save',
      button: 'left',
      position: { x: 50, y: 50 },
      clickCount: 1,
      nowMs: 1000,
    });

    expect(tracker.onClick({ id: 'btn-save', clickCount: 1, nowMs: 1020 })).toEqual({
      shouldActivate: true,
      clickCount: 1,
    });
    expect(
      tracker.onMouseUp({
        id: 'btn-save',
        button: 'left',
        position: { x: 50, y: 50 },
        clickCount: 1,
        nowMs: 1021,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
  });

  test('activates once when release arrives first and suppresses the following native click', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'btn-save',
      button: 'left',
      position: { x: 50, y: 50 },
      clickCount: 1,
      nowMs: 1000,
    });

    expect(
      tracker.onMouseUp({
        id: 'btn-save',
        button: 'left',
        position: { x: 50, y: 50 },
        clickCount: 1,
        nowMs: 1020,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });

    expect(tracker.onClick({ id: 'btn-save', clickCount: 1, nowMs: 1022 })).toEqual({
      shouldActivate: false,
      clickCount: 0,
    });
  });

  test('requires pointer travel strictly less than 4 px and drops dragged releases', () => {
    expect(CLICK_DRAG_THRESHOLD_PX).toBe(4);
    const tracker = createClickGestureTracker();

    // Travel of sqrt(3^2 + 2^2) = 3.606 px (< 4 px) counts as a click.
    tracker.onMouseDown({
      id: 'planet-1',
      button: 'left',
      position: { x: 200, y: 200 },
      clickCount: 1,
      nowMs: 1000,
    });
    expect(
      tracker.onMouseUp({
        id: 'planet-1',
        button: 'left',
        position: { x: 203, y: 202 },
        clickCount: 1,
        nowMs: 1025,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });

    // Travel of exactly 4 px (>= 4 px) is a drag and must not activate on release or native click.
    tracker.onMouseDown({
      id: 'planet-1',
      button: 'left',
      position: { x: 200, y: 200 },
      clickCount: 1,
      nowMs: 2000,
    });
    expect(
      tracker.onMouseUp({
        id: 'planet-1',
        button: 'left',
        position: { x: 204, y: 200 },
        clickCount: 1,
        nowMs: 2030,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
    expect(tracker.onClick({ id: 'planet-1', clickCount: 1, nowMs: 2031 })).toEqual({
      shouldActivate: false,
      clickCount: 0,
    });
  });

  test('requires matching element id and matching mouse button', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'btn-a',
      button: 'left',
      position: { x: 10, y: 10 },
      clickCount: 1,
      nowMs: 1000,
    });
    // Wrong button release is ignored and does not cancel the left press.
    expect(
      tracker.onMouseUp({
        id: 'btn-a',
        button: 'right',
        position: { x: 10, y: 10 },
        clickCount: 1,
        nowMs: 1010,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
    // Release on a different id drops the gesture without activating either element.
    expect(
      tracker.onMouseUp({
        id: 'btn-b',
        button: 'left',
        position: { x: 10, y: 10 },
        clickCount: 1,
        nowMs: 1020,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
    expect(
      tracker.onMouseUp({
        id: 'btn-a',
        button: 'left',
        position: { x: 10, y: 10 },
        clickCount: 1,
        nowMs: 1021,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
  });

  test('preserves double-click clickCount across press and release', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'planet-1',
      button: 'left',
      position: { x: 300, y: 300 },
      clickCount: 2,
      nowMs: 1000,
    });
    expect(
      tracker.onMouseUp({
        id: 'planet-1',
        button: 'left',
        position: { x: 301, y: 300 },
        clickCount: 1,
        nowMs: 1015,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 2 });
  });

  test('nested elements: inner release blocks both outer release and a late outer native click', () => {
    const tracker = createClickGestureTracker();

    // Mouse-down bubbles from inner button to outer clickable card at the same point.
    tracker.onMouseDown({
      id: 'inner-action',
      button: 'left',
      position: { x: 80, y: 80 },
      clickCount: 1,
      nowMs: 1000,
    });
    tracker.onMouseDown({
      id: 'outer-card',
      button: 'left',
      position: { x: 80, y: 80 },
      clickCount: 1,
      nowMs: 1000,
    });

    // Inner release activates inner-action.
    expect(
      tracker.onMouseUp({
        id: 'inner-action',
        button: 'left',
        position: { x: 80, y: 80 },
        clickCount: 1,
        nowMs: 1030,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });

    // Outer release and late native click on outer-card must both be ignored.
    expect(
      tracker.onMouseUp({
        id: 'outer-card',
        button: 'left',
        position: { x: 80, y: 80 },
        clickCount: 1,
        nowMs: 1030,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
    expect(tracker.onClick({ id: 'outer-card', clickCount: 1, nowMs: 1032 })).toEqual({
      shouldActivate: false,
      clickCount: 0,
    });
  });

  test('element disappearing between press and release drops the press and keeps next press clean', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'menu-item-1',
      button: 'left',
      position: { x: 120, y: 120 },
      clickCount: 1,
      nowMs: 1000,
    });

    // Menu closes before release; another button now sits under the pointer.
    expect(
      tracker.onMouseUp({
        id: 'canvas-btn',
        button: 'left',
        position: { x: 120, y: 120 },
        clickCount: 1,
        nowMs: 1030,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
    expect(tracker.onClick({ id: 'canvas-btn', clickCount: 1, nowMs: 1031 })).toEqual({
      shouldActivate: false,
      clickCount: 0,
    });

    // Next fresh press on canvas-btn works cleanly.
    tracker.onMouseDown({
      id: 'canvas-btn',
      button: 'left',
      position: { x: 120, y: 120 },
      clickCount: 1,
      nowMs: 1040,
    });
    expect(
      tracker.onMouseUp({
        id: 'canvas-btn',
        button: 'left',
        position: { x: 120, y: 120 },
        clickCount: 1,
        nowMs: 1060,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });
  });

  test('clearing gesture on keyboard input prevents prior pointer press from swallowing keyboard click', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'btn-a',
      button: 'left',
      position: { x: 10, y: 10 },
      clickCount: 1,
      nowMs: 1000,
    });
    tracker.onMouseUp({
      id: 'btn-a',
      button: 'left',
      position: { x: 10, y: 10 },
      clickCount: 1,
      nowMs: 1020,
    });

    // Keyboard input clears pointer gesture state so immediate keyboard activation succeeds.
    tracker.clear();
    expect(tracker.onClick({ id: 'btn-a', clickCount: 1, nowMs: 1025 })).toEqual({
      shouldActivate: true,
      clickCount: 1,
    });
  });

  test('inner press handled 120 ms before outer bubble still activates only the inner element', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'inner-btn',
      button: 'left',
      position: { x: 90, y: 90 },
      clickCount: 1,
      nowMs: 1000,
    });
    // Slow machine / engine pause: outer mouse-down bubble arrives 120 ms later at the same point.
    tracker.onMouseDown({
      id: 'outer-card',
      button: 'left',
      position: { x: 90, y: 90 },
      clickCount: 1,
      nowMs: 1120,
    });

    expect(
      tracker.onMouseUp({
        id: 'inner-btn',
        button: 'left',
        position: { x: 90, y: 90 },
        clickCount: 1,
        nowMs: 1160,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });
    expect(
      tracker.onMouseUp({
        id: 'outer-card',
        button: 'left',
        position: { x: 90, y: 90 },
        clickCount: 1,
        nowMs: 1161,
      }),
    ).toEqual({ shouldActivate: false, clickCount: 0 });
  });

  test('late native click 400 ms after release activation does not fire a second time', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'toggle-switch',
      button: 'left',
      position: { x: 40, y: 40 },
      clickCount: 1,
      nowMs: 1000,
    });
    expect(
      tracker.onMouseUp({
        id: 'toggle-switch',
        button: 'left',
        position: { x: 40, y: 40 },
        clickCount: 1,
        nowMs: 1020,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });

    // Action took 400 ms; late host click for the same gesture must still be suppressed.
    expect(tracker.onClick({ id: 'toggle-switch', clickCount: 1, nowMs: 1420 })).toEqual({
      shouldActivate: false,
      clickCount: 0,
    });
  });

  test('keyboard click right after a pointer click activates cleanly', () => {
    const tracker = createClickGestureTracker();

    tracker.onMouseDown({
      id: 'nav-btn',
      button: 'left',
      position: { x: 12, y: 12 },
      clickCount: 1,
      nowMs: 2000,
    });
    expect(
      tracker.onMouseUp({
        id: 'nav-btn',
        button: 'left',
        position: { x: 12, y: 12 },
        clickCount: 1,
        nowMs: 2010,
      }),
    ).toEqual({ shouldActivate: true, clickCount: 1 });

    // Key-down clears the pointer gesture even within the 1,000 ms late-click window.
    tracker.clear();
    expect(tracker.onClick({ id: 'nav-btn', clickCount: 1, nowMs: 2011 })).toEqual({
      shouldActivate: true,
      clickCount: 1,
    });
  });

  test('a cancelled press activates neither by its release nor by its late click', () => {
    const tracker = createClickGestureTracker();
    const at = { id: 'card', button: 'left', position: { x: 10, y: 10 }, clickCount: 1 };
    tracker.onMouseDown({ ...at, nowMs: 1000 });
    tracker.cancel(1100);
    // A drag may last long; it is cancelled again when it ends, and the click follows.
    tracker.cancel(9000);
    expect(tracker.onClick({ id: 'card', clickCount: 1, nowMs: 9010 }).shouldActivate).toBe(false);
    expect(tracker.onMouseUp({ ...at, nowMs: 9020 }).shouldActivate).toBe(false);

    tracker.onMouseDown({ ...at, nowMs: 9200 });
    expect(tracker.onMouseUp({ ...at, nowMs: 9240 }).shouldActivate).toBe(true);
  });

  test('a cancelled press that is held for long activates nothing once it is released', () => {
    const tracker = createClickGestureTracker();
    const at = { id: 'card', button: 'left', position: { x: 10, y: 10 }, clickCount: 2 };
    tracker.onMouseDown({ ...at, nowMs: 1000 });
    tracker.cancel(1000);
    expect(tracker.onMouseUp({ ...at, nowMs: 4000 }).shouldActivate).toBe(false);
    expect(tracker.onClick({ id: 'card', clickCount: 2, nowMs: 4010 }).shouldActivate).toBe(false);
  });
});
