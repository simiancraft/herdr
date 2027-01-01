import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { badge } = await importMod<{
  badge: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/badge.ts');

const ALL_TONES = [
  'neutral',
  'muted',
  'dim',
  'cyan',
  'link',
  'success',
  'warning',
  'info',
  'idle',
  'danger',
  'amber',
  'rose',
  'violet',
  'slate',
  'indigo',
  'gold',
  'mint',
] as const;

describe('ui/badge primitive', () => {
  test('renders every tone via closed lookup table with non-empty border and text colors', () => {
    const t = uiTokens();
    for (const tone of ALL_TONES) {
      const node = badge(t, { tone, label: tone.toUpperCase() });
      expect(typeof lastCallArg(node, 'border_color')).toBe('string');
      expect(typeof lastCallArg(node, 'text_color')).toBe('string');
      expect(typeof lastCallArg(node, 'bg')).toBe('string');
      expect(collectText(node)).toEqual([tone.toUpperCase()]);
    }
  });

  test('supports subtle, outline, solid, chip, and soft variants', () => {
    const t = uiTokens();

    const subtle = badge(t, { tone: 'success', variant: 'subtle', label: 'Working' });
    expect(lastCallArg(subtle, 'bg')).toBe(t.workingFill);
    expect(lastCallArg(subtle, 'border_color')).toBe(t.working);
    expect(lastCallArg(subtle, 'text_color')).toBe(t.working);
    expect(subtle.calls.some((c) => c.method === 'font_semibold')).toBe(true);

    const outline = badge(t, { tone: 'warning', variant: 'outline', label: 'PERMISSION' });
    expect(lastCallArg(outline, 'bg')).toBeUndefined();
    expect(lastCallArg(outline, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(outline, 'text_color')).toBe(t.blocked);

    const solid = badge(t, { tone: 'indigo', variant: 'solid', label: 'INSPECTING' });
    expect(lastCallArg(solid, 'bg')).toBe(t.eventInspection);
    expect(lastCallArg(solid, 'text_color')).toBe(t.onAccent);

    const chip = badge(t, { tone: 'link', variant: 'chip', label: 'Parent' });
    expect(lastCallArg(chip, 'h')).toBe(20);
    expect(chip.calls.some((c) => c.method === 'font_semibold')).toBe(false);

    const soft = badge(t, { tone: 'gold', variant: 'soft', size: 'tag', label: 'TAG' });
    expect(lastCallArg(soft, 'bg')).toBe(t.familyFill);
    expect(lastCallArg(soft, 'border_color')).toBeUndefined();
    expect(lastCallArg(soft, 'text_color')).toBe(t.familyHighlight);
  });

  test('supports xs, sm, and md sizes independently of tone and variant', () => {
    const t = uiTokens();
    const xs = badge(t, { size: 'xs', label: 'XS' });
    const sm = badge(t, { size: 'sm', label: 'SM' });
    const md = badge(t, { size: 'md', label: 'MD' });

    expect(lastCallArg(xs, 'px')).toBe(6);
    expect(lastCallArg(xs, 'py')).toBe(1);
    expect(lastCallArg(xs, 'text_size')).toBe(10.5);

    expect(lastCallArg(sm, 'px')).toBe(5);
    expect(lastCallArg(sm, 'py')).toBe(2);
    expect(lastCallArg(sm, 'text_size')).toBe(11.5);

    expect(lastCallArg(md, 'px')).toBe(7);
    expect(lastCallArg(md, 'py')).toBe(2);
    expect(lastCallArg(md, 'text_size')).toBe(11.5);
  });

  test('renders leadingZone, primary and secondary labels, and trailingZone', () => {
    const t = uiTokens();
    const trailing = createNode('div');
    (trailing as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('custom-trail')
      .child('last');
    const leading = createNode('div');
    (leading as unknown as { child: (c: string) => void }).child('first');
    const node = badge(t, {
      id: 'status-chip',
      tone: 'warning',
      leadingZone: leading,
      label: 'Needs you',
      secondaryLabel: 'last known',
      trailingZone: trailing,
      tooltip: 'Waiting for input',
    });

    expect(node.idName).toBe('status-chip');
    expect(collectTooltips(node)).toEqual(['Waiting for input']);
    expect(collectText(node)).toEqual(['first', 'Needs you', 'last known', 'last']);
    expect(findById(node, 'custom-trail')).not.toBeNull();
  });

  test('composes selected, semantic tone, and keyboard focus mark independently', () => {
    const t = uiTokens();
    const node = badge(t, {
      id: 'sel-blocked-chip',
      tone: 'warning',
      variant: 'chip',
      selected: true,
      focused: true,
      glyph: '!',
      label: 'Waiting',
    });

    expect(lastCallArg(node, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(node, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(node, 'text_color')).toBe(t.blocked);
    expect(findById(node, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(node, 'role')).toBe('button');
  });

  test('handles interactive click and stops propagation so parent cards do not activate', () => {
    const t = uiTokens();
    let clicked = 0;
    let stopped = 0;
    const cx = {
      ...makeFakeContext(),
      stop_propagation: () => {
        stopped += 1;
      },
    };

    const node = badge(t, {
      id: 'chip-1',
      tone: 'gold',
      variant: 'chip',
      dimmed: true,
      label: 'Parent',
      onClick: () => {
        clicked += 1;
      },
    });

    expect(node.calls.some((c) => c.method === 'cursor_pointer')).toBe(true);
    expect(node.calls.some((c) => c.method === 'hover')).toBe(true);
    expect(lastCallArg(node, 'opacity')).toBe(0.28);
    expect(node.onClick).not.toBeNull();

    node.onClick?.({}, cx);
    expect(clicked).toBe(1);
    expect(stopped).toBe(1);
  });

  test('suppresses pointer cursor, hover, and click handler when disabled', () => {
    const t = uiTokens();
    let clicked = 0;
    const node = badge(t, {
      id: 'chip-disabled',
      tone: 'success',
      variant: 'chip',
      disabled: true,
      label: 'Paused',
      onClick: () => {
        clicked += 1;
      },
    });

    expect(lastCallArg(node, 'opacity')).toBe(0.45);
    expect(lastCallArg(node, 'text_color')).toBe(t.textDim);
    expect(lastCallArg(node, 'border_color')).toBe(t.hairline);
    expect(node.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(node.calls.some((c) => c.method === 'hover')).toBe(false);
    expect(node.onClick).toBeNull();
    expect(clicked).toBe(0);
  });
});
