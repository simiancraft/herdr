import { describe, expect, test } from 'bun:test';
import {
  collectTooltips,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { dot } = await importMod<{
  dot: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/dot.ts');

describe('ui/dot primitive', () => {
  test('renders solid and hollow indicator dots across xs, sm, and md sizes', () => {
    const t = uiTokens();

    const xs = dot(t, { tone: 'success', size: 'xs' });
    expect(lastCallArg(xs, 'w')).toBe(4);
    expect(lastCallArg(xs, 'h')).toBe(4);
    expect(lastCallArg(xs, 'rounded')).toBe(2);
    expect(lastCallArg(xs, 'bg')).toBe(t.working);
    expect(lastCallArg(xs, 'border')).toBeUndefined();

    const sm = dot(t, { tone: 'warning', size: 'sm', id: 'dot-sm', tooltip: 'Needs you' });
    expect(sm.idName).toBe('dot-sm');
    expect(collectTooltips(sm)).toEqual(['Needs you']);
    expect(lastCallArg(sm, 'w')).toBe(6);
    expect(lastCallArg(sm, 'h')).toBe(6);
    expect(lastCallArg(sm, 'rounded')).toBe(3);
    expect(lastCallArg(sm, 'bg')).toBe(t.blocked);

    const mdHollow = dot(t, { tone: 'danger', size: 'md', hollow: true });
    expect(lastCallArg(mdHollow, 'w')).toBe(8);
    expect(lastCallArg(mdHollow, 'h')).toBe(8);
    expect(lastCallArg(mdHollow, 'rounded')).toBe(4);
    expect(lastCallArg(mdHollow, 'bg')).toBeUndefined();
    expect(lastCallArg(mdHollow, 'border')).toBe(2);
    expect(lastCallArg(mdHollow, 'border_color')).toBe(t.error);
  });
});
