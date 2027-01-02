/**
 * Brings in the Components screen, which lives in a file of its own, and stands in for it until it
 * is there. Also keeps the kit host of the parts that `main.js` itself draws outside Events: the
 * backdrop, the Data section, and the Retry button here.
 */

import type { ScrollHandle } from 'gpui-base';
import type { AsyncContext, Context, NativeElement, Task } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { ComponentsNeeds } from '../views/components/space.ts';
import {
  type ComponentsProblem,
  renderComponentsProblem,
  renderComponentsWaiting,
} from '../views/settings/sections/components-waiting.ts';
import { BUILD_MARK, type ComponentsFile, type ComponentsScreen } from './components-contract.ts';
import type { WholeWindow } from './whole-window.ts';

/** Reading the file stops the window for a moment, so the pressed tab is drawn first. */
const DRAWN_CHECK_MS = 8;
const DRAWN_CHECKS = 30;

export class ComponentsLoader {
  private readonly host: KitHost;
  private readonly tokens = simianSpaceTokens();
  private screen: ComponentsScreen | null = null;
  private problem: ComponentsProblem | null = null;
  private canRetry = false;
  private task: Task | null = null;
  /** Whether someone is on the Components screen now. */
  private shown = false;
  private drawn = false;
  private closed = false;

  private wholeWindow: WholeWindow | null = null;
  private readonly needs: ComponentsNeeds;
  private readonly read: () => Promise<ComponentsFile>;

  constructor(needs: ComponentsNeeds, read: () => Promise<ComponentsFile>) {
    this.needs = needs;
    this.host = createKitHost(needs.drawing, needs.onKeysGone);
    this.read = read;
  }

  init(wholeWindow: WholeWindow): void {
    this.wholeWindow = wholeWindow;
  }

  /** The Components screen opens: brings its file in, once until the mod loads again. */
  readonly enter = (): void => {
    this.shown = true;
    const cx = this.wholeWindow?.cx;
    if (!cx || this.screen !== null || this.task !== null) return;
    this.problem = null;
    this.canRetry = false;
    this.drawn = false;
    this.task = cx.spawn(async (task) => {
      await this.afterDrawing(task);
      // Whoever has left by now does not pay for the file; the next visit asks again.
      try {
        if (this.shown && !this.closed) await this.open();
      } finally {
        this.task = null;
        if (!this.closed) task.notify();
      }
    });
    cx.notify();
  };

  leave(): void {
    this.shown = false;
    this.clearFocus();
  }

  private async afterDrawing(cx: AsyncContext): Promise<void> {
    for (let check = 0; check < DRAWN_CHECKS && !this.drawn; check++) {
      await cx.sleep(DRAWN_CHECK_MS);
    }
    await cx.sleep(DRAWN_CHECK_MS);
  }

  private async open(): Promise<void> {
    try {
      const file = await this.read();
      if (this.closed) return;
      if (file.buildMark === BUILD_MARK) this.screen = file.openComponents(this.needs);
      else this.problem = 'other-build';
    } catch (error) {
      this.problem = 'unreadable';
      this.canRetry = !(await this.isFinal(error));
      // The screen says what to do; Herdr writes what a task throws, the cause, into its log.
      throw error;
    }
  }

  /**
   * Herdr looks again for a file that was missing or unreadable, but runs one only once per load of
   * the mod: a file that stopped with an error answers that same error until the mod reloads.
   */
  private isFinal(error: unknown): Promise<boolean> {
    return this.read().then(
      () => false,
      (again: unknown) => again === error,
    );
  }

  /** For the kit parts `main.js` draws itself. */
  renderContext(reducedMotion: boolean, canvasWidth?: number): KitRenderContext {
    return {
      host: this.host,
      tokens: this.tokens,
      skin: SIMIAN_SPACE_SKIN,
      reducedMotion,
      canvasWidth,
    };
  }

  renderCanvas(
    reducedMotion: boolean,
    canvasWidth: number,
    scroll: ScrollHandle | null,
  ): NativeElement {
    if (this.screen !== null) return this.screen.renderCanvas(reducedMotion, canvasWidth, scroll);
    this.drawn = true;
    this.host.beginTabOrderPass();
    if (this.problem === null) return renderComponentsWaiting();
    return renderComponentsProblem(
      this.renderContext(reducedMotion, canvasWidth),
      this.problem,
      this.canRetry ? this.enter : null,
    );
  }

  syncScroll(cx?: Context): boolean {
    return this.screen?.syncScroll(cx) ?? false;
  }

  hasFocus(): boolean {
    return this.host.hasFocusedPart() || this.screen?.hasFocus() === true;
  }

  leavesPageKeys(): boolean {
    return this.host.hasFocusedPart() || this.screen?.leavesPageKeys() === true;
  }

  hasActiveModal(): boolean {
    return this.screen?.hasActiveModal() ?? false;
  }

  handleEscape(cx: Context): boolean {
    return this.screen?.handleEscape(cx) ?? false;
  }

  clearFocus(): void {
    this.host.clearFocus();
    this.screen?.clearFocus();
  }

  focusBoundary(edge: 'first' | 'last', cx: Context): boolean {
    return (this.screen ?? this.host).focusBoundary(edge, cx);
  }

  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult {
    return (this.screen ?? this.host).moveFocus(direction, cx);
  }

  close(): void {
    this.closed = true;
    this.wholeWindow = null;
    this.task?.cancel();
    this.task = null;
    this.screen?.close();
    this.screen = null;
    this.host.dispose();
  }
}
