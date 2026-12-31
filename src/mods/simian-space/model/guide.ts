import type { FocusTarget } from './focus/types.ts';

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
    case 'work':
    case 'turns':
    case 'away':
      return { kind: 'guide-agents', view: link };
  }
}
