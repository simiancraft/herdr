/**
 * Pure FactoryLoadState reducer for registered factory board views.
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
