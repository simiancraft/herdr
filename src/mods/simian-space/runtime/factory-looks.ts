import type { Context } from 'gpui-kit';
import type { FactoryLoaderHost } from '../io/async-host.ts';
import {
  checkFactoryPictureFiles,
  cleanupUnreferencedOwnedPictures,
  loadFactoryLooks,
  type PickPictureResult,
  pickAndCopyFactoryPicture,
  updateFactoryLooks,
} from '../io/factory-looks.ts';
import { isChecking } from '../io/herdr.ts';
import {
  assignFactoryLooks,
  chooseFactoryColor,
  chooseFactoryPicture,
  EMPTY_FACTORY_LOOKS,
  type FactoryColorId,
  type FactoryLooksDoc,
  pruneFactoryLooks,
  type ResolvedFactoryLook,
  referencedFactoryPictureFiles,
  resetFactoryLookToDefaults,
  resolveFactoryLooksMap,
  serializeFactoryLooks,
  swatchForHex,
} from '../model/factory/looks.ts';
import { loaderHost } from './snapshot-store.ts';

interface ObservedFactoriesState {
  readonly orderedIds: readonly string[];
  readonly undoId: string | null;
  readonly canPrune: boolean;
}

export interface FactoryLooksIoDeps {
  readonly load?: () => Promise<FactoryLooksDoc>;
  readonly update?: (
    transform: (current: FactoryLooksDoc) => FactoryLooksDoc,
  ) => Promise<FactoryLooksDoc>;
  readonly checkPictures?: (doc: FactoryLooksDoc) => Promise<ReadonlyMap<string, string | null>>;
  readonly pickPicture?: (factoryId: string) => Promise<PickPictureResult>;
  readonly cleanupFiles?: (
    doc: FactoryLooksDoc,
    explicitCandidates?: readonly string[],
  ) => Promise<void>;
}

/**
 * Runtime state and persistence coordinator for per-factory colors and pictures.
 * Keeps Demo customizations purely in memory while persisting Live assignments
 * and choices to `data/simian-space/looks.json` and `data/simian-space/looks/`.
 */
export class FactoryLooksController {
  openEditorId: string | null = null;
  busyFactoryId: string | null = null;
  private liveDoc: FactoryLooksDoc = EMPTY_FACTORY_LOOKS;
  private demoDoc: FactoryLooksDoc = EMPTY_FACTORY_LOOKS;
  /** Only a file with null in here is drawn; see `resolveFactoryLook`. */
  private readonly checks = new Map<string, string | null>();
  private readonly notices = new Map<string, string>();
  private primed = false;
  private loaded = false;
  private syncInFlight = false;
  private savedJson: string | null = null;
  private pendingObserved: ObservedFactoriesState | null = null;
  private closed = false;
  private readonly io: Required<FactoryLooksIoDeps>;

  constructor(deps: FactoryLooksIoDeps = {}) {
    this.io = {
      load: deps.load ?? loadFactoryLooks,
      update: deps.update ?? updateFactoryLooks,
      checkPictures: deps.checkPictures ?? checkFactoryPictureFiles,
      pickPicture: deps.pickPicture ?? ((id) => pickAndCopyFactoryPicture(id)),
      cleanupFiles: deps.cleanupFiles ?? cleanupUnreferencedOwnedPictures,
    };
  }

  get doc(): FactoryLooksDoc {
    return this.liveDoc;
  }

  noticeFor(factoryId: string): string | null {
    return this.notices.get(factoryId) ?? null;
  }

  prime(host: FactoryLoaderHost): void {
    if (this.primed || this.closed || isChecking()) return;
    this.primed = true;
    host.spawn(async (task) => {
      try {
        const loaded = await this.io.load();
        if (this.closed) return;
        this.savedJson = serializeFactoryLooks(loaded);
        this.liveDoc = mergeLoadedWithInMemory(loaded, this.liveDoc, this.pendingObserved);
        this.loaded = true;
        this.syncInFlight = true;
        let wrote = false;
        try {
          wrote = await this.flushObservedInTask(task);
        } finally {
          this.syncInFlight = false;
        }
        if (!(wrote || this.closed)) {
          await this.checkPictures(this.liveDoc);
          if (!this.closed) task.notify();
        }
      } catch {
        if (this.closed) return;
        this.loaded = true;
        this.syncInFlight = true;
        try {
          await this.flushObservedInTask(task);
        } finally {
          this.syncInFlight = false;
        }
      }
    });
  }

  /**
   * Ensures every registered factory has a stored assigned color and sky in registration order,
   * and prunes entries only once they are neither registered nor restorable via Undo.
   */
  observeLiveFactories(
    orderedIds: readonly string[],
    undoId: string | null,
    canPrune: boolean,
    host?: FactoryLoaderHost,
  ): void {
    if (this.closed) return;
    const nextObserved: ObservedFactoriesState = {
      orderedIds: [...orderedIds],
      undoId,
      canPrune,
    };
    this.pendingObserved = nextObserved;
    this.liveDoc = applyObservedState(this.liveDoc, nextObserved).doc;

    if (isChecking() || host === undefined) return;
    if (!this.primed) {
      this.prime(host);
      return;
    }
    if (!this.loaded || this.syncInFlight) return;
    if (serializeFactoryLooks(this.liveDoc) === this.savedJson) return;

    this.syncInFlight = true;
    host.spawn(async (task) => {
      try {
        await this.flushObservedInTask(task);
      } finally {
        this.syncInFlight = false;
      }
    });
  }

  resolveMap(
    mode: 'demo' | 'live',
    orderedIds: readonly string[],
  ): ReadonlyMap<string, ResolvedFactoryLook> {
    if (mode === 'demo') {
      const assigned = assignFactoryLooks(this.demoDoc, orderedIds);
      if (assigned.changed) {
        this.demoDoc = assigned.doc;
      }
      return resolveFactoryLooksMap(this.demoDoc, orderedIds);
    }
    return resolveFactoryLooksMap(this.liveDoc, orderedIds, this.checks);
  }

  toggleEditor(factoryId: string, cx?: Context): void {
    this.openEditorId = this.openEditorId === factoryId ? null : factoryId;
    this.notices.delete(factoryId);
    cx?.notify();
  }

  selectColorByHex(mode: 'demo' | 'live', factoryId: string, hex: string, cx?: Context): void {
    const swatch = swatchForHex(hex);
    if (!swatch) return;
    this.selectColor(mode, factoryId, swatch.id, cx);
  }

  selectColor(
    mode: 'demo' | 'live',
    factoryId: string,
    colorId: FactoryColorId,
    cx?: Context,
  ): void {
    this.notices.delete(factoryId);
    if (mode === 'demo') {
      this.demoDoc = chooseFactoryColor(this.demoDoc, factoryId, colorId);
      cx?.notify();
      return;
    }
    const beforeDoc = this.liveDoc;
    this.liveDoc = chooseFactoryColor(beforeDoc, factoryId, colorId);
    this.persistLive(
      factoryId,
      beforeDoc,
      (doc) => chooseFactoryColor(doc, factoryId, colorId),
      [],
      false,
      cx,
    );
    cx?.notify();
  }

  selectSkySlot(mode: 'demo' | 'live', factoryId: string, slot: number, cx?: Context): void {
    this.notices.delete(factoryId);
    if (mode === 'demo') {
      this.demoDoc = chooseFactoryPicture(this.demoDoc, factoryId, { kind: 'sky', slot });
      cx?.notify();
      return;
    }
    const beforeDoc = this.liveDoc;
    const priorFile = this.previousOwnedFile(factoryId);
    this.liveDoc = chooseFactoryPicture(beforeDoc, factoryId, { kind: 'sky', slot });
    this.persistLive(
      factoryId,
      beforeDoc,
      (doc) => chooseFactoryPicture(doc, factoryId, { kind: 'sky', slot }),
      priorFile !== null ? [priorFile] : [],
      true,
      cx,
    );
    cx?.notify();
  }

  pickOwnPicture(mode: 'demo' | 'live', factoryId: string, cx: Context): void {
    if (mode === 'demo' || this.busyFactoryId !== null || this.closed) return;
    this.busyFactoryId = factoryId;
    this.notices.delete(factoryId);
    const host = loaderHost(cx);
    host.spawn(async (task) => {
      try {
        const result = await this.io.pickPicture(factoryId);
        if (this.closed) return;
        if (result.kind === 'cancelled') return;
        if (result.kind === 'rejected') {
          this.notices.set(factoryId, result.message);
          return;
        }
        const beforeDoc = this.liveDoc;
        const priorFile = this.previousOwnedFile(factoryId);
        this.checks.set(result.file, null);
        this.liveDoc = chooseFactoryPicture(beforeDoc, factoryId, {
          kind: 'file',
          file: result.file,
        });
        try {
          const saved = await this.io.update((doc) =>
            chooseFactoryPicture(doc, factoryId, { kind: 'file', file: result.file }),
          );
          if (this.closed) return;
          this.liveDoc = saved;
          this.savedJson = serializeFactoryLooks(saved);
          if (priorFile !== null && priorFile !== result.file) {
            await this.io.cleanupFiles(saved, [priorFile]);
          }
          await this.checkPictures(saved);
        } catch {
          this.liveDoc = beforeDoc;
          if (result.file !== priorFile) {
            try {
              await this.io.cleanupFiles(beforeDoc, [result.file]);
            } catch {
              // Ignore secondary unlink failure while surfacing the save error.
            }
          }
          if (!this.closed) {
            this.notices.set(factoryId, 'Could not save looks to data/simian-space/looks.json.');
          }
        }
      } catch {
        if (!this.closed) {
          this.notices.set(factoryId, 'Could not copy the chosen picture into this Herdr home.');
        }
      } finally {
        if (!this.closed) {
          this.busyFactoryId = null;
          task.notify();
        }
      }
    });
    cx.notify();
  }

  resetToDefault(mode: 'demo' | 'live', factoryId: string, cx?: Context): void {
    this.notices.delete(factoryId);
    if (mode === 'demo') {
      this.demoDoc = resetFactoryLookToDefaults(this.demoDoc, factoryId);
      cx?.notify();
      return;
    }
    const beforeDoc = this.liveDoc;
    const hadPictureChange = beforeDoc.entries.get(factoryId)?.chosenPicture !== undefined;
    const priorFile = this.previousOwnedFile(factoryId);
    this.liveDoc = resetFactoryLookToDefaults(beforeDoc, factoryId);
    this.persistLive(
      factoryId,
      beforeDoc,
      (doc) => resetFactoryLookToDefaults(doc, factoryId),
      priorFile !== null ? [priorFile] : [],
      hadPictureChange,
      cx,
    );
    cx?.notify();
  }

  /** Test and verification helper allowing broken-file state reload on demand. */
  refreshBrokenFiles(cx: Context): void {
    if (this.closed || isChecking()) return;
    loaderHost(cx).spawn(async (task) => {
      await this.checkPictures(this.liveDoc);
      if (!this.closed) task.notify();
    });
  }

  close(): void {
    this.closed = true;
    this.busyFactoryId = null;
    this.openEditorId = null;
  }

  private previousOwnedFile(factoryId: string): string | null {
    const pic = this.liveDoc.entries.get(factoryId)?.chosenPicture;
    return pic?.kind === 'file' ? pic.file : null;
  }

  private persistLive(
    factoryId: string,
    beforeDoc: FactoryLooksDoc,
    transform: (doc: FactoryLooksDoc) => FactoryLooksDoc,
    cleanupCandidates: readonly string[],
    checkPictures: boolean,
    cx?: Context,
  ): void {
    if (isChecking() || cx === undefined) return;
    loaderHost(cx).spawn(async (task) => {
      try {
        const saved = await this.io.update(transform);
        if (this.closed) return;
        this.liveDoc = saved;
        this.savedJson = serializeFactoryLooks(saved);
        if (cleanupCandidates.length > 0) {
          await this.io.cleanupFiles(saved, cleanupCandidates);
        }
        const files = [...referencedFactoryPictureFiles(saved)];
        if (checkPictures || files.some((file) => !this.checks.has(file))) {
          await this.checkPictures(saved);
        }
        if (!this.closed) task.notify();
      } catch {
        if (!this.closed) {
          this.liveDoc = beforeDoc;
          this.notices.set(factoryId, 'Could not save looks to data/simian-space/looks.json.');
          task.notify();
        }
      }
    });
  }

  private async checkPictures(doc: FactoryLooksDoc): Promise<void> {
    for (const [file, notice] of await this.io.checkPictures(doc)) this.checks.set(file, notice);
  }

  private async flushObservedInTask(task: { notify(): void }): Promise<boolean> {
    let wrote = false;
    while (!this.closed && this.pendingObserved !== null) {
      const snapshot = this.pendingObserved;
      const preview = applyObservedState(this.liveDoc, snapshot).doc;
      if (serializeFactoryLooks(preview) === this.savedJson) {
        return wrote;
      }
      try {
        let removedFiles: readonly string[] = [];
        const saved = await this.io.update((current) => {
          const applied = applyObservedState(current, snapshot);
          removedFiles = applied.removedFiles;
          return applied.doc;
        });
        if (this.closed) return wrote;
        wrote = true;
        this.liveDoc = saved;
        this.savedJson = serializeFactoryLooks(saved);
        if (removedFiles.length > 0) {
          await this.io.cleanupFiles(saved, removedFiles);
        }
        await this.checkPictures(saved);
        if (!this.closed) task.notify();
      } catch {
        // Keep in-memory state if disk write fails transiently.
        return wrote;
      }
      const nextPreview =
        this.pendingObserved !== null
          ? applyObservedState(this.liveDoc, this.pendingObserved).doc
          : this.liveDoc;
      if (serializeFactoryLooks(nextPreview) === this.savedJson) {
        return wrote;
      }
    }
    return wrote;
  }
}

function applyObservedState(
  doc: FactoryLooksDoc,
  state: ObservedFactoriesState,
): { readonly doc: FactoryLooksDoc; readonly removedFiles: readonly string[] } {
  const withAssigned = assignFactoryLooks(doc, state.orderedIds).doc;
  if (!state.canPrune) {
    return { doc: withAssigned, removedFiles: [] };
  }
  const keepIds = new Set(state.orderedIds);
  if (state.undoId !== null) keepIds.add(state.undoId);
  const pruned = pruneFactoryLooks(withAssigned, keepIds);
  return { doc: pruned.doc, removedFiles: pruned.removedFiles };
}

function mergeLoadedWithInMemory(
  loaded: FactoryLooksDoc,
  inMemory: FactoryLooksDoc,
  pending: ObservedFactoriesState | null,
): FactoryLooksDoc {
  let doc = loaded;
  for (const [id, mem] of inMemory.entries) {
    const saved = loaded.entries.get(id);
    if (mem.chosenColor !== undefined && saved?.chosenColor === undefined) {
      doc = chooseFactoryColor(doc, id, mem.chosenColor);
    }
    if (mem.chosenPicture !== undefined && saved?.chosenPicture === undefined) {
      doc = chooseFactoryPicture(doc, id, mem.chosenPicture);
    }
  }
  if (pending !== null) {
    return applyObservedState(doc, pending).doc;
  }
  if (inMemory.entries.size === 0) {
    return doc;
  }
  return assignFactoryLooks(doc, Array.from(inMemory.entries.keys())).doc;
}
