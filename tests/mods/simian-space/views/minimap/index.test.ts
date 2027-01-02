import { expect, test } from 'bun:test';
import { findNodes } from '../../../../drawn-tree.ts';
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
type Draw = (p: Record<string, unknown>) => RecordedNode;
const { drawMinimap, drawPlaceList, drawPlaces, drawStripMarks, spokenStrip } = await importMod<{
  drawMinimap: Draw;
  drawPlaceList: (p: Record<string, unknown>, room: number) => RecordedNode;
  drawPlaces: Draw;
  drawStripMarks: (p: Record<string, unknown>, side: number) => RecordedNode;
  spokenStrip: (p: Record<string, unknown>) => string;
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
      target: { kind: 'body' },
    },
    parent: { name: 'Pilot' },
  };
  const places = {
    t: uiTokens(),
    width: 132,
    height: 76,
    dots: [star, moon],
    pin: star,
    focused: moon,
    marks: new Map(),
    markPaths: [],
    away: new Set(),
    ink: () => '#ffffff',
    alpha: (tone: string) => tone,
    jump: (key: string) => actions.push(key),
  };
  const view = drawMinimap({
    ...places,
    places: drawPlaces(places),
    mode: 'atlas',
    box: { x: 1, y: 2, width: 70, height: 30 },
    regions: [],
    focus: 'mini-world/helper',
    fit: (tab: string) => actions.push(tab),
    open: true,
    toggle: () => {},
    grip: null,
  });
  const list = drawPlaceList(places, 400);
  for (const id of ['mini-universe', 'mini-tree', 'mini-world/helper', 'choose-world/helper']) {
    const el = findById(view, id) ?? findById(list, id);
    if (!el?.onClick) throw new Error(id);
    el.onClick({ click_count: 1 }, makeFakeContext());
  }
  expect(actions).toEqual(['universe', 'tree', 'world/helper', 'world/helper']);
  expect(collectText(view)).toContain('Beacon');

  const chosen = findById(list, 'choose-star/port') as RecordedNode;
  const other = findById(list, 'choose-world/helper') as RecordedNode;
  const mark = chosen.childNodes[0]?.childNodes[0];
  expect(mark?.kind).toBe('svg');
  expect(lastCallArg(mark as RecordedNode, 'accessibility_label')).toBe('Chosen');
  expect(collectText(chosen)).toHaveLength(1);
  expect(other.childNodes).toHaveLength(0);
});

test('in the strip one triangle and one cross stand side by side at their computer, and never leave it', () => {
  const t = uiTokens() as { attentionBeacon: string; cardFlag: string };
  const at = (key: string, kind: string, x: number, y = 30) => ({
    x,
    y,
    host: 'blue',
    site: { name: key, key, target: { kind } },
  });
  const bodies = ['a', 'b', 'c', 'd'].map((id) => at(`world/${id}`, 'body', 12));
  /** Color, left, right, and top of each shape; the lower end is within the strip in all of them. */
  const draw = (galaxy: ReturnType<typeof at>, pin: unknown, marks: [string, string][]) =>
    findNodes(
      drawStripMarks(
        { t, width: 50, height: 50, dots: [galaxy, ...bodies], pin, marks: new Map(marks) },
        10,
      ),
      (node) => node.paintPathArg !== null,
    )
      .map(({ paintColor, paintPathArg }) => {
        const points = (paintPathArg as unknown as { lines: [number, number][][] }).lines.flat();
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...xs, ...ys)).toBeLessThanOrEqual(50);
        return { paintColor, left: Math.min(...xs), right: Math.max(...xs), low: Math.max(...ys) };
      })
      // Every second one is the dark edge below.
      .filter((_, index) => index % 2 === 1);
  const colors = (...of: Parameters<typeof draw>) => draw(...of).map((shape) => shape.paintColor);
  const middle = at('galaxy/blue', 'machine', 25);
  const all: [string, string][] = [
    ['world/a', 'needs'],
    ['world/b', 'failed'],
    ['world/c', 'needs'],
    ['world/d', 'failed'],
  ];
  for (const marks of [all, all.toReversed()]) {
    for (const x of [0, 25, 50]) {
      const [cross, triangle, ...more] = draw(at('galaxy/blue', 'machine', x), undefined, marks);
      expect(more).toEqual([]);
      expect([cross?.paintColor, triangle?.paintColor]).toEqual([t.cardFlag, t.attentionBeacon]);
      expect(triangle?.right).toBeLessThan(Number(cross?.left));
    }
  }
  expect(colors(middle, undefined, [['world/a', 'needs']])).toEqual([t.attentionBeacon]);
  expect(colors(middle, undefined, [['world/b', 'failed']])).toEqual([t.cardFlag]);
  // An answer calls nobody.
  expect(colors(middle, undefined, [['world/b', 'answer']])).toEqual([]);
  // The ring of the chosen place stays free, and at the upper edge the two go below it.
  const ring = { ...middle, ...at('world/a', 'body', 27) };
  for (const { low } of draw(middle, ring, all)) expect(low).toBeLessThanOrEqual(25);
  const high = at('galaxy/blue', 'machine', 25, 6);
  for (const { low } of draw(high, high, all)) expect(low).toBeGreaterThan(11);
});

test.each([
  { name: 'nearly at one place', x: 27, y: 31, pin: null },
  { name: 'side by side', x: 34, y: 30, pin: null },
  { name: 'at the lower edge', x: 25, y: 49, pin: null },
  { name: 'with the ring at one of them', x: 27, y: 31, pin: 'galaxy/green' },
])('in the strip the marks of two computers stay apart: $name', ({ x, y, pin }) => {
  const at = (host: string, key: string, kind: string, left: number, top: number) => ({
    x: left,
    y: top,
    host,
    site: { name: key, key, target: { kind } },
  });
  const dots = [
    at('blue', 'galaxy/blue', 'machine', 25, y === 49 ? 49 : 30),
    at('blue', 'world/a', 'body', 12, 30),
    at('blue', 'world/b', 'body', 12, 30),
    at('green', 'galaxy/green', 'machine', x, y),
    at('green', 'world/c', 'body', 40, 30),
  ];
  const marks = new Map([
    ['world/a', 'needs'],
    ['world/b', 'failed'],
    ['world/c', 'failed'],
  ]);
  const ring = dots.find(({ site }) => site.key === pin);
  const shapes = findNodes(
    drawStripMarks({ t: uiTokens(), width: 50, height: 50, dots, pin: ring, marks }, 10),
    (node) => node.paintPathArg !== null,
  )
    // Every second one is the dark edge below.
    .filter((_, index) => index % 2 === 1)
    .flatMap(({ paintPathArg }) => {
      const { lines } = paintPathArg as unknown as { lines: [number, number][][] };
      // A cross has two lines, a triangle one.
      return lines.flatMap((line, index) =>
        line.length > 2 ? [line] : index % 2 === 0 ? [[...line, ...(lines[index + 1] ?? [])]] : [],
      );
    });
  expect(shapes).toHaveLength(3);
  const edges = shapes.map((points) => {
    const xs = points.map(([left]) => left);
    const ys = points.map(([, top]) => top);
    expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs, ...ys)).toBeLessThanOrEqual(50);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
  });
  for (const [index, one] of edges.entries())
    for (const other of edges.slice(index + 1))
      expect(
        one[1] <= other[0] || other[1] <= one[0] || one[3] <= other[2] || other[3] <= one[2],
      ).toBe(true);
});

test('the strip says how many need you and how many failed', () => {
  const name = (marks: [string, string][]) =>
    spokenStrip({ pin: undefined, mode: null, marks: new Map(marks) });
  const quiet = name([['world/a', 'answer']]);
  expect(quiet).not.toContain('·');
  expect(name([['world/a', 'needs']])).toBe(`${quiet} · 1 needs you`);
  expect(
    name([
      ['world/a', 'needs'],
      ['world/b', 'failed'],
      ['world/c', 'needs'],
    ]),
  ).toBe(`${quiet} · 2 need you · 1 failed`);
});
