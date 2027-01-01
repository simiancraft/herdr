import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

type PlanetTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';
type PlanetAlert = { icon: string; quiet: boolean };
const attention: PlanetAlert = { icon: 'mods/simian-space/attention.svg', quiet: false };
const finished: PlanetAlert = { icon: 'mods/simian-space/finished.svg', quiet: true };

interface TestPlanetProps {
  id?: string;
  frameSize: number;
  diameter: number;
  surfaceSrc: string;
  cloudSrc?: string;
  ringSrc?: string;
  selectionRimDiameter?: number;
  selected?: boolean;
  alert?: PlanetAlert;
  tone: PlanetTone;
  orbital?: Record<string, unknown>;
  orbitalZone?: RecordedNode;
  disabled?: boolean;
  focused?: boolean;
  tooltip?: string;
  onClick?: (cx: unknown) => void;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { moonBody } = await importMod<{
  moonBody: (t: Record<string, string>, props: Record<string, unknown>) => RecordedNode;
}>('bodies/moon.ts');
const planetMod = await importMod<Record<string, unknown>>('bodies/planet.ts');
const planetBody = planetMod.planetBody as (
  t: Record<string, string>,
  props: TestPlanetProps,
) => RecordedNode;

const t = uiTokens();

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

function dispatchBubblingClick(chainInnerToOuter: readonly RecordedNode[]): {
  stopPropagationCount: number;
} {
  let stopped = false;
  let stopPropagationCount = 0;
  const cx = {
    ...makeFakeContext(),
    stop_propagation: () => {
      stopped = true;
      stopPropagationCount += 1;
    },
  };
  for (const node of chainInnerToOuter) {
    if (node.onClick !== null) {
      node.onClick({ click_count: 1 }, cx);
    }
    if (stopped) break;
  }
  return { stopPropagationCount };
}

function makeClickableParent(id: string, onClick: () => void, child: RecordedNode): RecordedNode {
  const parent = createNode('div');
  (parent.id as (name: string) => unknown)(id);
  (parent.on_click as (fn: () => void) => unknown)(onClick);
  (parent.child as (el: unknown) => unknown)(child);
  return parent;
}

describe('planetBody primitive', () => {
  test('exports strictly one runtime function', () => {
    const runtimeExports = Object.entries(planetMod)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name);
    expect(runtimeExports).toEqual(['planetBody']);
  });

  test('renders centered surface, optional cloud layer, and scaled ring artwork', () => {
    const bare = planetBody(t, {
      frameSize: 192,
      diameter: 136,
      surfaceSrc: 'mods/simian-space/planet-0.webp',
      tone: 'working',
    });
    expect(lastCallArg(bare, 'size')).toBe(192);
    expect(bare.childNodes).toHaveLength(1);
    const bareSurface = bare.childNodes[0] as RecordedNode;
    expect(bareSurface.kind).toBe('image');
    expect(bareSurface.srcPath).toBe('mods/simian-space/planet-0.webp');
    expect(lastCallArg(bareSurface, 'size')).toBe(136);
    expect(lastCallArg(bareSurface, 'top')).toBe(28);
    expect(lastCallArg(bareSurface, 'left')).toBe(28);

    const layered = planetBody(t, {
      frameSize: 200,
      diameter: 100,
      surfaceSrc: 'mods/simian-space/planet-1.webp',
      cloudSrc: 'mods/simian-space/clouds-11.webp',
      ringSrc: 'mods/simian-space/rings-9.png',
      tone: 'working',
    });
    expect(layered.childNodes).toHaveLength(3);
    expect(layered.childNodes[1]?.srcPath).toBe('mods/simian-space/clouds-11.webp');
    expect(lastCallArg(layered.childNodes[1] as RecordedNode, 'size')).toBe(100);
    expect(layered.childNodes[2]?.srcPath).toBe('mods/simian-space/rings-9.png');
    expect(lastCallArg(layered.childNodes[2] as RecordedNode, 'size')).toBe(180);
    expect(lastCallArg(layered.childNodes[2] as RecordedNode, 'top')).toBe(10);
    expect(lastCallArg(layered.childNodes[2] as RecordedNode, 'left')).toBe(10);
  });

  test('renders optional zoom selection rim for selected and unselected states', () => {
    const selected = planetBody(t, {
      frameSize: 520,
      diameter: 432,
      surfaceSrc: 'mods/simian-space/planet-2.webp',
      selectionRimDiameter: 500,
      selected: true,
      tone: 'working',
    });
    const unselected = planetBody(t, {
      frameSize: 520,
      diameter: 432,
      surfaceSrc: 'mods/simian-space/planet-2.webp',
      selectionRimDiameter: 500,
      selected: false,
      tone: 'working',
    });

    const selectedRim = selected.childNodes[1] as RecordedNode;
    const unselectedRim = unselected.childNodes[1] as RecordedNode;

    expect(lastCallArg(selectedRim, 'size')).toBe(500);
    expect(lastCallArg(selectedRim, 'left')).toBe(10);
    expect(lastCallArg(selectedRim, 'top')).toBe(10);
    expect(lastCallArg(selectedRim, 'border')).toBe(2);
    expect(lastCallArg(selectedRim, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(unselectedRim, 'border_color')).toBe(t.transparent);
  });

  test('renders every alert disc and tone color accurately', () => {
    const markCases: readonly {
      alert?: PlanetAlert;
      tone: PlanetTone;
      expectedSize: number | null;
      expectedSign: string;
    }[] = [
      { tone: 'working', expectedSize: null, expectedSign: '' },
      { alert: finished, tone: 'done', expectedSize: 18, expectedSign: '[finished]' },
      { alert: attention, tone: 'blocked', expectedSize: 22, expectedSign: '[attention]' },
    ];

    for (const c of markCases) {
      const node = planetBody(t, {
        frameSize: 192,
        diameter: 136,
        surfaceSrc: 'mods/simian-space/planet-0.webp',
        ...(c.alert ? { alert: c.alert } : {}),
        tone: c.tone,
      });
      if (c.expectedSize === null) {
        expect(node.childNodes).toHaveLength(1);
      } else {
        expect(node.childNodes).toHaveLength(2);
        const badge = node.childNodes[1] as RecordedNode;
        expect(badge.isAbsolute).toBe(true);
        expect(lastCallArg(badge, 'top')).toBe(5);
        expect(lastCallArg(badge, 'left')).toBe(5);
        expect(lastCallArg(badge, 'size')).toBe(c.expectedSize);
        expect(signsOf(badge)).toBe(c.expectedSign);
      }
    }

    const expectedColors: Record<PlanetTone, string | undefined> = {
      working: t.working,
      blocked: t.blocked,
      done: t.done,
      idle: t.idle,
      error: t.error,
      muted: t.textDim,
    };
    const tones: readonly PlanetTone[] = ['working', 'blocked', 'done', 'idle', 'error', 'muted'];
    for (const tone of tones) {
      const node = planetBody(t, {
        frameSize: 192,
        diameter: 136,
        surfaceSrc: 'mods/simian-space/planet-0.webp',
        alert: finished,
        tone,
      });
      const badge = node.childNodes[1] as RecordedNode;
      expect(lastCallArg(badge, 'bg')).toBe(expectedColors[tone]);
    }
  });

  test('composes orbital layers directly onto the single frame with zero wrapper div and non-bubbling moon clicks', () => {
    let moonClicks = 0;
    let cardClicks = 0;

    const moon = moonBody(t, {
      id: 'satellite-p1-m1',
      thumbSrc: 'mods/simian-space/thumb-1.png',
      diameter: 26,
      tone: 'blocked',
      alert: attention,
      left: 150,
      top: 24,
      onClick: () => {
        moonClicks += 1;
      },
    });
    const planet = planetBody(t, {
      frameSize: 192,
      diameter: 136,
      surfaceSrc: 'mods/simian-space/planet-0.webp',
      alert: attention,
      tone: 'blocked',
      orbital: {
        trackDiameter: 154,
        orbitSrc: 'mods/simian-space/orbit.svg',
        tone: 'blocked',
        emphasized: true,
        pulsing: false,
        reducedMotion: false,
        slots: [{ moonZone: moon }],
        overflow: {
          id: 'moon-request-p1',
          label: '1 moon',
          tone: 'blocked',
        },
      },
    });
    const card = makeClickableParent(
      'peer-col-p1',
      () => {
        cardClicks += 1;
      },
      planet,
    );

    // Exact flat child order directly under planet frame: surface, orbit svg, alert badge, moon, overflow pill.
    expect(planet.childNodes).toHaveLength(5);
    expect(planet.childNodes[0]?.kind).toBe('image');
    expect(planet.childNodes[1]?.kind).toBe('svg');
    expect(signsOf(planet.childNodes[2] as RecordedNode)).toBe('[attention]');
    expect(planet.childNodes[3]?.idName).toBe('satellite-p1-m1');
    expect(planet.childNodes[4]?.idName).toBe('moon-request-p1');

    const mountedMoon = findById(card, 'satellite-p1-m1');
    expect(mountedMoon).not.toBeNull();
    const { stopPropagationCount } = dispatchBubblingClick([
      mountedMoon as RecordedNode,
      planet,
      card,
    ]);
    expect(moonClicks).toBe(1);
    expect(stopPropagationCount).toBe(1);
    expect(cardClicks).toBe(0);
  });

  test('supports disabled state, keyboard focus mark, tooltip, and non-bubbling click when interactive', () => {
    let planetClicks = 0;
    let outerClicks = 0;

    const active = planetBody(t, {
      id: 'planet-clickable',
      frameSize: 192,
      diameter: 136,
      surfaceSrc: 'mods/simian-space/planet-3.webp',
      tone: 'done',
      focused: true,
      tooltip: 'Lead agent',
      onClick: () => {
        planetClicks += 1;
      },
    });
    const outer = makeClickableParent(
      'outer-surface',
      () => {
        outerClicks += 1;
      },
      active,
    );

    expect(active.tooltipText).toBe('Lead agent');
    expect(findById(active, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(active, 'role')).toBe('button');

    const { stopPropagationCount } = dispatchBubblingClick([active, outer]);
    expect(planetClicks).toBe(1);
    expect(stopPropagationCount).toBe(1);
    expect(outerClicks).toBe(0);

    const disabled = planetBody(t, {
      id: 'planet-disabled',
      frameSize: 192,
      diameter: 136,
      surfaceSrc: 'mods/simian-space/planet-3.webp',
      tone: 'idle',
      disabled: true,
      onClick: () => {
        planetClicks += 1;
      },
    });
    expect(lastCallArg(disabled, 'opacity')).toBe(0.45);
    expect(disabled.onClick).toBeNull();
    expect(hasCall(disabled, 'cursor_pointer')).toBe(false);
  });

  test('imports nothing from model/, io/, marks/, views/, or herdr', () => {
    const source = readFileSync(
      join(import.meta.dir, '../../../../src/mods/simian-space/bodies/planet.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:model|io|marks|views)\//);
    expect(source).not.toMatch(/from\s+['"]herdr['"]/);
  });
});
