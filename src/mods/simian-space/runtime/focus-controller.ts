import type { InputState, VirtualListScrollHandle } from 'gpui-base';
import type { AsyncContext, Context, FocusHandle, KeyEvent } from 'gpui-kit';
import { closeModOverlay, openExternalUrl } from '../io/commands.ts';
import { isChecking } from '../io/herdr.ts';
import { type AboutOpenError, type AboutTargetId, aboutLinkById } from '../model/about.ts';
import { placesOf } from '../model/agent-places.ts';
import type { ActivationKeyToken } from '../model/focus/keys.ts';
import {
  activationKeyToken,
  isPageKey,
  keyToIntent,
  resolveEscapeLadder,
  SCOPED_KEY_BINDINGS,
} from '../model/focus/keys.ts';
import { buildFocusPath, focusTargetToNavAction } from '../model/focus/path.ts';
import {
  createInitialFocusState,
  reconcileFocus,
  reduceFocus,
  resolveVisibleFocusHint,
} from '../model/focus/reduce.ts';
import type {
  AgentAction,
  FocusAction,
  FocusEffect,
  FocusHintLine,
  FocusMemberId,
  FocusPath,
  FocusState,
  FocusStop,
  FocusStopId,
  FocusTarget,
} from '../model/focus/types.ts';
import { INSPECTOR_W } from '../model/geometry.ts';
import { drawnScan, shellModePresentation } from '../model/mode.ts';
import type { NavAction, NavState } from '../model/nav/state.ts';
import { cameraFields, canNavigateBack } from '../model/nav/state.ts';
import { scanGaps } from '../model/select/scan-gaps.ts';
import { activeFactory } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot, TopTab } from '../model/types.ts';
import type { AgentRosterView } from '../views/agents/roster-view.ts';
import { footerEvents } from '../views/shell/footer-events.ts';
import { computeCanvasBudget, MAP_RAIL_W } from '../views/shell/layout.ts';
import { bindKeysOnce } from './key-bindings.ts';

interface HostWindowFocusBridge {
  focus_next?: () => void;
  focus_prev?: () => void;
}

interface CanvasTabFocusBridge {
  readonly isActiveTab: () => boolean;
  readonly hasFocus: () => boolean;
  readonly hasActiveModal?: () => boolean;
  readonly handleEscape?: (cx: Context) => boolean;
  readonly clearFocus: () => void;
  readonly focusBoundary: (edge: 'first' | 'last', cx: Context) => boolean;
  readonly moveFocus: (
    direction: 'next' | 'prev',
    cx: Context,
  ) => 'moved' | 'leave-start' | 'leave-end' | 'none';
}

/** Parts of a page that a press gives the keyboard, but that need none of the page's own keys. */
interface PagePartFocus {
  readonly hasFocus: () => boolean;
  readonly clearFocus: () => void;
}

export interface FocusControllerDeps {
  agentsView?: AgentRosterView;
  /** The Universe draws its map, not its cards. */
  onMap?: () => boolean;
  getNav: () => NavState;
  setNav: (next: NavState) => void;
  getOverlayId: () => string | null;
  getViewport: () => { width: number; height: number };
  getActionNotice: () => string | null;
  clearActionNotice: () => void;
  currentData: () => { snapshot: SimianSpaceSnapshot; index: SnapshotIndex };
  getInputs: () => { laneSearch: InputState | null; boardUrl: InputState | null };
  getAgentsScrollHandle: () => VirtualListScrollHandle | null;
  /** Brings the tile of an agent into view, also when that agent is selected already. */
  revealTile?: (id: string) => void;
  dispatch: (action: NavAction, cx: Context) => void;
  onResetClickSuppression: () => void;
  openUrl?: (url: string, cx: Context) => { readonly error: string | null };
  onMinimap?: (key: string, cx: Context) => void;
  isSmallMapOpen?: () => boolean;
  /** Enter without a visible mark: opens what is chosen on the map, false when nothing is. */
  onEnterChosen?: (cx: Context) => boolean;
  onAgentAction?: (action: AgentAction, bodyId: string, cx: Context) => void;
  onShowActivity?: () => void;
  onToggleAgentUsage?: (cx: Context) => void;
  onRetrySaveAgentUsage?: (cx: Context) => void;
  hasAgentUsageSaveFailure?: () => boolean;
  onMeasureMemory?: (cx: Context) => void;
  onToggleLegend?: (cx: Context) => void;
  canvasFocus?: CanvasTabFocusBridge;
  pageParts?: readonly PagePartFocus[];
}

/** Now and then Herdr reports a held key as released and pressed again in the same moment. */
const FALSE_RELEASE_MS = 20;
/** A key that was held when the window came back repeats within this time. */
const HELD_KEY_SHOWS_MS = 5000;

/**
 * Coordinates keyboard focus ownership, key-repeat gating, Escape ladder progression,
 * and pointer/keyboard focus parity for the root Simian Space view.
 */
export class FocusController {
  private readonly deps: FocusControllerDeps;
  private state: FocusState = createInitialFocusState({ isOverlay: false, initialTab: 'universe' });
  private focusHandle: FocusHandle | null = null;
  private focusedInput: 'lane-search' | 'board-url' | null = null;
  private lastRootFocused = false;
  private pointerFocused = false;
  private aboutError: AboutOpenError | null = null;
  private lastHint: string | null = null;
  private readonly heldActivationKeys = new Set<ActivationKeyToken>();
  /** When Enter and Space were last released; `Infinity` while one is down. */
  private readonly keyReleasedAtMs = new Map<ActivationKeyToken, number>();
  /** Keys of a confirmation; the page below does not hear them until they go down again. */
  private readonly takenKeys = new Set<ActivationKeyToken>();
  /** Keys that may have gone down where the page could not hear it. */
  private readonly unsureKeys = new Set<ActivationKeyToken>();
  private lastAwayAtMs = 0;

  constructor(deps: FocusControllerDeps) {
    this.deps = deps;
  }

  init(cx: AsyncContext, options: { isOverlay: boolean; initialTab: TopTab }): void {
    this.state = createInitialFocusState(options);
    this.focusHandle = cx.focus_handle();
    this.heldActivationKeys.clear();
    this.pointerFocused = false;
    this.aboutError = null;
    this.noteAway();
    if (!isChecking()) {
      bindKeysOnce(globalThis, SCOPED_KEY_BINDINGS, cx);
      if (options.isOverlay) {
        this.focusHandle.focus();
      }
    }
    this.lastRootFocused = this.ownsKeyboardFocus();
  }

  close(): void {
    this.heldActivationKeys.clear();
    this.lastRootFocused = false;
    this.pointerFocused = false;
    this.aboutError = null;
    this.focusHandle?.release();
    this.focusHandle = null;
    this.focusedInput = null;
    this.lastHint = null;
  }

  getRootHandle(): FocusHandle | null {
    return this.focusHandle;
  }

  focusRoot(): void {
    this.focusHandle?.focus();
  }

  /**
   * Brings the keyboard back from a pressed part: the one way back after a press. It counts as the
   * press itself, so the page does not show the keyboard's mark.
   */
  takeKeysFromPress(): void {
    this.pointerFocused = true;
    this.focusHandle?.focus();
    this.lastRootFocused = this.ownsKeyboardFocus();
  }

  /** A pressed part of the page gives the keyboard back; false when none holds it. */
  takeFromPagePart(): boolean {
    const part = this.deps.pageParts?.find((parts) => parts.hasFocus());
    if (part === undefined) return false;
    part.clearFocus();
    this.takeKeysFromPress();
    return true;
  }

  /**
   * The part that had the keys is gone; an Enter that was meant for it does nothing. The mark of
   * the keyboard comes back only when the keys had come to the part by the keyboard.
   */
  recoverKeys(by: 'press' | 'keyboard'): void {
    if (by === 'press') this.takeKeysFromPress();
    else this.focusHandle?.focus();
    this.state = { ...this.state, displaced: true };
  }

  /** True while the page has the keys itself, and no part or text field of it. */
  hasKeys(): boolean {
    return this.focusHandle?.is_focused() === true;
  }

  /** True when a key may go down unheard. The page hears those of its search and address fields. */
  isAway(): boolean {
    return this.focusedInput === null && !this.hasKeys();
  }

  /**
   * True for an Enter or Space that goes down now, and not for one that is still held down. Takes
   * every key press of the page. Only the release ends it, however late the next repeat comes, and
   * also when the window or the page loses the keys meanwhile.
   */
  isNewActivation(event: KeyEvent): boolean {
    const token = activationKeyToken(event.key);
    if (token === null) return false;
    const sinceReleaseMs = Date.now() - (this.keyReleasedAtMs.get(token) ?? 0);
    this.keyReleasedAtMs.set(token, Number.POSITIVE_INFINITY);
    const isNew = event.is_held !== true && sinceReleaseMs >= FALSE_RELEASE_MS;
    if (isNew) this.takenKeys.delete(token);
    return isNew;
  }

  /** The keys are elsewhere now. An Enter that goes down there and is held looks new when it comes. */
  noteAway(): void {
    this.lastAwayAtMs = Date.now();
    this.unsureKeys.add('enter').add('space');
  }

  settleKeys(): void {
    if (Date.now() - this.lastAwayAtMs >= HELD_KEY_SHOWS_MS) this.unsureKeys.clear();
  }

  /** True until the page has heard the release of a key that may have gone down elsewhere. */
  isUnsureKey(event: KeyEvent): boolean {
    const token = activationKeyToken(event.key);
    return token !== null && this.unsureKeys.has(token);
  }

  takeKey(event: KeyEvent): void {
    const token = activationKeyToken(event.key);
    if (token !== null) this.takenKeys.add(token);
  }

  isTakenKey(event: KeyEvent): boolean {
    const token = activationKeyToken(event.key);
    return token !== null && this.takenKeys.has(token);
  }

  onInputFocus(kind: 'lane-search' | 'board-url'): void {
    this.focusedInput = kind;
    this.heldActivationKeys.clear();
  }

  onInputBlur(kind: 'lane-search' | 'board-url'): void {
    if (this.focusedInput === kind) this.focusedInput = null;
    this.heldActivationKeys.clear();
  }

  onPointerDown(): boolean {
    this.pointerFocused = true;
    this.heldActivationKeys.clear();
    const hidMark = this.state.visible;
    if (hidMark || this.state.displaced) {
      this.state = { ...this.state, visible: false, hintDismissedFor: null, displaced: false };
    }
    return hidMark;
  }

  adoptPointer(stopId: FocusStopId, memberId: FocusMemberId): void {
    const path = this.buildPath();
    this.state = reduceFocus(this.state, { type: 'pointer-adopt', stopId, memberId }, path).state;
  }

  focusedMemberId(): string | null {
    return this.state.visible ? this.state.activeMemberId : null;
  }

  getAboutError(): AboutOpenError | null {
    return this.aboutError;
  }

  clearAboutError(): void {
    this.aboutError = null;
  }

  openAboutLink(targetId: AboutTargetId, source: 'pointer' | 'keyboard', cx: Context): void {
    const link = aboutLinkById(targetId);
    if (source === 'pointer') {
      this.adoptPointer('settings:about-links', link.id);
    }
    const opener = this.deps.openUrl ?? openExternalUrl;
    try {
      const result = opener(link.url, cx);
      this.aboutError = result.error !== null ? { url: link.url, message: result.error } : null;
    } catch (err) {
      const message = err instanceof Error && err.message.length > 0 ? err.message : String(err);
      this.aboutError = { url: link.url, message };
    }
    cx.notify();
  }

  rememberedAgentId(): string | null {
    return this.state.rememberedByStop.get('canvas:agents-roster') ?? null;
  }

  focusedAgentId(): string | null {
    return this.state.visible && this.state.activeStopId === 'canvas:agents-roster'
      ? this.state.activeMemberId
      : null;
  }

  /**
   * The line of the last render with a mark keeps its place while the mark is away. A mouse press
   * takes the mark away, and a page that moved then would take the control from under the pointer
   * before the release.
   */
  hintLine(): FocusHintLine | null {
    return this.lastHint === null ? null : { text: this.lastHint, shown: this.state.visible };
  }

  /** What a key closed is gone on purpose: the next key acts on what the mark is on now. */
  settle(): void {
    this.state = reconcileFocus(this.state, this.buildPath());
  }

  /** Another screen moves everything anyway, and the click that opened it has been handled. */
  leaveScreen(): void {
    this.lastHint = null;
  }

  buildPath(precomputed?: {
    snapshot: SimianSpaceSnapshot;
    index: SnapshotIndex;
    currentFactory: ReturnType<typeof activeFactory>;
    modePresentation: ReturnType<typeof shellModePresentation>;
    budget: ReturnType<typeof computeCanvasBudget>;
  }): FocusPath {
    const nav = this.deps.getNav();
    const cam = cameraFields(nav.camera);
    const inspectorOpen = nav.selection.kind !== 'none';
    const { snapshot, index } = precomputed ?? this.deps.currentData();
    const currentFactory = precomputed
      ? precomputed.currentFactory
      : activeFactory(snapshot, index, cam.factoryId);
    const budget =
      precomputed?.budget ??
      computeCanvasBudget(
        this.deps.getViewport().width,
        this.deps.getViewport().height,
        inspectorOpen,
        INSPECTOR_W,
      );
    const place = this.deps.onMap?.() ? 'map' : cam.scale;
    const modePresentation =
      precomputed?.modePresentation ?? shellModePresentation(snapshot.mode, place);
    const gaps = scanGaps(snapshot, index, place, cam.systemId);
    return buildFocusPath({
      agentsView: this.deps.agentsView,
      nowMs: Date.now(),
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: drawnScan(modePresentation, nav.scan, gaps),
      scanGaps: gaps,
      chosenScan: nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      inspectedMoonId: nav.inspectedMoon?.id,
      factoryId: currentFactory?.id ?? null,
      settingsSection: cam.settingsSection,
      canGoBack: canNavigateBack(nav),
      isOverlay: this.deps.getOverlayId() !== null,
      narrowWindow: budget.narrowWindow,
      inspectorOpen,
      replayEventId: nav.replayEventId,
      actionNotice: this.deps.getActionNotice(),
      modePresentation,
      footerEvents: footerEvents({
        index,
        replayEventId: nav.replayEventId,
        modePresentation,
        windowWidth: budget.windowWidth,
      }).events,
      railWidth: budget.railWidth,
      compactMap: budget.railWidth === MAP_RAIL_W,
      smallMapOpen: this.deps.isSmallMapOpen?.() === true,
      canvasWidth: budget.canvasWidth,
      canvasHeight: budget.canvasHeight,
      agentUsageSaveFailed: this.deps.hasAgentUsageSaveFailure?.() === true,
    });
  }

  /**
   * Detects focus gain and focus loss on the root handle since `gpui-kit`
   * declares no `on_focus`/`on_blur` listener on `FocusHandle` or `View`.
   */
  syncOwnership(cx: Context): boolean {
    const { changed, effect } = this.reconcileRootFocusChange(
      () => this.buildPath(),
      cameraFields(this.deps.getNav().camera).tab,
    );
    if (!changed) return false;
    if (effect !== null) {
      this.applyEffect(effect, cx);
    }
    cx.notify();
    return true;
  }

  syncForRender(focusPath: FocusPath, defaultTab: TopTab): void {
    this.reconcileRootFocusChange(() => focusPath, defaultTab);
    // What a key does itself is reconciled right there, so here the mark moves only by chance.
    const { visible, activeMemberId, displaced } = this.state;
    const state = reconcileFocus(this.state, focusPath);
    const moved = visible && activeMemberId !== null && state.activeMemberId !== activeMemberId;
    this.state = moved || displaced ? { ...state, displaced: true } : state;
    if (this.state.visible) this.lastHint = resolveVisibleFocusHint(this.state, focusPath);
  }

  activateTarget(
    target: FocusTarget,
    source: 'pointer' | 'keyboard',
    cx: Context,
    pointerAdopt?: { readonly stopId: FocusStopId; readonly memberId: FocusMemberId },
  ): void {
    if (source === 'pointer') {
      if (this.deps.canvasFocus?.hasFocus() === true) {
        this.deps.canvasFocus.clearFocus();
        this.takeKeysFromPress();
      }
      if (pointerAdopt !== undefined) {
        this.adoptPointer(pointerAdopt.stopId, pointerAdopt.memberId);
      }
    }
    if (target.kind === 'guide-agents' && this.deps.agentsView) {
      const view = this.deps.agentsView;
      view.layout = 'list';
      if (target.view === 'turns') view.range = '24h';
      view.activate(
        target.view === 'context' ? 'full' : target.view === 'turns' ? 'turns' : 'priority',
        this.deps.getAgentsScrollHandle(),
      );
      if (target.view === 'turns') view.descending = true;
    }
    if (target.kind === 'events-activity') this.deps.onShowActivity?.();
    if (target.kind === 'minimap') {
      this.deps.onMinimap?.(target.key, cx);
      this.settle();
      return;
    }
    if (target.kind === 'agent-action') {
      this.deps.onAgentAction?.(target.action, target.bodyId, cx);
      return;
    }
    if (target.kind === 'agents-control') {
      this.deps.agentsView?.activate(target.control, this.deps.getAgentsScrollHandle());
      cx.notify();
      return;
    }
    if (target.kind === 'needs-you' && this.showNextNeed(cx)) return;
    if (target.kind === 'close-overlay') {
      closeModOverlay(this.deps.getOverlayId());
      return;
    }
    if (target.kind === 'notice-dismiss') {
      if (this.deps.getActionNotice() !== null) {
        this.deps.clearActionNotice();
        this.state = reconcileFocus(this.state, this.buildPath());
        cx.notify();
      }
      return;
    }
    if (target.kind === 'about-open-link') {
      this.openAboutLink(target.targetId, source, cx);
      return;
    }
    if (target.kind === 'toggle-agent-usage') {
      this.deps.onToggleAgentUsage?.(cx);
      return;
    }
    if (target.kind === 'retry-save-agent-usage') {
      this.deps.onRetrySaveAgentUsage?.(cx);
      return;
    }
    if (target.kind === 'legend') {
      this.deps.onToggleLegend?.(cx);
      return;
    }
    if (target.kind === 'measure-script-memory') {
      this.deps.onMeasureMemory?.(cx);
      return;
    }
    const navAction = focusTargetToNavAction(target);
    if (navAction !== null) {
      this.deps.dispatch(navAction, cx);
      if (navAction.type === 'switch-tab') {
        this.state = reduceFocus(
          this.state,
          { type: 'sync-tab', tab: navAction.tab },
          this.buildPath(),
        ).state;
      } else if (navAction.type === 'select-settings-section') {
        this.state = reduceFocus(
          this.state,
          { type: 'sync-tab', tab: 'settings' },
          this.buildPath(),
        ).state;
      }
    }
  }

  /** On Agents, goes to the next agent that needs a person; false when there is none to show. */
  private showNextNeed(cx: Context): boolean {
    const { camera, selection } = this.deps.getNav();
    const view = this.deps.agentsView;
    if (camera.tab !== 'agents' || !view) return false;
    const { index } = this.deps.currentData();
    const id = view.nextNeed(index, selection.kind === 'body' ? selection.bodyId : null);
    if (id === null) return false;
    view.followSelection();
    this.deps.dispatch({ type: 'select-body', bodyId: id }, cx);
    this.deps
      .getAgentsScrollHandle()
      ?.scroll_to_item(placesOf(index).findIndex((place) => place.id === id));
    this.deps.revealTile?.(id);
    cx.notify();
    return true;
  }

  handleTabAction(direction: 'next' | 'prev', cx: Context): void {
    if (this.deps.agentsView?.sortCursor) {
      this.deps.agentsView.sortCursor = null;
      cx.notify();
    }
    const canvasFocus = this.deps.canvasFocus;
    const canvasActive = canvasFocus?.isActiveTab() === true;

    if (
      canvasActive &&
      (canvasFocus?.hasFocus() === true || canvasFocus?.hasActiveModal?.() === true)
    ) {
      this.deps.onResetClickSuppression();
      this.heldActivationKeys.clear();
      const step = canvasFocus.moveFocus(direction, cx);
      if (step === 'moved') {
        if (this.state.visible) {
          this.state = { ...this.state, visible: false, hintDismissedFor: null };
        }
        this.lastRootFocused = this.ownsKeyboardFocus();
        this.pointerFocused = false;
        cx.stop_propagation();
        cx.notify();
        return;
      }
      if (step === 'leave-start' || step === 'leave-end') {
        this.focusHandle?.focus();
        this.lastRootFocused = true;
        this.pointerFocused = false;
        const path = this.buildPath();
        const neighbor = resolveCanvasNeighborStop(
          path,
          step === 'leave-start' ? 'before' : 'after',
        );
        if (neighbor !== null) {
          this.state = reduceFocus(
            this.state,
            { type: 'focus-stop', stopId: neighbor.id },
            path,
          ).state;
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (!path.wrapAtEnds) {
          this.state = { ...this.state, visible: false, hintDismissedFor: null };
          this.applyEffect({ kind: 'leave-host', direction }, cx);
          cx.stop_propagation();
          cx.notify();
          return;
        }
        const defaultTab = cameraFields(this.deps.getNav().camera).tab;
        this.performAction(
          { type: direction === 'next' ? 'tab-next' : 'tab-prev', defaultTab },
          path,
          cx,
        );
        return;
      }
    }

    if (!(this.takeFromPagePart() || this.ownsKeyboardFocus())) return;
    this.lastRootFocused = true;
    this.pointerFocused = false;
    this.deps.onResetClickSuppression();
    if (this.focusedInput !== null) {
      const inputs = this.deps.getInputs();
      inputs.laneSearch?.blur();
      inputs.boardUrl?.blur();
      this.focusedInput = null;
      this.focusHandle?.focus();
    }
    const path = this.buildPath();
    if (canvasActive && canvasFocus !== undefined && this.state.activeStopId !== null) {
      const preStop = resolveCanvasNeighborStop(path, 'before');
      const postStop = resolveCanvasNeighborStop(path, 'after');
      const enterFirst =
        direction === 'next' && preStop !== null && this.state.activeStopId === preStop.id;
      const enterLast =
        direction === 'prev' && postStop !== null && this.state.activeStopId === postStop.id;
      if (
        (enterFirst && canvasFocus.focusBoundary('first', cx)) ||
        (enterLast && canvasFocus.focusBoundary('last', cx))
      ) {
        this.heldActivationKeys.clear();
        this.state = { ...this.state, visible: false, hintDismissedFor: null };
        this.lastRootFocused = this.ownsKeyboardFocus();
        cx.stop_propagation();
        cx.notify();
        return;
      }
    }
    const defaultTab = cameraFields(this.deps.getNav().camera).tab;
    this.performAction(
      { type: direction === 'next' ? 'tab-next' : 'tab-prev', defaultTab },
      path,
      cx,
    );
  }

  handleEscapeAction(cx: Context): void {
    if (this.deps.agentsView?.sortCursor) {
      this.deps.agentsView.sortCursor = null;
      cx.notify();
      return;
    }
    const canvasFocus = this.deps.canvasFocus;
    if (canvasFocus?.isActiveTab() === true) {
      if (canvasFocus.handleEscape?.(cx) === true) {
        this.deps.onResetClickSuppression();
        cx.stop_propagation();
        cx.notify();
        return;
      }
    }
    const fromPart = this.takeFromPagePart();
    if (!(fromPart || this.ownsKeyboardFocus())) return;
    this.deps.onResetClickSuppression();
    this.performEscape(!fromPart && this.isTextFieldFocused(), cx);
  }

  handleKeyUp(event: KeyEvent): void {
    const token = activationKeyToken(event.key);
    if (token !== null) {
      this.heldActivationKeys.delete(token);
      this.keyReleasedAtMs.set(token, Date.now());
      this.unsureKeys.delete(token);
    }
  }

  handleKeyDown(event: KeyEvent, cx: Context): void {
    this.deps.onResetClickSuppression();
    const nav = this.deps.getNav();
    const fromPart = isPageKey(event.key) && this.takeFromPagePart();
    const textFieldFocused = !fromPart && this.isTextFieldFocused();
    if (!textFieldFocused) {
      this.lastRootFocused = true;
      this.pointerFocused = false;
    }
    if (
      nav.camera.tab === 'agents' &&
      !textFieldFocused &&
      this.deps.agentsView?.sortKey(event.key, this.deps.getAgentsScrollHandle())
    ) {
      cx.stop_propagation();
      cx.notify();
      return;
    }
    const intent = keyToIntent(event.key, event.is_held === true, {
      textFieldFocused,
      canGoBack: canNavigateBack(nav),
      activeTab: cameraFields(nav.camera).tab,
      heldActivationKeys: this.heldActivationKeys,
    });
    switch (intent.kind) {
      case 'none':
        return;
      case 'consume':
        cx.stop_propagation();
        return;
      case 'escape-ladder':
        this.performEscape(textFieldFocused, cx);
        return;
      case 'focus-action':
        if (intent.activationKey !== undefined) {
          this.heldActivationKeys.add(intent.activationKey);
        }
        if (
          intent.activationKey === 'enter' &&
          !this.state.visible &&
          !this.state.displaced &&
          this.deps.onEnterChosen?.(cx) === true
        ) {
          cx.stop_propagation();
          return;
        }
        this.performAction(intent.action, this.buildPath(), cx);
        return;
      case 'back':
        this.deps.dispatch({ type: 'back' }, cx);
        this.state = reconcileFocus(this.state, this.buildPath());
        cx.stop_propagation();
        return;
      case 'shortcut':
        this.activateTarget(intent.target, 'keyboard', cx);
        this.state = reconcileFocus(this.state, this.buildPath());
        cx.stop_propagation();
        return;
    }
  }

  private reconcileRootFocusChange(
    resolvePath: () => FocusPath,
    defaultTab: TopTab,
  ): { changed: boolean; effect: FocusEffect | null } {
    const rootFocused = this.ownsKeyboardFocus();
    if (rootFocused === this.lastRootFocused) {
      return { changed: false, effect: null };
    }
    this.lastRootFocused = rootFocused;
    if (!rootFocused) {
      this.pointerFocused = false;
      this.heldActivationKeys.clear();
      if (this.state.visible) {
        this.state = { ...this.state, visible: false, hintDismissedFor: null };
        return { changed: true, effect: null };
      }
      return { changed: false, effect: null };
    }
    if (this.pointerFocused) {
      this.pointerFocused = false;
      return { changed: false, effect: null };
    }
    if (!this.state.visible) {
      const { state, effect } = reduceFocus(
        this.state,
        { type: 'enter-keyboard', defaultTab },
        resolvePath(),
      );
      this.state = state;
      return { changed: true, effect };
    }
    return { changed: false, effect: null };
  }

  private isTextFieldFocused(): boolean {
    return this.focusedInput !== null || !this.focusHandle?.is_focused();
  }

  private ownsKeyboardFocus(): boolean {
    return this.focusedInput !== null || this.focusHandle?.is_focused() === true;
  }

  private applyEffect(effect: FocusEffect, cx: Context): void {
    if (effect.kind === 'none') return;
    if (effect.kind === 'reveal') {
      if (effect.stopId === 'canvas:agents-roster') {
        this.deps.getAgentsScrollHandle()?.scroll_to_item(effect.scrollIndex);
      }
      return;
    }
    if (effect.kind === 'leave-host') {
      this.heldActivationKeys.clear();
      this.pointerFocused = false;
      const win = hostWindowBridge();
      if (effect.direction === 'next') {
        win?.focus_next?.();
      } else {
        win?.focus_prev?.();
      }
      return;
    }
    if (effect.kind === 'activate') {
      this.activateTarget(effect.target, 'keyboard', cx);
    }
  }

  private performAction(action: FocusAction, path: FocusPath, cx: Context): void {
    const prevFocus = this.state;
    const { state, effect } = reduceFocus(prevFocus, action, path);
    this.state = state;
    if (effect.kind !== 'none') {
      this.applyEffect(effect, cx);
      if (effect.kind === 'activate') this.state = reconcileFocus(this.state, this.buildPath());
      cx.stop_propagation();
      if (effect.kind !== 'activate' || state !== prevFocus) {
        cx.notify();
      }
      return;
    }
    if (action.type !== 'activate' || state !== prevFocus) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  private performEscape(textFieldFocused: boolean, cx: Context): void {
    const canvasFocus = this.deps.canvasFocus;
    if (canvasFocus?.isActiveTab() === true) {
      if (canvasFocus.handleEscape?.(cx) === true) {
        cx.stop_propagation();
        cx.notify();
        return;
      }
    }
    const path = textFieldFocused ? null : this.buildPath();
    const step = resolveEscapeLadder({
      textFieldFocused,
      hasVisibleHint: path !== null && resolveVisibleFocusHint(this.state, path) !== null,
      isOverlay: this.deps.getOverlayId() !== null,
      nav: this.deps.getNav(),
    });
    switch (step.kind) {
      case 'none':
      case 'close-about':
        return;
      case 'blur-input': {
        const inputs = this.deps.getInputs();
        inputs.laneSearch?.blur();
        inputs.boardUrl?.blur();
        this.focusedInput = null;
        this.focusHandle?.focus();
        cx.stop_propagation();
        cx.notify();
        return;
      }
      case 'dismiss-hint':
        if (path !== null) {
          this.state = reduceFocus(this.state, { type: 'escape-hint' }, path).state;
        }
        cx.stop_propagation();
        cx.notify();
        return;
      case 'nav-escape':
        this.deps.setNav(step.nextState);
        this.state = reconcileFocus(this.state, this.buildPath());
        cx.stop_propagation();
        cx.notify();
        return;
      case 'close-overlay':
        cx.stop_propagation();
        closeModOverlay(this.deps.getOverlayId());
        return;
    }
  }
}

const POST_CANVAS_STOP_IDS: ReadonlySet<FocusStopId> = new Set<FocusStopId>([
  'shell:notice',
  'shell:return-to-live',
  'shell:footer-events',
  'shell:motion',
  'shell:about',
]);

function resolveCanvasNeighborStop(path: FocusPath, side: 'before' | 'after'): FocusStop | null {
  if (path.scope !== 'shell') return null;
  if (side === 'before') {
    for (let i = path.stops.length - 1; i >= 0; i -= 1) {
      const stop = path.stops[i];
      if (stop !== undefined && stop.members.length > 0 && !POST_CANVAS_STOP_IDS.has(stop.id)) {
        return stop;
      }
    }
    return null;
  }
  for (const stop of path.stops) {
    if (stop.members.length > 0 && POST_CANVAS_STOP_IDS.has(stop.id)) {
      return stop;
    }
  }
  return null;
}

function hostWindowBridge(): HostWindowFocusBridge | undefined {
  return (globalThis as { window?: HostWindowFocusBridge }).window;
}
