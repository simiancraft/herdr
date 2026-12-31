import type { FactoryLoaderHost } from '../io/factory-loader.ts';
import { isChecking, isWindowVisible } from '../io/herdr.ts';
import { readIssue } from '../io/issue.ts';
import type { IssueReading } from '../model/factory/issue.ts';
import type { Card } from '../model/types.ts';

/** A new selection invalidates prior responses, including a second click on the same issue. */
export class IssueReader {
  reading: IssueReading | null = null;
  private readonly fetch: typeof readIssue;
  constructor(fetch = readIssue) {
    this.fetch = fetch;
  }
  clear() {
    this.reading = null;
  }
  open(factoryId: string, card: Card, machine: string | null, host: FactoryLoaderHost) {
    this.clear();
    const { id: cardId, repository, number } = card;
    if (
      card.itemType !== 'issue' ||
      !repository ||
      number === null ||
      isChecking() ||
      !isWindowVisible()
    )
      return;
    const pending: IssueReading = { factoryId, cardId, repository, number, kind: 'loading' };
    this.reading = pending;
    host.spawn(async (task) => {
      if (this.reading !== pending) return;
      try {
        const detail = await this.fetch(repository, number, machine);
        if (this.reading !== pending) return;
        this.reading = { ...pending, kind: 'ready', detail };
      } catch {
        if (this.reading !== pending) return;
        this.reading = { ...pending, kind: 'failed' };
      }
      task.notify();
    });
  }
}
