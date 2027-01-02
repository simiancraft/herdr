import type { AsyncContext, Context } from 'gpui-kit';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import { isChecking, isWindowVisible, readHerdrInput, readHerdrMachines } from '../io/herdr.ts';
import type { ActivityRange } from '../model/activity/types.ts';
import { demoAgentWork } from '../model/demo/agent-work.ts';
import type { IssueReading } from '../model/factory/issue.ts';
import type { FactoryLoadState } from '../model/factory/load.ts';
import type { ResolvedFactoryLook } from '../model/factory/looks.ts';
import type { FactoryRecordState } from '../model/factory/record-progress.ts';
import type { FlowRange, FlowSummary } from '../model/flow/summary.ts';
import type { HistoryDayRecord } from '../model/history/types.ts';
import {
  type BackgroundTask,
  NO_TASKS,
  observeBackgroundTasks,
  type SeenTasks,
} from '../model/live/background-tasks.ts';
import type { NavAction, NavState } from '../model/nav/state.ts';
import { cameraFields } from '../model/nav/state.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SessionPullRequest } from '../model/session/pull-requests.ts';
import type { AgentTrailState, TrailPullRequests } from '../model/session/trail.ts';
import type { Body, LiveInput, SimianSpaceSnapshot } from '../model/types.ts';
import type { PrepareActivity } from './activity-builder.ts';
import { type ActivityReading, ActivityRecord } from './activity-record.ts';
import { FactoryLooksController } from './factory-looks.ts';
import { FactorySettings } from './factory-settings.ts';
import { FlowRecord } from './flow-record.ts';
import { HistoryRecorder } from './history-recorder.ts';
import { IssueReader } from './issue-reader.ts';
import { LastVisit } from './last-visit.ts';
import { LiveFactories } from './live-factories.ts';
import { PullRequestOutcomes } from './pull-request-outcomes.ts';
import {
  createSimianAgentAwayPoller,
  createSimianAgentTrailPoller,
  createSimianAgentUsagePoller,
  createSimianMachineIdReader,
  loaderHost,
  SnapshotStore,
} from './snapshot-store.ts';

const NONE: readonly BackgroundTask[] = [];

export interface LiveDataOptions {
  readonly isDemoMode: () => boolean;
  readonly onSyncBoardUrl: (url: string, submitted?: boolean) => void;
  readonly prepareActivity?: PrepareActivity;
  /** Called whenever the agents are observed for the record. */
  readonly onObserved?: (nowMs: number) => void;
}

/**
 * Coordinates the window's live data sources (snapshots, observation history,
 * flow summaries, agent token usage, and factories) behind one lifecycle surface.
 */
export class LiveData {
  readonly snapshots = new SnapshotStore();
  readonly factorySettings: FactorySettings;
  readonly factoryLooks = new FactoryLooksController();
  private readonly history = new HistoryRecorder({ engine: globalThis });
  private readonly onObserved: ((nowMs: number) => void) | undefined;
  /** Live has been looked at since the opening or since Demo; the clock carries it on. */
  private isRecording = false;
  private readonly flow = new FlowRecord();
  private readonly activityRecord: ActivityRecord;
  private readonly lastVisit = new LastVisit();
  private readonly liveFactories = new LiveFactories();
  private readonly issueReader = new IssueReader();
  private readonly agentUsage: ReturnType<typeof createSimianAgentUsagePoller>;
  private readonly agentAway: ReturnType<typeof createSimianAgentAwayPoller>;
  private readonly machineIds = createSimianMachineIdReader();
  private readonly outcomes = new PullRequestOutcomes();
  private tasks: SeenTasks = NO_TASKS;
  private tasksOf: LiveInput | null = null;
  private readonly agentTrails: ReturnType<typeof createSimianAgentTrailPoller>;
  private readonly wantedTrails: Record<'system' | 'planet', readonly string[]> = {
    system: [],
    planet: [],
  };

  constructor(options: LiveDataOptions) {
    this.activityRecord = new ActivityRecord(options.prepareActivity);
    this.onObserved = options.onObserved;
    this.factorySettings = new FactorySettings(this.liveFactories, options.onSyncBoardUrl);
    this.agentUsage = createSimianAgentUsagePoller({
      isDemoMode: options.isDemoMode,
    });
    this.agentAway = createSimianAgentAwayPoller({
      isDemoMode: options.isDemoMode,
      agentUsage: this.agentUsage,
    });
    this.agentTrails = createSimianAgentTrailPoller({
      repositories: () => this.liveFactories.repositories,
      isDemoMode: options.isDemoMode,
      agentUsage: this.agentUsage,
    });
  }

  /** Names the agents whose past one screen shows; an empty list when it shows none. */
  wantTrails(addresses: readonly string[], screen: 'system' | 'planet' = 'system'): void {
    this.wantedTrails[screen] = addresses;
    this.agentTrails.want([...new Set([...this.wantedTrails.system, ...this.wantedTrails.planet])]);
  }

  agentTrail(address: string): AgentTrailState {
    return this.agentTrails.trail(address);
  }

  /**
   * What became of the pull requests of a ready trail, from what was already read for the
   * factories. The same array while neither changes.
   */
  pullRequests(found: TrailPullRequests): readonly SessionPullRequest[] {
    return this.outcomes.read(found.links, this.liveFactories);
  }

  /**
   * The invented pull requests and background tasks of a demo agent, or null for one without.
   * With its trail's `knownUntilMs` they are the pull requests of that trail.
   */
  demoWork(address: string, atMs: number) {
    return demoAgentWork(address, atMs);
  }

  /** What the agent's terminal reports beside the agent, each with when it was first seen. */
  backgroundTasks(address: string): readonly BackgroundTask[] {
    return this.tasks.get(address)?.tasks ?? NONE;
  }

  get nowMs(): number {
    return this.snapshots.nowMs;
  }

  get issueReading(): IssueReading | null {
    return this.issueReader.reading;
  }

  /** What is known of a factory's record of pull requests and issues. */
  factoryRecord(id: string): FactoryRecordState {
    return this.liveFactories.recordState(id);
  }

  factoryRepositories(id: string): readonly string[] {
    return this.liveFactories.recordRepositories(id);
  }

  retryFactoryRecord(id: string, cx: Context): void {
    this.liveFactories.retryRecord(id, loaderHost(cx));
    cx.notify();
  }

  get registeredFactoryIds(): string[] | undefined {
    return (
      this.factorySettings.register?.entries.map((entry) => entry.id) ??
      this.liveFactories.registeredIds ??
      undefined
    );
  }

  host(cx: Context | AsyncContext): FactoryLoaderHost {
    return loaderHost(cx);
  }

  start(nav: NavState, cx: AsyncContext): void {
    this.activityRecord.start(cx);
    this.syncView(nav, cx);
    this.lastVisit.observe(!nav.demoMode && isWindowVisible(), Date.now(), cx);
    if (!nav.demoMode) {
      this.readAgents(readHerdrInput(), loaderHost(cx));
    }
  }

  tick(nav: NavState, cx: Context): void {
    this.snapshots.nowMs = Date.now();
    const visible = isWindowVisible();
    this.agentAway.noteVisibility(visible, this.snapshots.nowMs);
    this.lastVisit.observe(visible && !nav.demoMode, this.snapshots.nowMs, cx);
    if (!visible) {
      if (!nav.demoMode) this.recordUnseen(cx);
      return;
    }
    const tickHost = loaderHost(cx);
    this.liveFactories.refresh(tickHost);
    if (!nav.demoMode) {
      // Not the last drawing's: there was none while the window was hidden.
      const input = readHerdrInput();
      this.record(input, this.snapshots.nowMs, cx);
      this.readAgents(input, tickHost);
    }
    cx.notify();
  }

  watch(nav: NavState, cx: Context): void {
    this.agentTrails.maybeRead(readHerdrInput, loaderHost(cx));
    this.factorySettings.flushPendingConfirm(cx);
    this.lastVisit.observe(!nav.demoMode, Date.now(), cx);
    if (this.liveFactories.retryDue(Date.now())) {
      this.liveFactories.refresh(loaderHost(cx));
    }
    if (!nav.demoMode) {
      if (!this.isRecording) this.recordFirst(cx);
      this.syncLiveFactoryLooks(loaderHost(cx));
      this.observeTasks();
      this.askForMachineIds(loaderHost(cx));
      this.flow.tick(
        this.snapshots.cachedLiveInput,
        this.snapshots.cachedLiveSnapshot?.bodies ?? [],
        this.snapshots.nowMs,
        cx,
      );
    } else {
      this.flow.reset();
    }
    const hasNewIds = this.machineIds.consumeNews();
    if (this.agentUsage.consumePendingNotify() || hasNewIds) {
      cx.notify();
    }
  }

  // The clock's first tick comes 15 s after the opening; a short visit would leave nothing.
  private recordFirst(cx: Context): void {
    const input = readHerdrInput();
    if (!isAnswered(input)) return;
    this.record(input, Date.now(), cx);
  }

  /** The agents go on while nobody looks, and so does their record. */
  private recordUnseen(cx: Context): void {
    const input = readHerdrInput();
    if (this.isRecording || isAnswered(input)) this.record(input, this.snapshots.nowMs, cx);
  }

  private record(input: LiveInput, nowMs: number, cx: Context): void {
    this.isRecording = true;
    this.onObserved?.(nowMs);
    this.history.tick(input, this.liveFactories.factories ?? [], nowMs, cx);
  }

  leaveDemo(cx: Context): void {
    this.isRecording = false;
    if (!isChecking()) this.readAgents(readHerdrInput(), loaderHost(cx));
  }

  /** What the agents' own records say. */
  private readAgents(input: LiveInput, host: FactoryLoaderHost): void {
    this.agentUsage.maybePoll(input, host);
    this.agentAway.maybePoll(input, host);
  }

  /** Only messages need them, and these are read only with the switch on. */
  private askForMachineIds(host: FactoryLoaderHost): void {
    if (this.agentUsage.knownEnabled() !== true || isChecking()) return;
    // Not the last drawing's: the list may have changed while the window was hidden.
    this.machineIds.maybeRead(readHerdrMachines(), host);
  }

  current(demoMode: boolean): { snapshot: SimianSpaceSnapshot; index: SnapshotIndex } {
    return this.snapshots.currentData(
      demoMode,
      this.liveFactories.factories,
      this.agentUsage,
      this.liveFactories.registerStatus,
      this.machineIds.ids,
    );
  }

  close(cx: AsyncContext): void {
    this.flow.reset();
    this.activityRecord.close();
    this.lastVisit.close(cx);
    this.history.close();
    this.factorySettings.close();
    this.factorySettings.visit(false, loaderHost(cx));
    this.factorySettings.visitGuide(false, loaderHost(cx));
    this.factoryLooks.close();
    this.issueReader.clear();
    this.liveFactories.close();
    this.agentAway.close();
    this.agentTrails.close();
    this.agentUsage.close();
    this.machineIds.close();
  }

  /** Observed days the recorder has not stored yet. */
  unsavedHistory(): readonly HistoryDayRecord[] {
    return this.history.unsavedRecords();
  }

  /** Says that the last save of the record failed. */
  get saveFailure(): string | undefined {
    return this.history.saveFailure;
  }

  flowSummary(body: Body, range: FlowRange, nowMs: number): FlowSummary {
    return this.flow.summary(body, range, nowMs);
  }

  /** What Activity shows for `range`; its view is null while there is none yet. */
  activity(snapshot: SimianSpaceSnapshot, range: ActivityRange): ActivityReading {
    const { nowMs } = this;
    if (snapshot.mode === 'demo') return this.activityRecord.demoReading(snapshot, range, nowMs);
    const { known, beforeMs } = this.lastVisit;
    const reading = this.activityRecord.live(snapshot, this.history, beforeMs, range, nowMs);
    return known ? reading : { ...reading, view: null };
  }

  factoryViewState(demoMode: boolean): {
    readonly loadState: FactoryLoadState;
    readonly configNotice: string | null;
    readonly cacheNotice: string | null;
  } {
    return !demoMode && (this.liveFactories.factories || this.liveFactories.notice)
      ? {
          loadState: this.liveFactories.state,
          configNotice: this.liveFactories.notice,
          cacheNotice: this.liveFactories.cacheNotice,
        }
      : {
          loadState: { kind: 'never-loaded' },
          configNotice: null,
          cacheNotice: null,
        };
  }

  syncView(nav: NavState, cx: Context): void {
    const camera = nav.camera;
    const host = loaderHost(cx);
    const active = !nav.demoMode && camera.tab === 'factories' && !isChecking();
    if (!(nav.demoMode || isChecking())) {
      this.liveFactories.prime(host);
      this.factoryLooks.prime(host);
      this.syncLiveFactoryLooks(host);
      if (camera.tab === 'events') this.activityRecord.open(Date.now(), cx);
    }
    this.liveFactories.visit(active, active ? camera.factoryId : null, host);
    this.factorySettings.visitGuide(
      !isChecking() && cameraFields(camera).settingsSection === 'guide',
      host,
    );
    this.factorySettings.visit(
      !(nav.demoMode || isChecking()) && cameraFields(camera).settingsSection === 'factories',
      host,
    );
  }

  resolveFactoryLooks(
    demoMode: boolean,
    snapshot: SimianSpaceSnapshot,
  ): ReadonlyMap<string, ResolvedFactoryLook> {
    if (demoMode) {
      return this.factoryLooks.resolveMap(
        'demo',
        snapshot.factories.map((f) => f.id),
      );
    }
    const orderedIds = this.registeredFactoryIds ?? snapshot.factories.map((factory) => factory.id);
    return this.factoryLooks.resolveMap('live', orderedIds);
  }

  private observeTasks(): void {
    const input = this.snapshots.cachedLiveInput;
    if (input === null || input === this.tasksOf) return;
    this.tasksOf = input;
    this.tasks = observeBackgroundTasks(this.tasks, input.terminals, Date.now());
  }

  private syncLiveFactoryLooks(host: FactoryLoaderHost): void {
    const register = this.factorySettings.register;
    const allIds =
      register !== null
        ? register.entries.map((entry) => entry.id)
        : this.liveFactories.registeredIds;
    const orderedIds = allIds ?? this.liveFactories.factories?.map((factory) => factory.id) ?? [];
    if (allIds === null && orderedIds.length === 0) return;
    this.factoryLooks.observeLiveFactories(
      orderedIds,
      this.factorySettings.undo?.entry.id ?? null,
      allIds !== null,
      host,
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
      const machine = snapshot.registered ? this.liveFactories.reader(factoryId) : undefined;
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
    }
  }

  onBoardUrlSubmit(nav: NavState, cx: Context): void {
    if (cameraFields(nav.camera).settingsSection === 'factories') {
      this.factorySettings.submit(cx);
    }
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
    this.agentTrails.reset();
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

/** Before every machine has answered, its agents only look gone. */
function isAnswered({ machines }: LiveInput): boolean {
  return machines.length > 0 && machines.every((machine) => machine.layout !== 'loading');
}
