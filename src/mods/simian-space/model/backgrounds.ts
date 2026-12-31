import { isRecord } from './guards.ts';
import type { Camera } from './nav/state.ts';
import type { TopTab } from './types.ts';

export const screens = ['universe', 'tree', 'factories', 'agents', 'events', 'settings'] as const;
export const places = ['machine', 'system', 'factory'] as const;
type Scene = 'cinder' | 'cygnus' | 'plain';
export type Backgrounds = Record<TopTab, Scene> &
  Record<(typeof places)[number], boolean> & { reducedMotion: boolean };

/** Returns true when `raw` is absent or parses to a plain object, false when it is damaged. */
export function backgroundsReadable(raw: string | null): boolean {
  if (raw === null || raw === '') return true;
  try {
    const data: unknown = JSON.parse(raw);
    return isRecord(data);
  } catch {
    return false;
  }
}

export function readBackgrounds(raw: string | null): Backgrounds {
  const prefs: Backgrounds = {
    universe: 'cinder',
    tree: 'cinder',
    factories: 'cinder',
    agents: 'cinder',
    events: 'cinder',
    settings: 'cinder',
    machine: true,
    system: true,
    factory: true,
    reducedMotion: false,
  };
  if (!raw) return prefs;
  try {
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === 'object') {
      for (const [key, value] of Object.entries(data)) {
        for (const tab of screens)
          if (tab === key && (value === 'plain' || value === 'cinder' || value === 'cygnus'))
            prefs[tab] = value;
        for (const kind of [...places, 'reducedMotion'] as const)
          if (kind === key && typeof value === 'boolean') prefs[kind] = value;
      }
    }
  } catch {
    /* A damaged file falls back to the original skies. */
  }
  return prefs;
}

export function ownSky(camera: Camera, prefs: Backgrounds): boolean {
  if (camera.tab === 'factories') return camera.factoryId !== null && prefs.factory;
  if (camera.tab !== 'universe' || camera.scale === 'all') return false;
  return camera.scale === 'galaxy' ? prefs.machine : camera.systemId !== null && prefs.system;
}
