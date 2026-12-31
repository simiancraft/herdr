import type { AsyncContext, Context } from 'gpui-kit';
import type { FactoryLoader, FactoryLoaderHost } from '../io/factory-loader.ts';
import { isChecking, isWindowVisible, readHerdrInput } from '../io/herdr.ts';
import type { IssueReading } from '../model/factory/issue.ts';
import type { FlowRange, FlowSummary } from '../model/flow/summary.ts';
import type { NavAction, NavState } from '../model/nav/state.ts';
import { cameraFields } from '../model/nav/state.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { Body, SimianSpaceSnapshot } from '../model/types.ts';
import { FactorySettings } from './factory-settings.ts';
import { FlowRecord } from './flow-record.ts';
import { HistoryRecorder } from './history-recorder.ts';
import { IssueReader } from './issue-reader.ts';
import { LiveFactories } from './live-factories.ts';
import {
  createSimianAgentAwayPoller,
  createSimianAgentUsagePoller,
  createSimianFactoryLoader,
  loaderHost,
  SnapshotStore,
} from './snapshot-store.ts';

export interface LiveDataOptions {
  readonly isDemoMode: () => boolean;
  readonly onSyncBoardUrl: (url: string, submitted?: boolean) => void;
}

/**
 * Coordinates the window's live data sources (snapshots, observation history,
 * flow summaries, agent token usage, and factories) behind one lifecycle surface.
 */
export class LiveData {
  readonly snapshots = new SnapshotStore();
  readonly factoryLoader: FactoryLoader;
  readonly factorySettings: FactorySettings;
  private readonly history = new HistoryRecorder();
  private readonly flow = new FlowRecord();
  private readonly liveFactories = new LiveFactories();
  private readonly issueReader = new IssueReader();
  private readonly agentUsage: ReturnType<typeof createSimianAgentUsagePoller>;
  private readonly agentAway: ReturnType<typeof createSimianAgentAwayPoller>;

  constructor(options: LiveDataOptions) {
    this.factorySettings = new FactorySettings(this.liveFactories, options.onSyncBoardUrl);
    this.factoryLoader = createSimianFactoryLoader({
      isDemoMode: options.isDemoMode,
      onSyncUrlDraft: (url) => options.onSyncBoardUrl(url),
      onSnapshotFetchedAt: (fetchedAtMs) => {
        this.snapshots.nowMs = fetchedAtMs;
      },
    });
    this.agentUsage = createSimianAgentUsagePoller({
      isDemoMode: options.isDemoMode,
    });
    this.agentAway = createSimianAgentAwayPoller({
      isDemoMode: options.isDemoMode,
      agentUsage: this.agentUsage,
    });
  }

  get nowMs(): number {
    return this.snapshots.nowMs;
  }

  get issueReading(): IssueReading | null {
    return this.issueReader.reading;
  }

  get registeredFactoryIds(): string[] | undefined {
    return this.factorySettings.register?.entries.map((entry) => entry.id);
  }

  host(cx: Context | AsyncContext): FactoryLoaderHost {
    return loaderHost(cx);
  }

  start(nav: NavState, cx: AsyncContext): void {
    this.syncView(nav, cx);
    if (!nav.demoMode) {
      const host = loaderHost(cx);
      const input = readHerdrInput();
      this.agentUsage.maybePoll(input, host);
      this.agentAway.maybePoll(input, host);
    }
  }

  tick(nav: NavState, cx: Context, onLiveInputObserved: (nowMs: number) => void): void {
    this.snapshots.nowMs = Date.now();
    const visible = isWindowVisible();
    this.agentAway.noteVisibility(visible, this.snapshots.nowMs);
    if (!visible) return;
    const tickHost = loaderHost(cx);
    this.liveFactories.refresh(tickHost);
    if (!nav.demoMode) {
      const activeFactory = this.factoryLoader.snapshot().activeFactory;
      if (this.snapshots.cachedLiveInput) {
        onLiveInputObserved(this.snapshots.nowMs);
      }
      this.history.tick(
        this.snapshots.cachedLiveInput,
        this.liveFactories.factories ?? (activeFactory === null ? [] : [activeFactory]),
        this.snapshots.nowMs,
        cx,
      );
      const input = readHerdrInput();
      this.agentUsage.maybePoll(input, tickHost);
      this.agentAway.maybePoll(input, tickHost);
    }
    if (
      nav.camera.tab !== 'factories' ||
      !this.factoryLoader.maybeAutoRefresh(tickHost, this.snapshots.nowMs)
    ) {
      cx.notify();
    }
  }

  watch(nav: NavState, cx: Context): void {
    if (this.liveFactories.retryDue(Date.now())) {
      this.liveFactories.refresh(loaderHost(cx));
    }
    if (!nav.demoMode) {
      this.flow.tick(
        this.snapshots.cachedLiveInput,
        this.snapshots.cachedLiveSnapshot?.bodies ?? [],
        this.snapshots.nowMs,
        cx,
      );
    } else {
      this.flow.reset();
    }
    if (this.agentUsage.consumePendingNotify()) {
      cx.notify();
    }
  }

  leaveDemo(cx: Context, inFactories = false): boolean {
    const host = loaderHost(cx);
    if (!isChecking()) {
      const input = readHerdrInput();
      this.agentUsage.maybePoll(input, host);
      this.agentAway.maybePoll(input, host);
    }
    return inFactories && this.factoryLoader.maybeAutoRefresh(host, Date.now());
  }

  current(demoMode: boolean): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
    return this.snapshots.currentData(
      demoMode,
      this.factoryLoader.snapshot().activeFactory,
      this.liveFactories.factories,
      this.agentUsage,
      this.liveFactories.registerStatus,
    );
  }

  close(cx: AsyncContext): void {
    this.flow.reset();
    this.history.close(cx, Date.now());
    this.factorySettings.visit(false, loaderHost(cx));
    this.factorySettings.visitGuide(false, loaderHost(cx));
    this.issueReader.clear();
    this.liveFactories.close();
    this.factoryLoader.close();
    this.agentAway.close();
    this.agentUsage.close();
  }

  flowSummary(body: Body, range: FlowRange, nowMs: number): FlowSummary {
    return this.flow.summary(body, range, nowMs);
  }

  loaderSnapshot(demoMode: boolean): ReturnType<FactoryLoader['snapshot']> {
    return !demoMode && (this.liveFactories.factories || this.liveFactories.notice)
      ? {
          ...this.factoryLoader.snapshot(),
          loadState: this.liveFactories.state,
          configNotice: this.liveFactories.notice,
          cacheNotice: this.liveFactories.cacheNotice,
        }
      : this.factoryLoader.snapshot();
  }

  syncView(nav: NavState, cx: Context): void {
    const camera = nav.camera;
    const active = !nav.demoMode && camera.tab === 'factories' && !isChecking();
    if (!(nav.demoMode || isChecking())) this.liveFactories.prime(loaderHost(cx));
    this.liveFactories.visit(active, active ? camera.factoryId : null, loaderHost(cx));
    this.factorySettings.visitGuide(
      !isChecking() && cameraFields(camera).settingsSection === 'guide',
      loaderHost(cx),
    );
    this.factorySettings.visit(
      !(nav.demoMode || isChecking()) && cameraFields(camera).settingsSection === 'factories',
      loaderHost(cx),
    );
  }

  syncIssueSelection(
    prev: NavState,
    next: NavState,
    action: NavAction,
    snapshot: SimianSpaceSnapshot,
    index: SnapshotIndex,
    cx: Context,
  ): void {
    const selection = next.selection;
    if (next.demoMode || selection.kind !== 'card' || prev.selection !== selection) {
      this.issueReader.clear();
    }
    if (
      !next.demoMode &&
      next.replayEventId === null &&
      selection.kind === 'card' &&
      (action.type === 'select-card' || action.type === 'jump-to-card')
    ) {
      const { factoryId, cardId } = selection;
      const card = index.factoryIndexById.get(factoryId)?.cardById.get(cardId);
      const machine = snapshot.registered
        ? this.liveFactories.reader(factoryId)
        : this.factoryLoader.snapshot().boardConfig?.machine;
      if (card && machine !== undefined) {
        this.issueReader.open(factoryId, card, machine, loaderHost(cx));
      }
    }
  }

  refreshRegistered(cx: Context, id?: string): boolean {
    if (!(this.liveFactories.factories || this.liveFactories.notice)) return false;
    this.liveFactories.refresh(loaderHost(cx), true, id);
    return true;
  }

  onBoardUrlChange(nav: NavState, value: string, cx: Context): void {
    if (cameraFields(nav.camera).settingsSection === 'factories') {
      this.factorySettings.draft = value;
      cx.notify();
      return;
    }
    if (this.factoryLoader.setUrlDraft(value)) cx.notify();
  }

  onBoardUrlSubmit(nav: NavState, cx: Context, saveLegacy: () => void): void {
    if (cameraFields(nav.camera).settingsSection === 'factories') {
      this.factorySettings.submit(cx);
      return;
    }
    saveLegacy();
  }

  saveBoardConfig(cx: Context): boolean {
    return this.factoryLoader.saveConfig(loaderHost(cx));
  }

  cancelBoardConfig(): boolean {
    return this.factoryLoader.cancelConfig();
  }

  usageStatus() {
    return this.agentUsage.statusSnapshot();
  }

  hasUsageSaveFailure(): boolean {
    return this.agentUsage.hasSaveFailure();
  }

  setUsageEnabled(next: boolean, cx?: Context): void {
    const input = readHerdrInput();
    const host = cx !== undefined ? loaderHost(cx) : undefined;
    this.agentUsage.setEnabled(next, input, host);
    if (next) this.agentAway.onUsageSwitchedOn(input, host);
    else this.agentAway.onUsageSwitchedOff();
    cx?.notify();
  }

  toggleUsage(cx: Context): void {
    this.setUsageEnabled(!this.agentUsage.isEnabled(), cx);
  }

  retryUsageSave(cx: Context): void {
    this.agentUsage.retrySave(loaderHost(cx));
    cx.notify();
  }
}
