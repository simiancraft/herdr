/**
 * Pure action-availability rules and GitHub URL validation for Simian Space.
 * Imports ONLY types from `./types.ts` (zero `herdr` or `gpui-kit` deps).
 */

import type { Body, SimianSpaceSnapshot } from './types.ts';

type SnapshotMode = SimianSpaceSnapshot['mode'];

export type ActionAvailability =
  | { readonly available: true; readonly tooltip: string }
  | { readonly available: false; readonly reason: string };

interface PinActionState {
  readonly label: 'Pin' | 'Unpin';
  readonly active: boolean;
  readonly availability: ActionAvailability;
}

export interface BodyActionSet {
  readonly peek: ActionAvailability;
  readonly assist: ActionAvailability;
  readonly focus: ActionAvailability;
  readonly pin: PinActionState;
}

const DEMO_UNAVAILABLE_REASON = 'Unavailable in synthetic demo mode';

export function actionTooltip(state: ActionAvailability): string {
  return state.available ? state.tooltip : state.reason;
}

export function bodyActions(
  body: Pick<Body, 'paneId' | 'pinned' | 'role'>,
  mode: SnapshotMode,
  isReplay: boolean,
): BodyActionSet {
  const isDemo = mode === 'demo';

  const peek: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before peeking at a terminal' }
      : { available: true, tooltip: 'Temporarily peek at this live terminal' };

  const assist: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before assisting a terminal' }
      : { available: true, tooltip: 'Open live terminal window over scene to respond' };

  const focus: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before focusing an agent' }
      : body.paneId === null
        ? {
            available: false,
            reason:
              body.role === 'moon'
                ? 'Moon has no pane; use Peek or Assist'
                : 'Agent has no pane; use Peek or Assist',
          }
        : { available: true, tooltip: 'Focus this agent in its workspace' };

  const pinAvailability: ActionAvailability = isDemo
    ? { available: false, reason: DEMO_UNAVAILABLE_REASON }
    : isReplay
      ? { available: false, reason: 'Return to Live before pinning an agent' }
      : body.pinned === null
        ? { available: false, reason: 'Pin state not reported by Herdr.' }
        : { available: true, tooltip: 'Pin agent to top of agent lists' };

  return {
    peek,
    assist,
    focus,
    pin: {
      label: body.pinned === true ? 'Unpin' : 'Pin',
      active: body.pinned === true,
      availability: pinAvailability,
    },
  };
}

const GITHUB_HTTPS_URL = /^https:\/\/github\.com\/[^\s/?#][^\s]*$/i;

export function externalUrlAction(
  url: string | null,
  mode: SnapshotMode,
  isReplay: boolean,
): ActionAvailability {
  if (mode === 'demo') {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (url === null) {
    return { available: false, reason: 'No URL recorded' };
  }
  if (!isValidGithubHttpsUrl(url)) {
    return { available: false, reason: 'Invalid GitHub URL' };
  }
  if (isReplay) {
    return {
      available: true,
      tooltip: 'Opens the current GitHub page. The card may have changed since this event.',
    };
  }
  return { available: true, tooltip: url };
}

export function attentionAssistAction(
  bodyPresent: boolean,
  mode: SnapshotMode,
  isReplay: boolean,
): ActionAvailability {
  if (mode === 'demo') {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (isReplay) {
    return { available: false, reason: 'Return to Live first' };
  }
  if (!bodyPresent) {
    return { available: false, reason: 'Open live terminal to answer' };
  }
  return { available: true, tooltip: 'Open live terminal to answer' };
}

function isValidGithubHttpsUrl(raw: string): boolean {
  return GITHUB_HTTPS_URL.test(raw);
}
