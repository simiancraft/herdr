import type { FactoryRecordState } from '../model/factory/record-progress.ts';
import {
  type PullRequestSource,
  type SessionPullRequest,
  sessionPullRequests,
} from '../model/session/pull-requests.ts';
import type { TrailPullRequest } from '../model/session/trail.ts';
import type { Factory } from '../model/types.ts';

interface Factories {
  readonly factories: readonly Factory[] | null;
  recordState(id: string): FactoryRecordState;
  recordRepositories(id: string): readonly string[];
}

interface Joined {
  readonly madeOf: readonly unknown[];
  readonly items: readonly SessionPullRequest[];
}

/** Keeps what each session's links were joined to, so that a render joins nothing again. */
export class PullRequestOutcomes {
  private readonly joined = new WeakMap<readonly TrailPullRequest[], Joined>();

  read(links: readonly TrailPullRequest[], known: Factories): readonly SessionPullRequest[] {
    const factories = known.factories ?? [];
    const states = factories.map((factory) => known.recordState(factory.id));
    // A state is a new object each time; the record in it is not.
    const madeOf = [
      known.factories,
      ...states.flatMap((state) => ('record' in state ? [state.record] : [null])),
    ];
    const last = this.joined.get(links);
    if (last?.madeOf.length === madeOf.length && last.madeOf.every((v, i) => v === madeOf[i])) {
      return last.items;
    }
    const sources = factories.map(
      (factory, index): PullRequestSource => ({
        repositories: known.recordRepositories(factory.id),
        record: states[index] ?? { kind: 'not-started' },
        activity: factory.repositoryActivity ?? null,
        cards: factory.cards,
      }),
    );
    const items = sessionPullRequests(links, sources);
    this.joined.set(links, { madeOf, items });
    return items;
  }
}
