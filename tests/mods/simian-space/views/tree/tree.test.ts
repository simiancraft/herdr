import { describe, expect, test } from 'bun:test';
import type { ActionAvailability } from '../../../../../src/mods/simian-space/model/actions.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { navigate } from '../../../../../src/mods/simian-space/model/nav/reduce.ts';
import {
  createInitialNavState,
  systemFromTree,
} from '../../../../../src/mods/simian-space/model/nav/state.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../../../src/mods/simian-space/model/types.ts';
import {
  Branches,
  frameFor,
  jumpCenter,
  pathFor,
  slideParents,
} from '../../../../../src/mods/simian-space/views/tree/branches.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { drawWorld } = await importMod<{ drawWorld: (...args: unknown[]) => RecordedNode }>(
  'bodies/spatial.ts',
);
const { TreeView } = await importMod<{
  TreeView: new () => {
    render(p: Record<string, unknown>, handlers: object): RecordedNode;
    controls(p: Record<string, unknown>): object;
  };
}>('views/tree/index.ts');
const { spatialStage } = await importMod<{ spatialStage: (...args: unknown[]) => RecordedNode }>(
  'views/universe/spatial-stage.ts',
);
const nowMs = 1_760_000_000_000;
const snapshot = buildDemoSnapshot(nowMs);
const index = indexSnapshot(snapshot);
const navigation: SelectionTarget = { kind: 'system', systemId: 'sys-nav' };
const architect: SelectionTarget = { kind: 'body', bodyId: 'planet-arch' };

describe('Tree canvas', () => {
  test('Radial keeps the 45-agent overview legible on a shared plane across machines', () => {
    for (const groups of [[[12, 11, 11, 11]], [[9, 7, 4, 3, 1], [8, 6, 3, 2], [2]]]) {
      const data = fleet(groups);
      const tree = new Branches();
      tree.initialFocus(data, 4000, 20000);
      tree.style = 'radial';
      for (const width of [1110, 460, 1110]) {
        const graph = tree.layout(data, width);
        const zoom =
          width < 500
            ? Math.min(436 / graph.width, 630 / graph.height)
            : Math.min(802 / graph.width, 770 / graph.height);
        if (width === 460) {
          for (const root of graph.roots) {
            for (const system of root.children) {
              const side = Math.sign(system.x - root.x);
              for (const body of system.children) expect(Math.sign(body.x - root.x)).toBe(side);
              const ys = system.children.map((b) => b.y);
              for (const other of root.children) {
                if (other === system || Math.sign(other.x - root.x) !== side) continue;
                for (const b of other.children)
                  expect(b.y < Math.min(...ys) || b.y > Math.max(...ys)).toBe(true);
              }
            }
          }
        }
        const cards = graph.roots.flatMap((root) => [
          root,
          ...root.children.flatMap((n) => [n, ...n.children]),
        ]);
        for (const [i, n] of cards.entries()) {
          expect(n.w * zoom).toBeGreaterThan(91);
          for (const other of cards.slice(i + 1)) {
            if (n.x < other.x + other.w && other.x < n.x + n.w)
              expect(Math.abs(n.y - other.y)).toBeGreaterThanOrEqual((other.h + n.h) / 2);
          }
        }
      }
    }
  });

  for (const [total, groups] of [
    [1, [[1]]],
    [14, [[2, 2, 3, 4, 3]]],
    [45, [[9, 7, 4, 3, 1], [8, 6, 3, 2], [2]]],
    [45, [[12, 11, 11, 11]]],
  ] as const) {
    test(`layouts keep ${total} cards disjoint and preserve folds across changes (${groups.length} machines)`, () => {
      const data = fleet(groups);
      const tree = new Branches();
      tree.initialFocus(data, 4000, 20000);
      const original = tree.layout(data, 4000);
      for (const style of ['radial', 'fan', 'compact', 'flat', 'staggered'] as const) {
        tree.style = style;
        const graph = tree.layout(data, 4000);
        const nodes = graph.roots.flatMap((r) => [
          r,
          ...r.children.flatMap((s) => [s, ...s.children]),
        ]);
        expect(new Set(nodes.filter((n) => n.kind === 'body').map((n) => n.key)).size).toBe(total);
        for (const [i, a] of nodes.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(-0.001);
          expect(a.y + a.h / 2).toBeLessThanOrEqual(graph.height + 0.001);
          for (const b of nodes.slice(i + 1)) {
            if (a.x < b.x + b.w && b.x < a.x + a.w && Math.abs(a.y - b.y) < (a.h + b.h) / 2)
              throw new Error(`${style} overlap: ${a.key} and ${b.key}`);
          }
        }
      }
      expect(tree.layout(data, 4000)).toEqual(original);
      const first = original.roots[0]?.children[0];
      if (!first) throw new Error('missing system');
      tree.toggle(first);
      tree.style = 'fan';
      expect(tree.layout(data, 700).roots[0]?.children[0]?.children).toHaveLength(0);
      tree.style = 'radial';
      expect(tree.layout(data, 700).roots[0]?.children[0]?.children).toHaveLength(0);
    });
  }

  test('Back clears an inspector when its system has disappeared', () => {
    const start = createInitialNavState({ demo: true, initialTab: 'tree', initialScale: null });
    const system = navigate(
      { ...start, selection: architect },
      { type: 'zoom-system', systemId: 'sys-nav' },
      snapshot,
      index,
    );
    expect(systemFromTree(system)).toBe(true);
    expect(system.selection).toEqual(architect);
    const next = {
      ...snapshot,
      systems: snapshot.systems.filter((s) => s.id !== 'sys-nav'),
      bodies: snapshot.bodies.filter((b) => b.systemId !== 'sys-nav'),
    };
    const back = navigate(system, { type: 'back' }, next, indexSnapshot(next));
    expect(back.camera).toEqual(start.camera);
    expect(back.selection).toEqual({ kind: 'none' });
    expect(back.history).toHaveLength(0);
  });
  for (const width of [1440, 2560, 700]) {
    test(`cards and rails stay separate when open, partly folded, and closed at ${width}px`, () => {
      const { props, draw, click } = harness();
      props.index = fleet([
        [0, 1, 2, 3, 20],
        [20, 3, 2, 1, 0],
        [1, 20],
      ]);
      props.canvasWidth = width;
      props.canvasHeight = 20000;
      props.camera.autoFraming = false;
      props.camera.y = 4000;
      const open = draw();
      expect(open.childNodes.filter((n) => n.idName?.startsWith('tree-body-'))).toHaveLength(73);
      const columns = new Set(
        open.childNodes
          .filter((n) => n.idName?.startsWith('tree-body-'))
          .map((n) => lastCallArg(n, 'left')),
      );
      expect(columns.size).toBe(width === 700 ? 1 : 2);
      geometry(open);
      click('tree-system-sky0-4-fold');
      click('tree-machine-mist1-fold');
      geometry(draw());
      click('tree-machine-mist0');
      click('tree-machine-mist2');
      geometry(draw());
    });
  }

  test('the two measured fleets have a fixed width and a half-pitch stagger', () => {
    for (const [groups, height] of [
      [[[2, 2, 3, 4, 3]], 985],
      [[[9, 7, 4, 3, 1], [8, 6, 3, 2], [2]], 2865],
    ] as const) {
      const data = fleet(groups);
      const tree = new Branches();
      tree.initialFocus(data, 1110, 5000);
      const forest = tree.layout(data, 1110);
      expect(forest.width).toBe(1038);
      expect(forest.height).toBe(height);
      expect(
        forest.roots[0]?.children[0]?.children.slice(0, 2).map((b) => [b.x, b.y - b.h / 2]),
      ).toEqual([
        [486, 0],
        [780, 49],
      ]);
    }
  });

  test('opening a quiet system at the upper edge keeps its arrow and both columns visible', () => {
    const { props, draw, click } = harness();
    props.index = fleet([[20, 20]]);
    props.canvasWidth = 1110;
    props.canvasHeight = 400;
    const key = 'tree-system-sky0-0';
    draw();
    props.camera.y = 0;
    const system = findById(draw(), key);
    if (!system) throw new Error('Missing folded system');
    expect(findById(system, `${key}-preview`)).not.toBeNull();
    click(`${key}-fold`);
    const open = draw();
    const moved = findById(open, key);
    if (!moved) throw new Error('System moved away');
    for (const dim of ['top', 'left'])
      expect(lastCallArg(moved, dim)).toBe(lastCallArg(system, dim));
    for (const i of [9, 10]) {
      const agent = findById(open, `tree-body-sky0-0-${i}`);
      if (!agent) throw new Error('Missing agent');
      expect(
        Number(lastCallArg(agent, 'left')) + Number(lastCallArg(agent, 'w')),
      ).toBeLessThanOrEqual(props.canvasWidth);
    }
    expect(findById(open, 'tree-body-sky0-0-0')).toBeNull();
    geometry(open);
  });

  test('systems and machines follow the viewport and stop at each end of the rail', () => {
    const data = fleet([[20]]);
    const tree = new Branches();
    tree.initialFocus(data, 1440, 2000);
    const forest = tree.layout(data, 1440);
    const machine = forest.roots[0],
      system = machine?.children[0];
    if (!(machine && system)) throw new Error('Missing family');
    for (const [top, expected] of [
      [0, 168],
      [forest.height - 200, forest.height - 168],
      [-170, 44],
      [forest.height - 30, forest.height - 44],
    ] as const) {
      slideParents(forest, top, top + 200, 0);
      expect(machine.center).toBe(expected);
      expect(system.center).toBe(expected);
    }
  });

  test('at 65% all branches open, below it only requests and failures open', () => {
    const data = fleet([
      [20, 1],
      [2, 3],
    ]);
    const bodies = Array.from(data.bodyById.values(), (b) => ({
      ...b,
      status:
        b.systemId === 'sky1-0'
          ? ('error' as const)
          : b.id === 'sky1-1-2'
            ? ('blocked' as const)
            : ('working' as const),
    }));
    const next = indexSnapshot({
      ...snapshot,
      machines: [...data.machineById.values()],
      systems: [...data.systemById.values()],
      bodies,
    });
    const full = new Branches();
    full.initialFocus(next, 1110, 5000);
    const height = full.layout(next, 1110).height;
    for (const ratio of [0.65, 0.64]) {
      const tree = new Branches();
      const focus = tree.initialFocus(next, 1110, height * ratio);
      const forest = tree.layout(next, 1110);
      const counts = forest.roots.flatMap((m) => m.children.map((s) => s.children.length));
      expect(counts).toEqual(ratio === 0.65 ? [20, 1, 2, 3] : [0, 0, 2, 3]);
      if (ratio < 0.65) expect(focus).toEqual({ kind: 'body', bodyId: 'sky1-1-2' });
    }
    const { props, draw } = harness();
    props.index = next;
    props.canvasHeight = 170;
    expect(findById(draw(), 'tree-body-sky1-1-2')).not.toBeNull();
  });

  for (const count of [0, 1, 8, 11]) {
    test(`folded system shows status signs for ${count} planets`, () => {
      const { props, draw, click } = harness();
      props.index = fleet([[count]]);
      const key = 'tree-system-sky0-0';
      if (count) click(`${key}-fold`);
      else expect(findById(draw(), `${key}-fold`)).toBeNull();
      const preview = findById(draw(), `${key}-preview`);
      if (!count) {
        expect(preview).toBeNull();
        return;
      }
      if (!preview) throw new Error('Missing preview');
      expect(signsOf(preview).match(/\[working\]/g)).toHaveLength(Math.min(count, 8));
      expect(collectText(preview).includes('+3')).toBe(count === 11);
      expect(findById(draw(), 'tree-body-sky0-0-0')).toBeNull();
      click(`${key}-fold`);
      expect(findById(draw(), `${key}-preview`)).toBeNull();
    });
  }

  test('folds stay under the pointer and View, card, and drag have separate effects', () => {
    const { props, draw, click, opened } = harness();
    const system = 'tree-system-sys-nav',
      agent = 'tree-body-planet-arch';
    const hover = (id: string) => {
      const card = findById(draw(), id);
      if (!card) throw new Error('Missing card');
      const fn = lastCallArg(card, 'on_hover');
      if (typeof fn !== 'function') throw new Error('Missing hover');
      fn(true, makeFakeContext());
      const view = findById(draw(), `${id}-view`);
      if (!view) throw new Error('Missing View button');
      expect(view.isAbsolute).toBe(false);
      expect(collectText(view)).toContain('View');
      for (const dim of ['w', 'h'])
        expect(Number(lastCallArg(view, dim))).toBeGreaterThanOrEqual(24);
    };
    const position = (id: string) => {
      const card = findById(draw(), id);
      if (!card) throw new Error(id);
      return ['left', 'top', 'w', 'h'].map((key) => lastCallArg(card, key));
    };
    for (const id of ['tree-machine-mach-orbital', system]) {
      const before = position(id);
      click(`${id}-fold`);
      expect(findById(draw(), agent)).toBeNull();
      expect(position(id)).toEqual(before);
      click(`${id}-fold`);
      expect(position(id)).toEqual(before);
    }
    expect(opened).toEqual([]);
    props.camera.dragged = true;
    for (const id of [system, agent]) {
      hover(id);
      click(id);
      click(`${id}-view`);
    }
    click(`${system}-fold`);
    expect(findById(draw(), agent)).not.toBeNull();
    expect(opened).toEqual([]);
    expect(props.selection.kind).toBe('none');
    props.camera.dragged = false;
    click(system);
    hover(system);
    click(`${system}-view`);
    hover(agent);
    click(`${agent}-view`);
    expect(opened).toEqual(['sys-nav', 'sys-nav', 'planet-arch']);
    expect(props.selection.kind).toBe('none');
    click(agent);
    expect(props.selection).toEqual(architect);
  });

  test('only four visible helper markers spin natively at the Universe rate, independent of their buttons', () => {
    const { props, draw, click } = harness();
    const helper = index.bodyById.get('moon-schema');
    if (!helper) throw new Error('Missing helper');
    const moons = [200_000, 20_000, null, 10_000, 40_000].map((writtenPerMin, i) => ({
      ...helper,
      id: `pearl-${i}`,
      status: i === 3 ? ('idle' as const) : ('working' as const),
      rates: { readPerMin: null, readCachedPerMin: null, writtenPerMin, rateCovered: true },
    }));
    props.index = indexSnapshot({
      ...snapshot,
      bodies: [
        ...snapshot.bodies
          .filter((b) => b.role !== 'moon')
          .map((b) => (b.id === 'planet-arch' ? { ...b, moonIds: moons.map((m) => m.id) } : b)),
        ...moons,
      ],
    });
    const markers = (node: RecordedNode): RecordedNode[] =>
      node.srcPath?.includes('satellite-') ? [node] : node.childNodes.flatMap(markers);
    const still = markers(draw());
    expect(new Set(still.map((n) => n.srcPath)).size).toBe(4);
    expect(still.every((n) => !n.onClick && lastCallArg(n, 'spin') === undefined)).toBe(true);
    props.reducedMotion = false;
    const moving = draw();
    expect(markers(moving).map((n) => lastCallArg(n, 'spin'))).toEqual([
      40000,
      100000,
      120000,
      undefined,
    ]);
    expect(findById(moving, 'tree-moon-pearl-4')).toBeNull();
    click('tree-moon-pearl-1');
    expect(props.selection).toEqual({ kind: 'body', bodyId: 'pearl-1' });
    props.camera.y = -10000;
    expect(markers(draw())).toHaveLength(0);
  });

  test('zoomed Tree and inspector request their own picture tiers', () => {
    const tiers: number[] = [];
    const worlds = {
      lookup: (_body: Body, _animated: boolean, tier: number) => {
        tiers.push(tier);
        return {};
      },
    };
    const planet = index.bodyById.get('planet-arch');
    for (const size of [25, 52, 150]) drawWorld(worlds, planet, size, uiTokens(), 'tree', true);
    drawWorld(worlds, planet, 96, uiTokens(), 'detail', true);
    expect(tiers).toEqual([96, 96, 96, 256]);
  });

  test('missing context draws no meter, and extended readouts remain in the tooltip', () => {
    const { props, draw } = harness();
    props.index = indexSnapshot({
      ...snapshot,
      bodies: snapshot.bodies.map((b) => ({ ...b, contextUsed: null, contextCapacity: null })),
    });
    const card = findById(draw(), 'tree-body-planet-arch');
    if (!card) throw new Error('Missing agent');
    expect(collectText(card)).not.toContain('CTX');
    expect(card.tooltipText).toContain('Frontier-L');
    expect(card.tooltipText).toContain('Context not reported');
    expect(card.tooltipText).toContain('Reviewing navigation');
  });

  for (const [questions, failures] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    test(`tree shows ${questions} requests and ${failures} failures separately`, () => {
      const { props, draw, stage, click } = harness();
      props.index = indexSnapshot({
        ...snapshot,
        machines: snapshot.machines.map((m) => ({ ...m, attentionCount: questions })),
        systems: snapshot.systems.map((s) => ({ ...s, attentionCount: questions })),
        bodies: snapshot.bodies.map((b) => ({
          ...b,
          status: b.id === 'moon-schema' && failures ? ('error' as const) : ('working' as const),
        })),
      });
      props.camera.autoFraming = false;
      props.camera.zoom = 0.48;
      props.canvasWidth = 4000;
      const full = draw();
      const node = findById(full, 'tree-system-sys-nav');
      if (!node) throw new Error('No system tile');
      props.camera.y = 600;
      props.canvasHeight = 154;
      const edge = findById(stage(), 'tree-more-down');
      if (!edge) throw new Error('No edge');
      for (const part of [node, edge]) {
        const label = signsOf(part);
        expect(label.includes('[attention]')).toBe(Boolean(questions));
        expect(label.includes('1 failed')).toBe(Boolean(failures));
        expect(label).not.toContain('0 need');
        expect(label.includes('[failed]')).toBe(Boolean(failures) && !questions);
      }
      const told = (node.tooltipText ?? '').split('\n');
      expect(told.filter((line) => line.includes('1 needs you'))).toHaveLength(questions);
      expect(told.filter((line) => line.includes('1 failed'))).toHaveLength(failures);
      click('tree-more-down');
      const after = stage();
      const following = findById(after, 'tree-more-down');
      if (following) expect(collectText(following)).not.toEqual(collectText(edge));
      if (failures) expect(findById(after, 'tree-body-planet-arch')).not.toBeNull();
    });
  }
  test('an overflowing jump finds the asking helper before a failure and leaves quiet branches centered', () => {
    const tree = new Branches();
    tree.reveal(navigation, index);
    for (const status of ['blocked', 'error', 'idle'] as const) {
      const next = indexSnapshot({
        ...snapshot,
        bodies: snapshot.bodies.map((b) => ({
          ...b,
          status: b.id === 'moon-schema' ? status : ('idle' as const),
        })),
      });
      const system = pathFor(tree.layout(next, 1080), navigation, next).at(-1);
      if (!system) throw new Error('No branch');
      const planet = system.children.find((c) => c.value.id === 'planet-arch');
      if (!planet) throw new Error('No planet');
      expect(planet.y).not.toBe(system.y);
      expect(jumpCenter(system, 100)).toBe(status === 'idle' ? system.y : planet.y);
      expect(jumpCenter(system, system.span)).toBe(system.y);
    }
  });
  test('can open siblings and separate roots together, then fold and reopen without overlap or lost choices', () => {
    const tree = new Branches();
    for (const system of snapshot.systems)
      tree.reveal({ kind: 'system', systemId: system.id }, index);
    const expanded = tree.layout(index, 1080);
    const machines = expanded.roots;
    const systems = machines.flatMap((m) => m.children);
    const planets = systems.flatMap((s) => s.children);
    expect(systems).toHaveLength(snapshot.systems.length);
    expect(planets).toHaveLength(snapshot.bodies.filter((body) => body.role === 'planet').length);
    const first = machines[0];
    if (!first) throw new Error('missing root');
    tree.toggle(first);
    expect(tree.layout(index, 1080).roots[0]?.children).toHaveLength(0);
    expect(tree.layout(index, 1080).roots[1]?.children.length).toBeGreaterThan(0);
    tree.toggle(first);
    expect(tree.layout(index, 1080)).toEqual(expanded);
  });

  test('revealing a helper opens its planet and retains a readable frame for the branch', () => {
    const tree = new Branches();
    const moon: SelectionTarget = { kind: 'body', bodyId: 'moon-schema' };
    tree.reveal(moon, index);
    const forest = tree.layout(index, 1080);
    const path = pathFor(forest, moon, index);
    expect(path.map((node) => node.value.id)).toEqual(['mach-orbital', 'sys-nav', 'planet-arch']);
    const parent = path[1];
    if (!parent) throw new Error('missing system');
    const desktop = frameFor(forest, parent, 1080, 720);
    expect(desktop.zoom).toBe(1);
    expect(desktop.y).toBeGreaterThanOrEqual(44);
    expect(desktop.y + forest.height).toBeLessThanOrEqual(720 - 44);
    const small = frameFor(tree.layout(index, 460), parent, 460, 488);
    expect(small.zoom).toBeGreaterThan(0.6);
    expect(small.y + parent.y * small.zoom).toBeGreaterThanOrEqual(44);
    expect(small.y + forest.height * small.zoom).toBeLessThanOrEqual(488 - 44);
  });

  test('a page narrower than the tree opens on whole columns, with the chosen one among them', () => {
    const tree = new Branches();
    tree.reveal(architect, index);
    for (const width of [280, 308, 340]) {
      const forest = tree.layout(index, width);
      for (const node of pathFor(forest, architect, index)) {
        const { x, zoom } = frameFor(forest, node, width, 800);
        expect(x + node.x * zoom).toBeGreaterThanOrEqual(0);
        expect(x + (node.x + node.w) * zoom).toBeLessThanOrEqual(width);
        for (const other of pathFor(forest, architect, index)) {
          const left = x + other.x * zoom;
          expect(left >= 0 || left + other.w * zoom <= 0).toBe(true);
        }
      }
    }
  });

  test('a small card has the whole word for a state, or its sign and the word in the tooltip', () => {
    const { props, draw } = harness();
    props.camera.autoFraming = false;
    props.camera.zoom = 0.48;
    const view = draw();
    const reviewer = findById(view, 'tree-body-planet-review');
    const parent = findById(view, 'tree-body-planet-arch');
    if (!(reviewer && parent)) throw new Error('missing cards');
    expect(signsOf(reviewer)).toContain('[finished] Finished');
    expect(collectText(parent)).not.toContain('Working');
    expect(signsOf(parent)).toContain('[working]');
    expect(parent.tooltipText).toContain('Working');
  });

  test('the first view includes waiting roots on separate branches', () => {
    const { props, draw, drawn } = harness();
    const peer = snapshot.bodies.find((b) => b.role === 'planet' && b.systemId !== 'sys-nav');
    if (!peer) throw new Error('missing second system');
    props.index = indexSnapshot({
      ...snapshot,
      bodies: snapshot.bodies.map((b) => (b === peer ? { ...b, status: 'blocked' as const } : b)),
    });
    props.canvasWidth = 1440;
    draw();
    expect(drawn).toContain('planet-arch');
    expect(drawn).toContain(peer.id);
    expect(props.camera.zoom).toBeGreaterThanOrEqual(0.48);
  });

  test('a small card keeps the parent name above a clickable helper alert', () => {
    for (const status of ['blocked', 'error'] as const) {
      const { props, draw, click } = harness();
      props.index = indexSnapshot({
        ...snapshot,
        bodies: snapshot.bodies.map((b) => (b.id === 'moon-schema' ? { ...b, status } : b)),
      });
      props.camera.autoFraming = false;
      props.camera.zoom = 0.6;
      const text = signsOf(draw());
      expect(text).toContain('Architect');
      expect(text).toContain(
        status === 'blocked'
          ? '[attention] Schema Check needs you'
          : '[failed] Schema Check failed',
      );
      click('tree-mini-moon-schema');
      expect(props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
    }
  });

  test('narrow framing preserves readable names and offers a pan to another branch', () => {
    const { props, draw, stage, click } = harness();
    props.canvasWidth = 410;
    props.canvasHeight = 168;
    props.index = indexSnapshot({
      ...snapshot,
      systems: snapshot.systems.map((system) => ({ ...system, attentionCount: 2 })),
      bodies: snapshot.bodies.map((b) =>
        b.role === 'planet' ? { ...b, status: 'blocked' as const } : b,
      ),
    });
    draw();
    const { y, zoom } = props.camera;
    expect(zoom).toBeGreaterThanOrEqual(0.48);
    const jump = findById(stage(), 'tree-more-down');
    if (!jump) throw new Error('No jump below');
    expect(signsOf(jump)).toBe('[attention] [chevron-down]');
    expect(jump.tooltipText).toMatch(/^.+, below · 2 need you$/);
    click('tree-more-down');
    expect(props.camera.y).toBeLessThan(y);
    expect(props.camera.zoom).toBe(zoom);
    expect(findById(stage(), 'tree-more-up')).not.toBeNull();
    const lower = props.camera.y;
    click('tree-more-up');
    expect(props.camera.y).toBeGreaterThan(lower);
  });

  test('the ways up and down stand in the toolbar, and each keeps its place without the other', () => {
    const { props, draw, stage } = harness();
    props.camera.autoFraming = false;
    props.canvasHeight = 300;
    const ways = (node: RecordedNode) =>
      ['up', 'down'].filter((way) => findById(node, `tree-more-${way}`) !== null);
    const places = () => {
      const zone = stage().childNodes[0]?.childNodes.find((part) => ways(part).length > 0);
      return zone?.childNodes.map(ways);
    };
    props.camera.y = 0;
    expect(places()).toEqual([[], ['down']]);
    props.camera.y = -150;
    expect(places()).toEqual([['up'], ['down']]);
    props.camera.y = -4000;
    expect(places()).toEqual([['up'], []]);
    for (const way of ['up', 'down']) expect(findById(draw(), `tree-more-${way}`)).toBeNull();
    props.selection = navigation;
    expect(places()).toBeUndefined();
  });

  test('a press on a way up or down is drawn at once, also with Motion off', () => {
    const { props, stage } = harness();
    props.camera.autoFraming = false;
    props.canvasHeight = 300;
    for (const reducedMotion of [true, false]) {
      props.reducedMotion = reducedMotion;
      props.camera.y = 0;
      let drawings = 0;
      const button = findById(stage(), 'tree-more-down');
      button?.onClick?.({ click_count: 1 }, { ...makeFakeContext(), notify: () => drawings++ });
      expect(props.camera.y).toBeLessThan(0);
      expect(drawings).toBeGreaterThanOrEqual(1);
    }
  });

  test('each press leads to the next system, and none is passed over', () => {
    const { props, stage, click } = harness();
    const [machine] = snapshot.machines;
    const [system] = snapshot.systems;
    if (!(machine && system)) throw new Error('No machine and system');
    const names = ['One', 'Two', 'Three', 'Four', 'Five'];
    props.index = indexSnapshot({
      ...snapshot,
      machines: [machine],
      systems: names.map((name) => ({ ...system, id: name, machineId: machine.id, name })),
      bodies: names.flatMap((name) =>
        snapshot.bodies.slice(0, 1).map((body) => ({
          ...body,
          id: `agent-${name}`,
          machineId: machine.id,
          systemId: name,
        })),
      ),
    });
    props.camera.autoFraming = false;
    props.canvasHeight = 120;
    props.camera.y = 0;
    const told = (way: string) =>
      findById(stage(), `tree-more-${way}`)?.tooltipText?.split(',')[0] ?? null;
    const walk = (way: string) => {
      const seen: string[] = [];
      for (let next = told(way); next && seen.length < 9; next = told(way)) {
        seen.push(next);
        click(`tree-more-${way}`);
      }
      return seen;
    };
    const down = walk('down');
    expect(down).toEqual(names.slice(-down.length));
    expect(down.length).toBeGreaterThanOrEqual(4);
    expect(walk('up')).toEqual(names.slice(0, -1).reverse());
  });

  test('a way up or down shortens with the toolbar, and its hover text stays whole', () => {
    const { props, stage } = harness();
    props.index = indexSnapshot({
      ...snapshot,
      systems: snapshot.systems.map((s) => ({ ...s, name: `${s.name} Long`, attentionCount: 3 })),
    });
    props.camera.autoFraming = false;
    props.canvasHeight = 300;
    props.camera.y = 0;
    const seen = [1700, 762, 612, 410, 320].map((width) => {
      props.canvasWidth = width;
      const jump = findById(stage(), 'tree-more-down');
      if (!jump) throw new Error(`No way down at ${width}`);
      expect(jump.tooltipText).toMatch(/ Long, below · 3 need you$/);
      expect(signsOf(jump)).toStartWith('[attention] [chevron-down]');
      return collectText(jump)
        .join('')
        .replace(/^.* Long/, 'NAME');
    });
    expect(seen).toEqual(['NAME · 3', 'NAME', 'NAME', '', '']);
    let longest = 0;
    for (let width = 360; width <= 1970; width += 10) {
      props.canvasWidth = width;
      const jump = findById(stage(), 'tree-more-down');
      const text = jump ? collectText(jump).join('') : '';
      const form = [' Long', ' · '].filter((part) => text.includes(part)).length;
      // More room never takes away what a narrower toolbar had room for.
      expect({ width, form }).toEqual({ width, form: Math.max(form, longest) });
      longest = form;
    }
    expect(longest).toBe(2);
  });
  test('machines alone do not consume the first agent reveal', () => {
    const { props, draw } = harness();
    props.index = indexSnapshot({ ...snapshot, bodies: [] });
    draw();
    draw();
    props.index = index;
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    expect(props.camera.zoom).toBeCloseTo(1);
  });

  test('late agents open their branches without taking the camera back', () => {
    const { props, draw } = harness();
    props.index = indexSnapshot({ ...snapshot, bodies: [] });
    draw();
    props.camera.autoFraming = false;
    props.camera.set(-18, 20, 0.75);
    props.index = index;
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    expect(props.camera).toMatchObject({ x: -18, y: 20, zoom: 0.75 });
  });

  test('a waiting grandchild is selectable on the root planet', () => {
    const { props, draw, click } = harness();
    const bodies = snapshot.bodies.map((b) =>
      b.id === 'moon-schema' ? { ...b, status: 'working' as const } : b,
    );
    const helper = index.bodyById.get('moon-schema');
    if (!helper) throw new Error('Missing helper');
    bodies.push({ ...helper, id: 'nested', parentId: helper.id });
    props.index = indexSnapshot({ ...snapshot, bodies });
    expect(findById(draw(), 'tree-request-nested')).not.toBeNull();
    click('tree-request-nested');
    expect(props.selection).toEqual({ kind: 'body', bodyId: 'nested' });
  });

  test('drag suppresses clicks, and selecting tiles preserves ancestors and offers a return to Universe', () => {
    const { props, draw, click, peeked, shown } = harness();
    const machine = 'tree-machine-mach-orbital';
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    click(machine);
    expect(findById(draw(), 'tree-system-sys-nav')).toBeNull();
    props.camera.dragged = true;
    click(machine);
    expect(props.selection.kind).toBe('none');
    props.camera.dragged = false;
    click(machine);
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    click('tree-system-sys-nav-fold');
    click('tree-system-sys-nav-fold');
    props.select(navigation);
    const text = collectText(draw());
    expect(text).toContain('Architect');
    expect(text).toContain('CTX');
    expect(findById(draw(), machine)).not.toBeNull();
    click('tree-terminal-planet-arch');
    expect(peeked).toEqual(['planet-arch']);
    expect(props.selection).toEqual(navigation);
    click('tree-body-planet-arch');
    expect(props.selection).toEqual(architect);
    click('tree-in-universe');
    expect(shown).toEqual([architect]);
    click(`${machine}-crumb`);
    expect(props.selection).toEqual({ kind: 'machine', machineId: 'mach-orbital' });
    expect(findById(draw(), 'tree-system-sys-nav')).not.toBeNull();
  });

  test('moon readouts, Peek, and the highlighted parent breadcrumb track the same selection', () => {
    const { props, draw, click, peeked, shown } = harness();
    props.reveal = navigation;
    draw();
    props.reveal = null;
    click('tree-moon-moon-schema');
    expect(props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
    const panel = draw();
    expect(signsOf(panel)).toContain('[moon] Schema Check');
    expect(findById(panel, 'tree-terminal-planet-arch')).toBeNull();
    click('tree-terminal-moon-schema');
    expect(peeked).toEqual(['moon-schema']);
    click('tree-in-universe');
    expect(shown).toEqual([props.selection]);
    click('tree-body-planet-arch-crumb');
    expect(props.selection).toEqual(architect);
    props.terminalAction = () => ({ available: false, reason: 'Machine unavailable' });
    expect(findById(draw(), 'tree-terminal-planet-arch')?.onClick).toBeNull();
  });

  test('cross-view reveal frames the selected target once, and panning culls planet draws', () => {
    const { props, draw, drawn } = harness();
    props.reveal = architect;
    props.selection = architect;
    draw();
    expect(drawn).toContain('planet-arch');
    drawn.length = 0;
    props.reveal = null;
    props.camera.x = -1e6;
    draw();
    expect(drawn).toHaveLength(0);
    expect(props.camera.x).toBe(-1e6);
  });
});

function harness() {
  const view = new TreeView();
  const peeked: string[] = [];
  const shown: SelectionTarget[] = [];
  const drawn: string[] = [];
  const props = {
    canvasWidth: 1080,
    canvasHeight: 740,
    t: uiTokens(),
    index,
    snapshot,
    nowMs,
    reducedMotion: true,
    camera: {
      x: 0,
      y: 60,
      zoom: 1,
      autoFraming: true,
      dragged: false,
      click() {
        return !this.dragged;
      },
      fit() {},
      set(x: number, y: number, zoom: number) {
        Object.assign(this, { x, y, zoom });
      },
    },
    reveal: null as SelectionTarget | null,
    selection: { kind: 'none' } as SelectionTarget,
    select: (target: SelectionTarget) => {
      props.selection = target;
    },
    terminalAction: (): ActionAvailability => ({ available: true, tooltip: 'Open terminal' }),
    openTerminal: (body: Body) => peeked.push(body.id),
    showOther: (target: SelectionTarget) => shown.push(target),
    planet: (body: Body, size: number, helpers?: readonly Body[]): RecordedNode => {
      drawn.push(body.id);
      return drawWorld(
        { lookup: () => ({}) },
        body,
        size,
        props.t,
        'tree',
        !props.reducedMotion,
        false,
        helpers,
      );
    },
    orbitPhase: () => 0,
  };
  const opened: string[] = [];
  const draw = () =>
    view.render(props, {
      onZoomSystem: (systemId: string, _cx: unknown, id?: string) => opened.push(id ?? systemId),
      onClickPlanet: (bodyId: string) => props.select({ kind: 'body', bodyId }),
    });
  const calm = { up: () => false, move: () => false, down() {}, step() {}, wheel() {}, reset() {} };
  /** The tree with its toolbar. */
  const stage = () => {
    const scene = draw();
    return spatialStage(props, calm, 'tree', () => {}, scene, view.controls(props));
  };
  const click = (id: string) => {
    const element = findById(stage(), id);
    if (!element?.onClick) throw new Error(`Expected clickable ${id}`);
    element.onClick({ click_count: 1 }, makeFakeContext());
  };
  return { props, draw, stage, click, peeked, shown, drawn, opened };
}

function fleet(groups: readonly (readonly number[])[]) {
  const machine = snapshot.machines[0],
    system = snapshot.systems[0],
    planet = snapshot.bodies[0];
  if (!(machine && system && planet)) throw new Error('Missing fixture');
  const machines = groups.map((counts, i) => ({
    ...machine,
    id: `mist${i}`,
    systemIds: counts.map((_, j) => `sky${i}-${j}`),
  }));
  const systems = groups.flatMap((counts, i) =>
    counts.map((count, j) => {
      const id = `sky${i}-${j}`;
      return {
        ...system,
        id,
        machineId: `mist${i}`,
        moonCount: 0,
        planetIds: Array.from({ length: count }, (_, k) => `${id}-${k}`),
      };
    }),
  );
  const bodies = systems.flatMap((s) =>
    s.planetIds.map((id) => ({
      ...planet,
      id,
      rootPlanetId: id,
      moonIds: [],
      machineId: s.machineId,
      placedMachineId: s.machineId,
      systemId: s.id,
    })),
  );
  return indexSnapshot({ ...snapshot, machines, systems, bodies, attentionQueue: [] });
}

function geometry(canvas: RecordedNode) {
  const rects = canvas.childNodes
    .filter((n) => n.isAbsolute)
    .map((n) => {
      const x = Number(lastCallArg(n, 'left')),
        y = Number(lastCallArg(n, 'top'));
      const w = Number(lastCallArg(n, 'w')),
        h = Number(lastCallArg(n, 'h'));
      return { id: n.idName, x, y, right: x + w, bottom: y + h };
    });
  const cards = rects.filter((r) => r.id);
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    // A one-pixel connector may touch a card's border.
    expect(
      rects.filter(
        (r) =>
          r !== card &&
          r.x < card.right - 1 &&
          r.right > card.x + 1 &&
          r.y < card.bottom - 1 &&
          r.bottom > card.y + 1,
      ),
    ).toEqual([]);
  }
}
