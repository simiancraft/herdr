/**
 * Keeps the Events screen between drawings: which view is open, the kit's focus and hover, and
 * the place in the list. Kit callbacks carry no context, so it holds the one from `init`.
 */

import { ScrollHandle } from 'gpui-base';
import type { Context, Task } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { RetainedPictures } from '../../../lib/simian-herdr-ui/adapter/retained-pictures.ts';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { ActivityView } from '../model/activity/types.ts';
import type { Steps } from '../model/steps.ts';
import { CLEAR_BUTTON_ID, EventsScreenState } from '../views/events/activity/screen-state.ts';
import { runInSlices } from './slices.ts';
import type { WholeWindow } from './whole-window.ts';

/** The rows near the screen are chosen anew each time the page moved this far. */
const SCROLL_STEP_PX = 120;
/** When the place is read again after a move: after the next layout, and once more. */
const SCROLL_SETTLE_MS = [16, 80];
/** The button beside the entries that chosen evidence brings into view. */
const CLEAR_ADDRESS = `${CLEAR_BUTTON_ID}:root`;

export class ActivityController {
  readonly state = new EventsScreenState();
  readonly pictures = new RetainedPictures(() => this.settlePictures());
  readonly stills = new RetainedPictures(() => this.settlePictures());
  scroll: ScrollHandle | null = null;
  /** Where the page stood when the rows were last chosen. */
  scrollTop = 0;
  private settling: Task | null = null;
  private catchingUp: Task | null = null;
  private isSettlingPictures = false;
  private readonly host: KitHost = createKitHost();
  private readonly tokens = simianSpaceTokens();
  private wholeWindow: WholeWindow | null = null;
  private onFocusLost: (by: 'press' | 'keyboard') => void = () => {};
  private drawings = 0;
  /** The part that had the keys when it was last looked at. */
  private lastFocused: string | null = null;
  /** The part Tab brought the keys to. */
  private reached: string | null = null;
  /** A focused part that was not among the drawn ones, and how many drawings there were then. */
  private missing: { readonly address: string; readonly drawings: number } | null = null;

  /** `onFocusLost` gives the keys back to the window; `by` says how they had come here. */
  init(wholeWindow: WholeWindow, onFocusLost: (by: 'press' | 'keyboard') => void): void {
    this.wholeWindow = wholeWindow;
    this.onFocusLost = onFocusLost;
    this.scroll ??= ScrollHandle.new();
  }

  renderContext(reducedMotion: boolean, canvasWidth: number): KitRenderContext {
    const { host, tokens } = this;
    this.drawings += 1;
    return { host, tokens, skin: SIMIAN_SPACE_SKIN, reducedMotion, canvasWidth };
  }

  /** Does the work of a view before it is drawn; run it in a task. */
  *prepare(view: ActivityView): Steps<void> {
    const cx = this.wholeWindow?.cx;
    if (cx) yield* this.state.prepare(view, cx);
  }

  /** Runs what a press asks for, with the window's context. */
  readonly act = (run: (cx: Context) => void): void => {
    const cx = this.wholeWindow?.cx;
    if (cx) run(cx);
  };

  /** Draws again after a choice, once the work for it is done beside the drawing. */
  readonly refresh = (): void =>
    this.act((cx) => {
      const steps = this.state.hold(cx);
      if (steps !== null) this.catchUp(steps, cx);
      cx.notify();
      this.onScrollActivity(cx);
    });

  /** Between two renders, while Events is on screen. */
  watch(cx: Pick<Context, 'notify'>): void {
    this.syncScroll(cx);
    this.pictures.look(cx);
    this.stills.look(cx);
  }

  /** Reads where the page stands, and draws again when other rows came near the screen. */
  syncScroll(cx: Pick<Context, 'notify'>): void {
    this.keepKeys(cx);
    const top = this.scroll?.offset().y ?? 0;
    if (Math.abs(top - this.scrollTop) < SCROLL_STEP_PX) return;
    this.scrollTop = top;
    cx.notify();
  }

  /** The handle shows a move only after the next layout, so it is read once more then. */
  readonly onScrollActivity = (cx: Context): void => {
    this.syncScroll(cx);
    this.settling?.cancel();
    this.settling = cx.spawn(async (task) => {
      for (const waitMs of SCROLL_SETTLE_MS) {
        await task.sleep(waitMs);
        this.syncScroll(task);
      }
    });
  };

  hasFocus(): boolean {
    return this.host.hasFocusedPart();
  }

  hasActiveModal(): boolean {
    return this.host.hasActiveModalLayer();
  }

  /** Escape first ends a reading in the lanes, then takes the shown evidence away. */
  handleEscape(cx: Context): boolean {
    if (this.host.handleEscape(cx)) return true;
    if (!this.state.clearEvidence()) return false;
    this.refresh();
    return true;
  }

  /** Called when the user leaves Events; nothing old may be drawn on coming back. */
  clearFocus(): void {
    this.state.release();
    this.lastFocused = null;
    this.reached = null;
    this.host.clearFocus();
  }

  focusBoundary(edge: 'first' | 'last', cx: Context): boolean {
    const found = this.host.focusBoundary(edge, cx);
    this.reached = this.host.focusedPartAddress();
    return found;
  }

  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult {
    const result = this.host.moveFocus(direction, cx);
    this.reached = this.host.focusedPartAddress();
    this.onScrollActivity(cx);
    return result;
  }

  close(): void {
    this.settling?.cancel();
    this.settling = null;
    this.catchingUp?.cancel();
    this.catchingUp = null;
    this.pictures.close();
    this.stills.close();
    this.scroll?.release();
    this.scroll = null;
    this.wholeWindow = null;
    this.host.dispose();
  }

  // A focused part that scrolled out of the drawing would take the keys with it. A part that
  // got the focus a moment ago is not drawn yet, so it counts as gone only after a new drawing.
  // Chosen evidence is what scrolls the pressed part away; the focus follows it to its entries.
  private keepKeys(cx: Pick<Context, 'notify'>): void {
    const { host, missing } = this;
    const focused = host.focusedPartAddress();
    const stops = host.activeTabStopAddresses();
    // The app takes the focus from a part that is no longer drawn, and then none is reported.
    const address = focused ?? this.lastFocused;
    if (address === null || stops.includes(address)) {
      // Left while it was drawn, so the user went elsewhere; the host would report it again.
      if (focused === null && address !== null) host.clearFocus();
      this.lastFocused = focused;
      this.missing = null;
      return;
    }
    this.lastFocused = address;
    if (missing?.address !== address) {
      this.missing = { address, drawings: this.drawings };
      cx.notify();
      return;
    }
    if (this.drawings === missing.drawings) return;
    this.missing = null;
    if (this.wholeWindow !== null && address !== CLEAR_ADDRESS && stops.includes(CLEAR_ADDRESS)) {
      this.lastFocused = CLEAR_ADDRESS;
      if (this.reached === address) this.reached = CLEAR_ADDRESS;
      host.focusPart(CLEAR_ADDRESS, this.wholeWindow.cx ?? undefined);
      cx.notify();
      return;
    }
    const by = this.reached === address ? 'keyboard' : 'press';
    this.lastFocused = null;
    this.reached = null;
    host.clearFocus();
    this.onFocusLost(by);
  }

  // The choice may have moved the page or changed its length, so the place is read again.
  private catchUp(steps: Steps<void>, cx: Context): void {
    this.catchingUp?.cancel();
    this.catchingUp = cx.spawn(async (task) => {
      await runInSlices(steps, task, () => true);
      this.state.release();
      task.notify();
      this.onScrollActivity(task);
      await runInSlices(this.state.prepareOtherSize(task), task, () => true);
    });
  }

  // Asked for while drawing; the host makes views only afterwards.
  private settlePictures(): void {
    const cx = this.wholeWindow?.cx;
    if (!cx || this.isSettlingPictures) return;
    this.isSettlingPictures = true;
    cx.spawn(async (task) => {
      await task.sleep(0);
      this.isSettlingPictures = false;
      this.pictures.settle(task);
      this.stills.settle(task);
    });
  }
}
