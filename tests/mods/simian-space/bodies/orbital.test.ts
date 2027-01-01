import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  collectText,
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

type OrbitalTone =
  'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted' | 'subtle' | 'accent';

interface TestOrbitalSlot {
  readonly left?: number;
  readonly top?: number;
  readonly moonZone: RecordedNode;
}

interface TestOrbitalOverflow {
  id?: string;
  label: string;
  badge?: { icon: string; text: string };
  tone?: OrbitalTone;
  tooltip?: string;
  disabled?: boolean;
  focused?: boolean;
  onClick?: (cx: unknown) => void;
}

interface TestOrbitalProps {
  frameSize: number;
  trackDiameter: number;
  orbitSrc?: string;
  tone?: OrbitalTone;
  emphasized?: boolean;
  pulsing?: boolean;
  reducedMotion?: boolean;
  selectionRimDiameter?: number;
  selected?: boolean;
  capacity?: number;
  slots?: readonly TestOrbitalSlot[];
  frameZone?: RecordedNode;
  centerZone?: RecordedNode;
  badgeZone?: RecordedNode;
  overflowZone?: RecordedNode;
  overflow?: TestOrbitalOverflow;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { moonBody } = await importMod<{
  moonBody: (t: Record<string, string>, props: Record<string, unknown>) => RecordedNode;
}>('bodies/moon.ts');
const orbitalMod = await importMod<Record<string, unknown>>('bodies/orbital.ts');
const orbitalRing = orbitalMod.orbitalRing as (
  t: Record<string, string>,
  props: TestOrbitalProps,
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

function makeDivWithId(id: string, text?: string): RecordedNode {
  const node = createNode('div');
  (node.id as (name: string) => unknown)(id);
  if (text !== undefined) {
    (node.child as (value: string) => unknown)(text);
  }
  return node;
}

function makeClickableParent(id: string, onClick: () => void, child: RecordedNode): RecordedNode {
  const parent = createNode('div');
  (parent.id as (name: string) => unknown)(id);
  (parent.on_click as (fn: () => void) => unknown)(onClick);
  (parent.child as (el: unknown) => unknown)(child);
  return parent;
}

function makeSlot(
  id: string,
  left: number,
  top: number,
  onClick?: (cx: unknown) => void,
): TestOrbitalSlot {
  const moon = moonBody(t, {
    id,
    thumbSrc: 'mods/simian-space/thumb-0.png',
    diameter: 26,
    tone: 'working',
    ...(onClick !== undefined ? { onClick } : {}),
  });
  return { left, top, moonZone: moon };
}

describe('orbitalRing primitive', () => {
  test('exports strictly one runtime function', () => {
    const runtimeExports = Object.entries(orbitalMod)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name);
    expect(runtimeExports).toEqual(['orbitalRing']);
  });

  test('renders centered SVG track across every closed tone', () => {
    const expected: Record<OrbitalTone, string | undefined> = {
      working: t.working,
      blocked: t.blocked,
      done: t.done,
      idle: t.idle,
      error: t.error,
      muted: t.textMuted,
      subtle: t.borderStrong,
      accent: t.cyan,
    };
    const tones: readonly OrbitalTone[] = [
      'working',
      'blocked',
      'done',
      'idle',
      'error',
      'muted',
      'subtle',
      'accent',
    ];

    for (const tone of tones) {
      const ring = orbitalRing(t, {
        frameSize: 192,
        trackDiameter: 154,
        orbitSrc: 'mods/simian-space/orbit.svg',
        tone,
      });
      const track = ring.childNodes[0];
      expect(track?.kind).toBe('svg');
      expect(track?.srcPath).toBe('mods/simian-space/orbit.svg');
      expect(track?.isAbsolute).toBe(true);
      expect(lastCallArg(track as RecordedNode, 'left')).toBe(19);
      expect(lastCallArg(track as RecordedNode, 'top')).toBe(19);
      expect(lastCallArg(track as RecordedNode, 'size')).toBe(154);
      expect(lastCallArg(track as RecordedNode, 'text_color')).toBe(expected[tone]);
      expect(lastCallArg(track as RecordedNode, 'opacity')).toBe(0.65);
    }
  });

  test('draws a centered 1 px hairline track when orbitSrc is omitted', () => {
    const ring = orbitalRing(t, {
      frameSize: 118,
      trackDiameter: 86,
      tone: 'subtle',
    });
    const track = ring.childNodes[0];
    expect(track?.kind).toBe('div');
    expect(track?.isAbsolute).toBe(true);
    expect(lastCallArg(track as RecordedNode, 'top')).toBe(16);
    expect(lastCallArg(track as RecordedNode, 'left')).toBe(16);
    expect(lastCallArg(track as RecordedNode, 'size')).toBe(86);
    expect(lastCallArg(track as RecordedNode, 'rounded')).toBe(43);
    expect(lastCallArg(track as RecordedNode, 'border')).toBe(1);
    expect(lastCallArg(track as RecordedNode, 'border_color')).toBe(t.borderStrong);
  });

  test('applies emphasis opacity and respects pulsing versus reducedMotion', () => {
    const pulsingRing = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      tone: 'working',
      emphasized: true,
      pulsing: true,
      reducedMotion: false,
    });
    const reducedRing = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      tone: 'working',
      emphasized: false,
      pulsing: true,
      reducedMotion: true,
    });
    const stillRing = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      tone: 'working',
      pulsing: false,
      reducedMotion: false,
    });

    const pulsingTrack = pulsingRing.childNodes[0] as RecordedNode;
    const reducedTrack = reducedRing.childNodes[0] as RecordedNode;
    const stillTrack = stillRing.childNodes[0] as RecordedNode;

    expect(lastCallArg(pulsingTrack, 'opacity')).toBe(1);
    expect(hasCall(pulsingTrack, 'loop')).toBe(true);
    const loopCall = pulsingTrack.calls.find((c) => c.method === 'loop');
    expect(loopCall?.args).toEqual(['opacity', { from: 0.45, to: 1, period: 2600 }]);

    expect(lastCallArg(reducedTrack, 'opacity')).toBe(0.65);
    expect(hasCall(reducedTrack, 'loop')).toBe(false);
    expect(hasCall(stillTrack, 'loop')).toBe(false);
  });

  test('mounts directly onto frameZone with zero extra wrapper and places badgeZone between track and moons', () => {
    const hostFrame = makeDivWithId('host-frame');
    const badge = makeDivWithId('planet-alert-badge', '!');
    const prePositionedMoon = moonBody(t, {
      id: 'pre-positioned-moon',
      thumbSrc: 'mods/simian-space/thumb-1.png',
      diameter: 26,
      tone: 'working',
      left: 44,
      top: 12,
    });

    const result = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      frameZone: hostFrame,
      badgeZone: badge,
      slots: [{ moonZone: prePositionedMoon }],
    });

    expect(result).toBe(hostFrame);
    expect(result.childNodes).toHaveLength(3);
    expect(result.childNodes[0]?.kind).toBe('svg');
    expect(result.childNodes[1]?.idName).toBe('planet-alert-badge');
    const mountedMoon = result.childNodes[2] as RecordedNode;
    expect(mountedMoon.idName).toBe('pre-positioned-moon');
    expect(mountedMoon.calls.filter((c) => c.method === 'left')).toHaveLength(1);
  });

  test('mounts centerZone behind optional selection rim, track, and positioned moons', () => {
    const center = makeDivWithId('center-disc');
    const ring = orbitalRing(t, {
      frameSize: 200,
      trackDiameter: 160,
      orbitSrc: 'mods/simian-space/orbit.svg',
      selectionRimDiameter: 172,
      selected: true,
      centerZone: center,
      slots: [makeSlot('m-1', 12, 34)],
    });

    expect(ring.childNodes[0]?.idName).toBe('center-disc');
    const rim = ring.childNodes[1] as RecordedNode;
    expect(lastCallArg(rim, 'size')).toBe(172);
    expect(lastCallArg(rim, 'left')).toBe(14);
    expect(lastCallArg(rim, 'top')).toBe(14);
    expect(lastCallArg(rim, 'border_color')).toBe(t.cyan);

    expect(ring.childNodes[2]?.kind).toBe('svg');

    const moon = ring.childNodes[3] as RecordedNode;
    expect(moon.idName).toBe('m-1');
    expect(moon.isAbsolute).toBe(true);
    expect(lastCallArg(moon, 'left')).toBe(12);
    expect(lastCallArg(moon, 'top')).toBe(34);
  });

  test('caps rendered moons at capacity and shows automatic overflow count when no overflow is supplied', () => {
    const slots = [
      makeSlot('m-1', 10, 10),
      makeSlot('m-2', 50, 10),
      makeSlot('m-3', 90, 10),
      makeSlot('m-4', 130, 10),
      makeSlot('m-5', 160, 10),
    ];

    const ring = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      capacity: 3,
      slots,
    });

    expect(findById(ring, 'm-1')).not.toBeNull();
    expect(findById(ring, 'm-2')).not.toBeNull();
    expect(findById(ring, 'm-3')).not.toBeNull();
    expect(findById(ring, 'm-4')).toBeNull();
    expect(findById(ring, 'm-5')).toBeNull();
    expect(collectText(ring)).toContain('+2');
  });

  test('renders structured overflow pill with badge, tooltip, focus mark, and non-bubbling click', () => {
    let overflowClicks = 0;
    let moonClicks = 0;
    let parentClicks = 0;

    const ring = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      capacity: 2,
      slots: [
        makeSlot('sat-1', 20, 30, () => {
          moonClicks += 1;
        }),
      ],
      overflow: {
        id: 'moon-request-p1',
        label: '3 moons',
        badge: { icon: 'mods/simian-space/attention.svg', text: '1' },
        tone: 'blocked',
        tooltip: '3 moons · 1 needs you',
        focused: true,
        onClick: () => {
          overflowClicks += 1;
        },
      },
    });

    const parentCard = makeClickableParent(
      'card-wrapper',
      () => {
        parentClicks += 1;
      },
      ring,
    );

    const pill = findById(parentCard, 'moon-request-p1');
    expect(pill).not.toBeNull();
    expect(pill?.isAbsolute).toBe(true);
    expect(pill?.tooltipText).toBe('3 moons · 1 needs you');
    expect(lastCallArg(pill as RecordedNode, 'text_color')).toBe(t.blocked);
    expect(signsOf(pill as RecordedNode)).toBe('3 moons [attention] 1');
    expect(findById(pill as RecordedNode, 'keyboard-focus-mark')).not.toBeNull();

    const overflowDispatch = dispatchBubblingClick([pill as RecordedNode, parentCard]);
    expect(overflowClicks).toBe(1);
    expect(overflowDispatch.stopPropagationCount).toBe(1);
    expect(parentClicks).toBe(0);

    const moon = findById(parentCard, 'sat-1');
    expect(moon).not.toBeNull();
    const moonDispatch = dispatchBubblingClick([moon as RecordedNode, parentCard]);
    expect(moonClicks).toBe(1);
    expect(moonDispatch.stopPropagationCount).toBe(1);
    expect(parentClicks).toBe(0);
  });

  test('disables overflow pill clicks when overflow.disabled is true', () => {
    let clicked = 0;
    const ring = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      overflow: {
        id: 'overflow-disabled',
        label: '2 moons',
        disabled: true,
        onClick: () => {
          clicked += 1;
        },
      },
    });

    const pill = findById(ring, 'overflow-disabled') as RecordedNode;
    expect(pill).not.toBeNull();
    expect(pill.onClick).toBeNull();
    expect(hasCall(pill, 'cursor_pointer')).toBe(false);
    expect(lastCallArg(pill, 'opacity')).toBe(0.45);
    expect(clicked).toBe(0);
  });

  test('prefers custom overflowZone anchored at bottom-right over overflow props', () => {
    const custom = makeDivWithId('custom-overflow', 'All helpers');
    const ring = orbitalRing(t, {
      frameSize: 192,
      trackDiameter: 154,
      orbitSrc: 'mods/simian-space/orbit.svg',
      overflowZone: custom,
      overflow: { id: 'ignored-overflow', label: 'ignored' },
    });

    const mounted = findById(ring, 'custom-overflow');
    expect(mounted).not.toBeNull();
    expect(mounted?.isAbsolute).toBe(true);
    expect(lastCallArg(mounted as RecordedNode, 'bottom')).toBe(0);
    expect(lastCallArg(mounted as RecordedNode, 'right')).toBe(0);
    expect(findById(ring, 'ignored-overflow')).toBeNull();
  });

  test('imports nothing from model/, io/, marks/, views/, or herdr', () => {
    const source = readFileSync(
      join(import.meta.dir, '../../../../src/mods/simian-space/bodies/orbital.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:model|io|marks|views)\//);
    expect(source).not.toMatch(/from\s+['"]herdr['"]/);
  });
});
