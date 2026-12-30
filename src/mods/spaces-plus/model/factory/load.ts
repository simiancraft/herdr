/**
 * Pure FactoryLoadState reducer and live board refresh policy.
 * Imports ONLY types from `../types.ts` (zero `herdr` or `gpui-kit` imports).
 */

import type { Factory } from '../types.ts';

interface LoadedFactory {
  factory: Factory;
  fetchedAtMs: number;
}

export type FactoryLoadState =
  | { kind: 'never-loaded' }
  | { kind: 'loading'; previous: LoadedFactory | null }
  | { kind: 'ready'; current: LoadedFactory }
  | { kind: 'stale'; current: LoadedFactory; failure: string }
  | { kind: 'failed'; failure: string };

export function beginFactoryLoad(state: FactoryLoadState): FactoryLoadState {
  switch (state.kind) {
    case 'never-loaded':
    case 'failed':
      return { kind: 'loading', previous: null };
    case 'loading':
      return { kind: 'loading', previous: state.previous };
    case 'ready':
    case 'stale':
      return { kind: 'loading', previous: state.current };
  }
}

export function completeFactoryLoad(factory: Factory, fetchedAtMs: number): FactoryLoadState {
  return {
    kind: 'ready',
    current: { factory, fetchedAtMs },
  };
}

export function failFactoryLoad(state: FactoryLoadState, failure: string): FactoryLoadState {
  switch (state.kind) {
    case 'ready':
    case 'stale':
      return { kind: 'stale', current: state.current, failure };
    case 'loading':
      if (state.previous !== null) {
        return { kind: 'stale', current: state.previous, failure };
      }
      return { kind: 'failed', failure };
    case 'never-loaded':
    case 'failed':
      return { kind: 'failed', failure };
  }
}

export const FACTORY_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/** Extracts the last complete Factory snapshot available in a FactoryLoadState, if any. */
export function activeLoadedFactory(state: FactoryLoadState): Factory | null {
  switch (state.kind) {
    case 'ready':
    case 'stale':
      return state.current.factory;
    case 'loading':
      return state.previous?.factory ?? null;
    case 'never-loaded':
    case 'failed':
      return null;
  }
}

/**
 * Decides whether a scheduled tick should start a live board refresh:
 * - Never without config, in demo mode, during herdr-app check, while hidden, or while in flight.
 * - Immediately on first open (`lastAttemptAtMs === null`), then at most every 5 minutes.
 */
export function shouldAutoRefreshFactory(opts: {
  hasConfig: boolean;
  demoMode: boolean;
  isChecking: boolean;
  isVisible: boolean;
  inFlight: boolean;
  lastAttemptAtMs: number | null;
  nowMs: number;
}): boolean {
  if (!opts.hasConfig || opts.demoMode || opts.isChecking || !opts.isVisible || opts.inFlight) {
    return false;
  }
  if (opts.lastAttemptAtMs === null) {
    return true;
  }
  return opts.nowMs - opts.lastAttemptAtMs >= FACTORY_REFRESH_INTERVAL_MS;
}

/** Decides whether a user-initiated or post-save refresh may start right now. */
export function canStartManualFactoryRefresh(opts: {
  hasConfig: boolean;
  demoMode: boolean;
  isChecking: boolean;
  inFlight: boolean;
}): boolean {
  return opts.hasConfig && !opts.demoMode && !opts.isChecking && !opts.inFlight;
}
