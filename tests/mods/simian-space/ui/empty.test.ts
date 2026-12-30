import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { emptyState } = await importMod<{
  emptyState: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/empty.ts');

describe('ui/empty primitive', () => {
  test('renders card variant with eyebrow, title, description, and actionZone', () => {
    const t = uiTokens();
    const action = createNode('div');
    (action as unknown as { id: (v: string) => { child: (c: string) => void } })
      .id('retry-action')
      .child('Retry');
    const node = emptyState(t, {
      id: 'empty-card',
      variant: 'card',
      tone: 'danger',
      eyebrow: 'factory board',
      title: 'Could not load board',
      description: 'The remote endpoint timed out.',
      actionZone: action,
      tooltip: 'Board status detail',
    });

    expect(node.idName).toBe('empty-card');
    expect(lastCallArg(node, 'bg')).toBe(t.panelDenseBg);
    expect(lastCallArg(node, 'border')).toBe(1);
    expect(lastCallArg(node, 'border_color')).toBe(t.hairline);
    expect(lastCallArg(node, 'p')).toBe(20);
    expect(collectTooltips(node)).toEqual(['Board status detail']);
    expect(collectText(node)).toEqual([
      'FACTORY BOARD',
      'Could not load board',
      'The remote endpoint timed out.',
      'Retry',
    ]);
    expect(findById(node, 'retry-action')).not.toBeNull();
    expect(lastCallArg(node.childNodes[1] as RecordedNode, 'text_color')).toBe(t.error);
    expect(lastCallArg(node.childNodes[1] as RecordedNode, 'text_size')).toBe(17);
  });

  test('renders panel variant with padded container and no outer border', () => {
    const t = uiTokens();
    const node = emptyState(t, {
      variant: 'panel',
      tone: 'muted',
      title: 'No live agents detected.',
    });

    expect(lastCallArg(node, 'p')).toBe(18);
    expect(lastCallArg(node, 'border')).toBeUndefined();
    expect(collectText(node)).toEqual(['No live agents detected.']);
    expect(lastCallArg(node.childNodes[0] as RecordedNode, 'text_color')).toBe(t.textMuted);
    expect(lastCallArg(node.childNodes[0] as RecordedNode, 'text_size')).toBe(13.5);
  });

  test('renders inline single-line empty or unavailable row as a single flat div without extra wrapper', () => {
    const t = uiTokens();
    const node = emptyState(t, {
      id: 'gpu-unavailable',
      variant: 'inline',
      tone: 'dim',
      size: 'sm',
      description: 'GPU: unavailable',
      tooltip: 'No GPU telemetry reported',
    });

    expect(node.kind).toBe('div');
    expect(node.idName).toBe('gpu-unavailable');
    expect(node.childNodes.length).toBe(0);
    expect(lastCallArg(node, 'text_size')).toBe(11.5);
    expect(lastCallArg(node, 'text_color')).toBe(t.textDim);
    expect(collectText(node)).toEqual(['GPU: unavailable']);
    expect(collectTooltips(node)).toEqual(['No GPU telemetry reported']);
  });

  test('presents only caller copy with zero domain policy across all tones and sizes', () => {
    const t = uiTokens();
    const quiet = emptyState(t, {
      variant: 'inline',
      tone: 'success',
      size: 'md',
      title: 'All quiet.',
    });
    expect(lastCallArg(quiet, 'text_color')).toBe(t.working);
    expect(lastCallArg(quiet, 'text_size')).toBe(13.5);
    expect(collectText(quiet)).toEqual(['All quiet.']);

    const tiny = emptyState(t, {
      variant: 'inline',
      tone: 'dim',
      size: 'xs',
      title: 'Not reported',
    });
    expect(lastCallArg(tiny, 'text_size')).toBe(11);
    expect(collectText(tiny)).toEqual(['Not reported']);
  });
});
