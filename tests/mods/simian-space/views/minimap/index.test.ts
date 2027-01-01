import { expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { drawMinimap } = await importMod<{
  drawMinimap: (p: Record<string, unknown>) => RecordedNode;
}>('views/minimap/index.ts');
test('map icons always fit and focused moon and current system have distinct marks', () => {
  const actions: string[] = [];
  const star = {
    x: 30,
    y: 40,
    host: 'blue',
    site: { name: 'Harbor', key: 'star/port', target: { kind: 'system' } },
  };
  const moon = {
    x: 40,
    y: 50,
    host: 'blue',
    site: {
      name: 'Beacon',
      key: 'world/helper',
      parent: { name: 'Pilot' },
      target: { kind: 'body' },
    },
  };
  const view = drawMinimap({
    t: uiTokens(),
    width: 132,
    height: 76,
    bottom: 86,
    right: 12,
    mode: 'atlas',
    box: { x: 1, y: 2, width: 70, height: 30 },
    dots: [star, moon],
    regions: [],
    pin: star,
    focus: 'mini-world/helper',
    ink: () => '#ffffff',
    alpha: (tone: string) => tone,
    fit: (tab: string) => actions.push(tab),
    open: true,
    toggle: () => {},
    jump: (key: string) => actions.push(key),
  });
  for (const id of ['mini-universe', 'mini-tree', 'mini-world/helper', 'choose-world/helper']) {
    const el = findById(view, id);
    if (!el?.onClick) throw new Error(id);
    el.onClick({ click_count: 1 }, makeFakeContext());
  }
  expect(actions).toEqual(['universe', 'tree', 'world/helper', 'world/helper']);
  expect(collectText(view)).toContain('Beacon');

  const chosen = findById(view, 'choose-star/port') as RecordedNode;
  const other = findById(view, 'choose-world/helper') as RecordedNode;
  const mark = chosen.childNodes[0]?.childNodes[0];
  expect(mark?.kind).toBe('svg');
  expect(lastCallArg(mark as RecordedNode, 'accessibility_label')).toBe('Chosen');
  expect(collectText(chosen)).toHaveLength(1);
  expect(other.childNodes).toHaveLength(0);
});
