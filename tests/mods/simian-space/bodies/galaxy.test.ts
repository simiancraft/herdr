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
} from '../kit-standin.ts';

await installKitStandin();

type GalaxyTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';

interface TestGalaxyProps {
  id?: string;
  diameter: number;
  discSrc: string;
  orbitSrc?: string;
  tone?: GalaxyTone;
  selected?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  focused?: boolean;
  tooltip?: string;
  overlayZone?: RecordedNode;
  onClick?: (cx: unknown) => void;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const galaxyMod = await importMod<Record<string, unknown>>('bodies/galaxy.ts');
const galaxyBody = galaxyMod.galaxyBody as (
  t: Record<string, string>,
  props: TestGalaxyProps,
) => RecordedNode;
const { orbitalRing } = await importMod<{
  orbitalRing: (t: Record<string, string>, props: Record<string, unknown>) => RecordedNode;
}>('bodies/orbital.ts');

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

describe('galaxyBody primitive', () => {
  test('exports strictly one runtime function', () => {
    const runtimeExports = Object.entries(galaxyMod)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name);
    expect(runtimeExports).toEqual(['galaxyBody']);
  });

  test('renders exact disc and perimeter orbit SVG shape for connected and dimmed machines', () => {
    const connected = galaxyBody(t, {
      diameter: 240,
      discSrc: 'mods/simian-space/galaxy.webp',
      orbitSrc: 'mods/simian-space/orbit.svg',
      selected: false,
      dimmed: false,
    });

    expect(connected.kind).toBe('div');
    expect(lastCallArg(connected, 'size')).toBe(240);
    expect(hasCall(connected, 'relative')).toBe(true);
    expect(hasCall(connected, 'flex_none')).toBe(true);
    expect(connected.childNodes).toHaveLength(2);

    const discImg = connected.childNodes[0] as RecordedNode;
    expect(discImg.kind).toBe('image');
    expect(discImg.srcPath).toBe('mods/simian-space/galaxy.webp');
    expect(lastCallArg(discImg, 'size')).toBe(240);
    expect(lastCallArg(discImg, 'opacity')).toBe(1);

    const orbitSvg = connected.childNodes[1] as RecordedNode;
    expect(orbitSvg.kind).toBe('svg');
    expect(orbitSvg.srcPath).toBe('mods/simian-space/orbit.svg');
    expect(orbitSvg.isAbsolute).toBe(true);
    expect(hasCall(orbitSvg, 'inset_0')).toBe(true);
    expect(lastCallArg(orbitSvg, 'size')).toBe(240);
    expect(lastCallArg(orbitSvg, 'text_color')).toBe(t.textMuted);
    expect(lastCallArg(orbitSvg, 'opacity')).toBe(0.36);

    const dimmed = galaxyBody(t, {
      diameter: 240,
      discSrc: 'mods/simian-space/galaxy-14.webp',
      orbitSrc: 'mods/simian-space/orbit.svg',
      selected: true,
      dimmed: true,
    });
    const dimmedImg = dimmed.childNodes[0] as RecordedNode;
    const selectedSvg = dimmed.childNodes[1] as RecordedNode;
    expect(lastCallArg(dimmedImg, 'opacity')).toBe(0.32);
    expect(lastCallArg(selectedSvg, 'text_color')).toBe(t.cyan);
    expect(lastCallArg(selectedSvg, 'opacity')).toBe(0.77);
  });

  test('maps every closed resting tone on the perimeter orbit ring', () => {
    const expected: Record<GalaxyTone, string | undefined> = {
      working: t.working,
      blocked: t.blocked,
      done: t.done,
      idle: t.idle,
      error: t.error,
      muted: t.textMuted,
    };
    const tones: readonly GalaxyTone[] = ['working', 'blocked', 'done', 'idle', 'error', 'muted'];

    for (const tone of tones) {
      const node = galaxyBody(t, {
        diameter: 180,
        discSrc: 'mods/simian-space/galaxy.webp',
        orbitSrc: 'mods/simian-space/orbit.svg',
        tone,
        selected: false,
      });
      const orbitSvg = node.childNodes[1] as RecordedNode;
      expect(lastCallArg(orbitSvg, 'text_color')).toBe(expected[tone]);
    }
  });

  test('renders bare disc without orbit SVG and mounts optional overlayZone at inset_0', () => {
    const ring = orbitalRing(t, {
      frameSize: 118,
      trackDiameter: 86,
      tone: 'subtle',
    });
    const systemDisc = galaxyBody(t, {
      diameter: 118,
      discSrc: 'mods/simian-space/system.png',
      overlayZone: ring,
    });

    expect(systemDisc.childNodes).toHaveLength(2);
    expect(systemDisc.childNodes[0]?.kind).toBe('image');
    expect(systemDisc.childNodes[0]?.srcPath).toBe('mods/simian-space/system.png');
    const overlay = systemDisc.childNodes[1] as RecordedNode;
    expect(overlay.isAbsolute).toBe(true);
    expect(hasCall(overlay, 'inset_0')).toBe(true);
  });

  test('handles focus mark, disabled state, tooltip, and non-bubbling clicks', () => {
    let discClicks = 0;
    let parentClicks = 0;

    const active = galaxyBody(t, {
      id: 'galaxy-local',
      diameter: 200,
      discSrc: 'mods/simian-space/galaxy.webp',
      orbitSrc: 'mods/simian-space/orbit.svg',
      focused: true,
      tooltip: 'Local machine',
      onClick: () => {
        discClicks += 1;
      },
    });
    const parent = makeClickableParent(
      'universe-stage',
      () => {
        parentClicks += 1;
      },
      active,
    );

    expect(active.tooltipText).toBe('Local machine');
    expect(findById(active, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(active, 'role')).toBe('button');

    const { stopPropagationCount } = dispatchBubblingClick([active, parent]);
    expect(discClicks).toBe(1);
    expect(stopPropagationCount).toBe(1);
    expect(parentClicks).toBe(0);

    const disabled = galaxyBody(t, {
      id: 'galaxy-disabled',
      diameter: 200,
      discSrc: 'mods/simian-space/galaxy.webp',
      disabled: true,
      onClick: () => {
        discClicks += 1;
      },
    });
    expect(lastCallArg(disabled, 'opacity')).toBe(0.45);
    expect(disabled.onClick).toBeNull();
    expect(hasCall(disabled, 'cursor_pointer')).toBe(false);
    expect(findById(disabled, 'keyboard-focus-mark')).toBeNull();
  });

  test('imports nothing from model/, io/, marks/, views/, or herdr', () => {
    const source = readFileSync(
      join(import.meta.dir, '../../../../src/mods/simian-space/bodies/galaxy.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:model|io|marks|views)\//);
    expect(source).not.toMatch(/from\s+['"]herdr['"]/);
  });
});
