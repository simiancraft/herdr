import type { FlowSummary } from './flow/summary.ts';
import type { FocusTarget } from './focus/types.ts';
import type { Body } from './types.ts';

export const guideLinks = {
  register: 'Register a factory',
  records: 'Read session records',
  sky: 'Choose a sky',
  needs: 'Who needs me?',
  work: 'What is every agent doing?',
  factories: 'What do the factories do, and which ones move?',
  turns: 'Who finishes many turns?',
  context: 'Who uses many tokens, and whose context is nearly full?',
  messages: 'Who talks to whom?',
  away: 'What happened while I was away?',
} as const;
export type GuideLink = keyof typeof guideLinks;

export function guideTarget(link: GuideLink, enabled: boolean): FocusTarget {
  switch (link) {
    case 'register':
      return { kind: 'settings-section', section: 'factories' };
    case 'records':
      return { kind: 'settings-section', section: 'data' };
    case 'sky':
      return { kind: 'settings-section', section: 'backgrounds' };
    case 'needs':
      return { kind: 'needs-you' };
    case 'factories':
      return { kind: 'tab', tab: 'factories' };
    case 'messages':
      return enabled
        ? { kind: 'tab', tab: 'universe' }
        : { kind: 'settings-section', section: 'data' };
    case 'context':
      if (!enabled) return { kind: 'settings-section', section: 'data' };
      return { kind: 'guide-agents', view: link };
    case 'away':
      return { kind: 'events-activity' };
    case 'work':
    case 'turns':
      return { kind: 'guide-agents', view: link };
  }
}

/** Compare observed values only. An observed zero is distinct from a missing record. */
export function guideHistory(
  bodies: readonly Body[],
  flow?:
    | ((body: Body) => Pick<FlowSummary, 'finishedTurns' | 'waitingSeconds'> | undefined)
    | undefined,
) {
  type Example = { body: Body; value: number };
  let turns: Example | undefined;
  let wait: Example | undefined;
  if (flow)
    for (const body of bodies) {
      const row = flow(body);
      if (!row) continue;
      if (row.finishedTurns !== null && (!turns || row.finishedTurns > turns.value))
        turns = { body, value: row.finishedTurns };
      if (row.waitingSeconds !== null && (!wait || row.waitingSeconds > wait.value))
        wait = { body, value: row.waitingSeconds };
    }
  return { turns, wait };
}
