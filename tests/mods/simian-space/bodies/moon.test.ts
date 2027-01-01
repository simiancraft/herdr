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

type MoonTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';
type MoonAlert = { icon: string; quiet: boolean };
const attention: MoonAlert = { icon: 'mods/simian-space/attention.svg', quiet: false };
const finished: MoonAlert = { icon: 'mods/simian-space/finished.svg', quiet: true };

interface TestMoonProps {
  id?: string;
  thumbSrc: string;
  diameter: number;
  tone: MoonTone;
  alert?: MoonAlert;
  selected?: boolean;
  disabled?: boolean;
  focused?: boolean;
  tooltip?: string;
  left?: number;
  top?: number;
  onClick?: (cx: unknown) => void;
}

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const moonMod = await importMod<Record<string, unknown>>('bodies/moon.ts');
const moonBody = moonMod.moonBody as (
  t: Record<string, string>,
  props: TestMoonProps,
) => RecordedNode;

const t = uiTokens();

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

/** Dispatches a simulated click from inner to outer, honoring `cx.stop_propagation()`. */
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

describe('moonBody primitive', () => {
  test('exports strictly one runtime function', () => {
    const runtimeExports = Object.entries(moonMod)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name);
    expect(runtimeExports).toEqual(['moonBody']);
  });

  test('maps every closed tone to its expected status ring color', () => {
    const expected: Record<MoonTone, string | undefined> = {
      working: t.working,
      blocked: t.blocked,
      done: t.done,
      idle: t.idle,
      error: t.error,
      muted: t.textDim,
    };
    const tones: readonly MoonTone[] = ['working', 'blocked', 'done', 'idle', 'error', 'muted'];

    for (const tone of tones) {
      const node = moonBody(t, {
        id: `moon-${tone}`,
        thumbSrc: 'mods/simian-space/thumb-0.png',
        diameter: 26,
        tone,
      });
      const innerDisc = node.childNodes[0];
      expect(innerDisc).toBeDefined();
      expect(lastCallArg(innerDisc as RecordedNode, 'border_color')).toBe(expected[tone]);
    }
  });

  test('renders inner disc sizing, border weight, and corner disc for each alert', () => {
    const cases: readonly {
      alert?: MoonAlert;
      tone: MoonTone;
      borderWidth: number;
      thumbSize: number;
      sign: string;
    }[] = [
      { tone: 'working', borderWidth: 1, thumbSize: 18, sign: '' },
      { alert: attention, tone: 'blocked', borderWidth: 2, thumbSize: 16, sign: '[attention]' },
      { alert: finished, tone: 'done', borderWidth: 1, thumbSize: 18, sign: '[finished]' },
    ];

    for (const c of cases) {
      const node = moonBody(t, {
        id: `moon-alert-${c.tone}`,
        thumbSrc: 'mods/simian-space/thumb-2.png',
        diameter: 26,
        tone: c.tone,
        ...(c.alert ? { alert: c.alert } : {}),
      });
      expect(lastCallArg(node, 'size')).toBe(26);
      expect(lastCallArg(node, 'rounded')).toBe(13);
      expect(lastCallArg(node, 'border')).toBe(2);

      const innerDisc = node.childNodes[0];
      expect(innerDisc).toBeDefined();
      expect(lastCallArg(innerDisc as RecordedNode, 'size')).toBe(20);
      expect(lastCallArg(innerDisc as RecordedNode, 'border')).toBe(c.borderWidth);

      const thumb = innerDisc?.childNodes[0];
      expect(thumb).toBeDefined();
      expect(thumb?.kind).toBe('image');
      expect(thumb?.srcPath).toBe('mods/simian-space/thumb-2.png');
      expect(lastCallArg(thumb as RecordedNode, 'size')).toBe(c.thumbSize);

      if (c.alert === undefined) {
        expect(node.childNodes).toHaveLength(1);
      } else {
        expect(node.childNodes).toHaveLength(2);
        const badge = node.childNodes[1];
        expect(badge?.isAbsolute).toBe(true);
        expect(lastCallArg(badge as RecordedNode, 'size')).toBe(14);
        expect(signsOf(badge as RecordedNode)).toBe(c.sign);
      }
    }
  });

  test('applies absolute left and top before sizing calls when coordinates are provided', () => {
    const positioned = moonBody(t, {
      id: 'moon-pos',
      thumbSrc: 'mods/simian-space/thumb-0.png',
      diameter: 26,
      tone: 'working',
      left: 142,
      top: 18,
      focused: true,
      onClick: () => {},
    });

    expect(positioned.isAbsolute).toBe(true);
    expect(positioned.calls[0]?.method).toBe('left');
    expect(positioned.calls[0]?.args).toEqual([142]);
    expect(positioned.calls[1]?.method).toBe('top');
    expect(positioned.calls[1]?.args).toEqual([18]);
    expect(positioned.calls[2]?.method).toBe('size');
    expect(findById(positioned, 'keyboard-focus-mark')).not.toBeNull();
  });

  test('scales cleanly for zoom diameter (46 px)', () => {
    const node = moonBody(t, {
      thumbSrc: 'mods/simian-space/thumb-4.png',
      diameter: 46,
      tone: 'done',
    });
    const innerDisc = node.childNodes[0];
    const thumb = innerDisc?.childNodes[0];
    expect(lastCallArg(node, 'size')).toBe(46);
    expect(lastCallArg(innerDisc as RecordedNode, 'size')).toBe(40);
    expect(lastCallArg(thumb as RecordedNode, 'size')).toBe(38);
  });

  test('composes selected ring independently from tone and alert', () => {
    const selectedAlert = moonBody(t, {
      thumbSrc: 'mods/simian-space/thumb-1.png',
      diameter: 26,
      tone: 'blocked',
      alert: attention,
      selected: true,
    });
    const unselectedAlert = moonBody(t, {
      thumbSrc: 'mods/simian-space/thumb-1.png',
      diameter: 26,
      tone: 'blocked',
      alert: attention,
      selected: false,
    });

    expect(lastCallArg(selectedAlert, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(unselectedAlert, 'border_color')).toBe(t.transparent);
    expect(signsOf(selectedAlert)).toBe('[attention]');
  });

  test('stops click propagation so clicking an inner moon does not trigger a parent card', () => {
    let moonClicks = 0;
    let parentClicks = 0;

    const moon = moonBody(t, {
      id: 'moon-child',
      thumbSrc: 'mods/simian-space/thumb-0.png',
      diameter: 26,
      tone: 'working',
      tooltip: 'Helper · Working',
      onClick: () => {
        moonClicks += 1;
      },
    });
    const parentCard = makeClickableParent(
      'parent-planet-card',
      () => {
        parentClicks += 1;
      },
      moon,
    );

    const inner = findById(parentCard, 'moon-child');
    expect(inner).not.toBeNull();
    expect(inner?.tooltipText).toBe('Helper · Working');
    expect(hasCall(inner as RecordedNode, 'cursor_pointer')).toBe(true);
    expect(hasCall(inner as RecordedNode, 'hover')).toBe(true);

    const { stopPropagationCount } = dispatchBubblingClick([inner as RecordedNode, parentCard]);
    expect(moonClicks).toBe(1);
    expect(stopPropagationCount).toBe(1);
    expect(parentClicks).toBe(0);
  });

  test('suppresses pointer interaction and dims when disabled, while keeping tooltip', () => {
    let clicked = 0;
    const node = moonBody(t, {
      id: 'moon-disabled',
      thumbSrc: 'mods/simian-space/thumb-3.png',
      diameter: 26,
      tone: 'idle',
      disabled: true,
      tooltip: 'Unavailable helper',
      onClick: () => {
        clicked += 1;
      },
    });

    expect(lastCallArg(node, 'opacity')).toBe(0.45);
    expect(hasCall(node, 'cursor_pointer')).toBe(false);
    expect(hasCall(node, 'hover')).toBe(false);
    expect(node.onClick).toBeNull();
    expect(node.tooltipText).toBe('Unavailable helper');
    expect(clicked).toBe(0);
  });

  test('omits pointer affordances when rendered statically without onClick', () => {
    const node = moonBody(t, {
      thumbSrc: 'mods/simian-space/thumb-0.png',
      diameter: 26,
      tone: 'done',
    });
    expect(hasCall(node, 'cursor_pointer')).toBe(false);
    expect(hasCall(node, 'hover')).toBe(false);
    expect(node.onClick).toBeNull();
  });

  test('applies keyboard focus mark only when focused is true', () => {
    const unfocused = moonBody(t, {
      id: 'moon-unfocused',
      thumbSrc: 'mods/simian-space/thumb-0.png',
      diameter: 26,
      tone: 'working',
      focused: false,
      onClick: () => {},
    });
    const focused = moonBody(t, {
      id: 'moon-focused',
      thumbSrc: 'mods/simian-space/thumb-0.png',
      diameter: 26,
      tone: 'working',
      focused: true,
      onClick: () => {},
    });

    expect(findById(unfocused, 'keyboard-focus-mark')).toBeNull();
    expect(hasCall(unfocused, 'aria_active_descendant')).toBe(false);

    expect(findById(focused, 'keyboard-focus-mark')).not.toBeNull();
    expect(hasCall(focused, 'aria_active_descendant')).toBe(true);
    expect(lastCallArg(focused, 'role')).toBe('button');
  });

  test('imports nothing from model/, io/, marks/, views/, or herdr', () => {
    const source = readFileSync(
      join(import.meta.dir, '../../../../src/mods/simian-space/bodies/moon.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:model|io|marks|views)\//);
    expect(source).not.toMatch(/from\s+['"]herdr['"]/);
  });
});
