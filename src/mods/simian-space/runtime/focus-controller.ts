import type { InputState, VirtualListScrollHandle } from 'gpui-base';
import type { AsyncContext, Context, FocusHandle, KeyEvent } from 'gpui-kit';
import { closeModOverlay, openExternalUrl } from '../io/commands.ts';
import type { FactoryLoader } from '../io/factory-loader.ts';
import { isChecking } from '../io/herdr.ts';
import {
  ABOUT_CLOSE_ID,
  ABOUT_TRIGGER_ID,
  type AboutOpenError,
  type AboutTargetId,
  aboutLinkById,
  canOpenAbout,
} from '../model/about.ts';
import type { ActivationKeyToken } from '../model/focus/keys.ts';
import {
  activationKeyToken,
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
  FocusAction,
  FocusEffect,
  FocusMemberId,
  FocusPath,
  FocusState,
  FocusStop,
  FocusStopId,
  FocusTarget,
} from '../model/focus/types.ts';
import { INSPECTOR_W } from '../model/geometry.ts';
import { shellModePresentation } from '../model/mode.ts';
import type { NavAction, NavState } from '../model/nav/state.ts';
import { cameraFields, canNavigateBack } from '../model/nav/state.ts';
import { activeFactory } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot, TopTab } from '../model/types.ts';
import type { AgentRosterView } from '../views/agents/roster-view.ts';
import { computeCanvasBudget } from '../views/shell/layout.ts';

const KEYS_BOUND_SESSION_KEY = 'simian-space:keys-bound:v1';
const KEYS_BOUND_SESSION_VALUE = 'bound';

let moduleKeysBound = false;

interface HostWindowFocusBridge {
  sessionStorage?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
  };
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

export interface FocusControllerDeps {
  agentsView?: AgentRosterView;
  getNav: () => NavState;
  setNav: (next: NavState) => void;
  getOverlayId: () => string | null;
  getViewport: () => { width: number; height: number };
  getActionNotice: () => string | null;
  clearActionNotice: () => void;
  getFactoryLoader: () => FactoryLoader;
  currentData: () => { snapshot: SimianSpaceSnapshot; index: SnapshotIndex };
  getInputs: () => { laneSearch: InputState | null; boardUrl: InputState | null };
  getAgentsScrollHandle: () => VirtualListScrollHandle | null;
  dispatch: (action: NavAction, cx: Context) => void;
  onResetClickSuppression: () => void;
  openUrl?: (url: string, cx: Context) => { readonly error: string | null };
  canvasFocus?: CanvasTabFocusBridge;
}

/**
 * Coordinates keyboard focus ownership, key-repeat gating, Escape ladder progression,
 * and pointer/keyboard focus parity for the root Simian Space view.
 */
export class FocusController {
  private readonly deps: FocusControllerDeps;
  private state: FocusState = createInitialFocusState({ isOverlay: false, initialTab: 'universe' });
  private focusHandle: FocusHandle | null = null;
  private modalFocusHandle: FocusHandle | null = null;
  private focusedInput: 'lane-search' | 'board-url' | null = null;
  private lastRootFocused = false;
  private pointerFocused = false;
  private aboutOpen = false;
  private aboutError: AboutOpenError | null = null;
  private readonly heldActivationKeys = new Set<ActivationKeyToken>();

  constructor(deps: FocusControllerDeps) {
    this.deps = deps;
  }

  init(cx: AsyncContext, options: { isOverlay: boolean; initialTab: TopTab }): void {
    this.state = createInitialFocusState(options);
    this.focusHandle = cx.focus_handle();
    this.modalFocusHandle = cx.focus_handle();
    this.heldActivationKeys.clear();
    this.pointerFocused = false;
    this.aboutOpen = false;
    this.aboutError = null;
    if (!isChecking()) {
      ensureScopedKeyBindings(cx);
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
    this.aboutOpen = false;
    this.aboutError = null;
    this.focusHandle?.release();
    this.focusHandle = null;
    this.modalFocusHandle?.release();
    this.modalFocusHandle = null;
    this.focusedInput = null;
  }

  getRootHandle(): FocusHandle | null {
    return this.focusHandle;
  }

  focusRoot(): void {
    this.focusHandle?.focus();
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
    if (hidMark) {
      this.state = { ...this.state, visible: false, hintDismissedFor: null };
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

  isAboutOpen(): boolean {
    return this.aboutOpen;
  }

  getAboutError(): AboutOpenError | null {
    return this.aboutError;
  }

  closeAboutSilently(): void {
    if (!this.aboutOpen) return;
    this.aboutOpen = false;
    this.aboutError = null;
    this.state = reduceFocus(
      this.state,
      { type: 'exit-modal', visible: false },
      this.buildPath(),
    ).state;
  }

  openAbout(cx: Context): void {
    if (this.aboutOpen) return;
    const nav = this.deps.getNav();
    const cam = cameraFields(nav.camera);
    const loader = this.deps.getFactoryLoader().snapshot();
    const editingBoardConfig =
      !nav.demoMode &&
      (loader.editingConfig ||
        (cam.tab === 'factories' && loader.loadState?.kind === 'never-loaded'));
    if (!canOpenAbout({ editingBoardConfig })) return;
    this.aboutOpen = true;
    this.aboutError = null;
    this.heldActivationKeys.clear();
    this.deps.canvasFocus?.clearFocus();
    this.focusHandle?.focus();
    this.lastRootFocused = this.ownsKeyboardFocus();
    this.pointerFocused = false;
    this.state = reduceFocus(
      this.state,
      {
        type: 'enter-modal',
        invoker: { stopId: 'shell:about', memberId: ABOUT_TRIGGER_ID },
        initialStopId: 'about:close',
        initialMemberId: ABOUT_CLOSE_ID,
        visible: true,
      },
      this.buildPath(),
    ).state;
    cx.notify();
  }

  closeAbout(source: 'pointer' | 'keyboard', cx: Context): void {
    if (!this.aboutOpen) return;
    this.aboutOpen = false;
    this.aboutError = null;
    this.heldActivationKeys.clear();
    this.state = reduceFocus(
      this.state,
      { type: 'exit-modal', visible: source === 'keyboard' },
      this.buildPath(),
    ).state;
    cx.notify();
  }

  openAboutLink(targetId: AboutTargetId, source: 'pointer' | 'keyboard', cx: Context): void {
    const link = aboutLinkById(targetId);
    if (source === 'pointer') {
      const stopId = ABOUT_TARGET_STOP[targetId];
      this.adoptPointer(stopId, link.id);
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

  resolveHint(focusPath: FocusPath): string | null {
    if (this.aboutOpen) return null;
    return resolveVisibleFocusHint(this.state, focusPath);
  }

  buildPath(precomputed?: {
    snapshot: SimianSpaceSnapshot;
    index: SnapshotIndex;
    currentFactory: ReturnType<typeof activeFactory>;
    loader: ReturnType<FactoryLoader['snapshot']>;
    modePresentation: ReturnType<typeof shellModePresentation>;
    budget: ReturnType<typeof computeCanvasBudget>;
  }): FocusPath {
    const nav = this.deps.getNav();
    const cam = cameraFields(nav.camera);
    const inspectorOpen = nav.selection.kind !== 'none';
    const loader = precomputed?.loader ?? this.deps.getFactoryLoader().snapshot();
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
    const modePresentation = precomputed?.modePresentation ?? shellModePresentation(snapshot.mode);
    return buildFocusPath({
      agentsView: this.deps.agentsView,
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(nav),
      isOverlay: this.deps.getOverlayId() !== null,
      narrowWindow: budget.narrowWindow,
      inspectorOpen,
      factoryBoardConfigured:
        nav.demoMode || loader.boardConfig !== null || currentFactory !== null,
      replayEventId: nav.replayEventId,
      actionNotice: this.deps.getActionNotice(),
      modePresentation,
      railWidth: budget.railWidth,
      canvasWidth: budget.canvasWidth,
      canvasHeight: budget.canvasHeight,
      aboutOpen: this.aboutOpen,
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
    this.state = reconcileFocus(this.state, focusPath);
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
        this.pointerFocused = true;
        this.focusHandle?.focus();
        this.lastRootFocused = this.ownsKeyboardFocus();
      }
      if (pointerAdopt !== undefined) {
        this.adoptPointer(pointerAdopt.stopId, pointerAdopt.memberId);
      }
    }
    if (target.kind === 'agents-control') {
      this.deps.agentsView?.activate(target.control, this.deps.getAgentsScrollHandle());
      cx.notify();
      return;
    }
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
    if (target.kind === 'open-about') {
      this.openAbout(cx);
      return;
    }
    if (target.kind === 'about-close') {
      this.closeAbout(source, cx);
      return;
    }
    if (target.kind === 'about-open-link') {
      this.openAboutLink(target.targetId, source, cx);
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
      }
    }
  }

  handleTabAction(direction: 'next' | 'prev', cx: Context): void {
    const canvasFocus = this.deps.canvasFocus;
    const canvasActive = !this.aboutOpen && canvasFocus?.isActiveTab() === true;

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

    if (!this.ownsKeyboardFocus()) return;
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
    const canvasFocus = this.deps.canvasFocus;
    if (!this.aboutOpen && canvasFocus?.isActiveTab() === true) {
      if (canvasFocus.handleEscape?.(cx) === true) {
        this.deps.onResetClickSuppression();
        cx.stop_propagation();
        cx.notify();
        return;
      }
    }
    if (!this.ownsKeyboardFocus()) return;
    this.deps.onResetClickSuppression();
    this.performEscape(this.isTextFieldFocused(), cx);
  }

  handleKeyUp(event: KeyEvent): void {
    const token = activationKeyToken(event.key);
    if (token !== null) {
      this.heldActivationKeys.delete(token);
    }
  }

  handleKeyDown(event: KeyEvent, cx: Context): void {
    this.deps.onResetClickSuppression();
    const textFieldFocused = this.isTextFieldFocused();
    if (!textFieldFocused) {
      this.lastRootFocused = true;
      this.pointerFocused = false;
    }
    const nav = this.deps.getNav();
    const intent = keyToIntent(event.key, event.is_held === true, {
      textFieldFocused,
      canGoBack: canNavigateBack(nav),
      activeTab: cameraFields(nav.camera).tab,
      modalOpen: this.aboutOpen,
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
        this.performAction(intent.action, this.buildPath(), cx);
        return;
      case 'back':
        this.deps.dispatch({ type: 'back' }, cx);
        this.state = reconcileFocus(this.state, this.buildPath());
        cx.stop_propagation();
        return;
      case 'shortcut':
        this.activateTarget(intent.target, 'keyboard', cx);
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
    return (
      this.focusedInput !== null ||
      this.focusHandle?.is_focused() === true ||
      this.modalFocusHandle?.is_focused() === true
    );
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
    if (!this.aboutOpen && canvasFocus?.isActiveTab() === true) {
      if (canvasFocus.handleEscape?.(cx) === true) {
        cx.stop_propagation();
        cx.notify();
        return;
      }
    }
    const path = textFieldFocused ? null : this.buildPath();
    const loader = this.deps.getFactoryLoader().snapshot();
    const step = resolveEscapeLadder({
      aboutOpen: this.aboutOpen,
      textFieldFocused,
      hasVisibleHint: path !== null && resolveVisibleFocusHint(this.state, path) !== null,
      canCancelBoardConfig: loader.editingConfig && loader.boardConfig !== null,
      isOverlay: this.deps.getOverlayId() !== null,
      nav: this.deps.getNav(),
    });
    switch (step.kind) {
      case 'none':
        return;
      case 'close-about':
        this.closeAbout('keyboard', cx);
        cx.stop_propagation();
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
      case 'cancel-board-config':
        if (this.deps.getFactoryLoader().cancelConfig()) {
          this.state = reconcileFocus(this.state, this.buildPath());
          cx.stop_propagation();
          cx.notify();
        }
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

const ABOUT_TARGET_STOP: Readonly<
  Record<AboutTargetId, 'about:home' | 'about:github' | 'about:x' | 'about:kofi'>
> = {
  'about-home': 'about:home',
  'about-github': 'about:github',
  'about-x': 'about:x',
  'about-kofi': 'about:kofi',
};

/** Installs scoped keyboard actions once per host window lifetime. */
function ensureScopedKeyBindings(cx: AsyncContext): void {
  if (moduleKeysBound) return;
  const win = hostWindowBridge();
  try {
    if (win?.sessionStorage?.getItem?.(KEYS_BOUND_SESSION_KEY) === KEYS_BOUND_SESSION_VALUE) {
      moduleKeysBound = true;
      return;
    }
  } catch {
    // sessionStorage may be absent in unit-test stand-ins; fall back to module guard.
  }
  cx.bind_keys(SCOPED_KEY_BINDINGS.map((binding) => ({ ...binding })));
  moduleKeysBound = true;
  try {
    win?.sessionStorage?.setItem?.(KEYS_BOUND_SESSION_KEY, KEYS_BOUND_SESSION_VALUE);
  } catch {
    // ignore storage write failures
  }
}
