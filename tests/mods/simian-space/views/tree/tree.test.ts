import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../../../src/mods/simian-space/model/types.ts';
import {
  Branches,
  frameFor,
  jumpCenter,
  pathFor,
} from '../../../../../src/mods/simian-space/views/tree/branches.ts';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { TreeView } = await importMod<{
  TreeView: new () => { render(p: Record<string, unknown>): RecordedNode };
}>('views/tree/index.ts');
const nowMs = 1_760_000_000_000;
const snapshot = buildDemoSnapshot(nowMs);
const index = indexSnapshot(snapshot);
const navigation: SelectionTarget = { kind: 'system', systemId: 'sys-nav' };
const architect: SelectionTarget = { kind: 'body', bodyId: 'planet-arch' };

describe('Tree canvas', () => {
  for (const [questions, failures] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    test(`tree shows ${questions} requests and ${failures} failures separately`, () => {
      const { props, draw, click } = harness();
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
      props.camera.x = 600;
      props.canvasWidth = 154;
      const edge = findById(draw(), 'tree-more-right');
      if (!edge) throw new Error('No edge');
      for (const part of [node, edge]) {
        const label = collectText(part).join(' ');
        expect(label.includes('! 1')).toBe(Boolean(questions));
        expect(label.includes('1 failed')).toBe(Boolean(failures));
        expect(label).not.toContain('! 0');
      }
      click('tree-more-right');
      const after = draw();
      const following = findById(after, 'tree-more-right');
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
      const system = pathFor(tree.layout(next), navigation, next).at(-1);
      if (!system) throw new Error('No branch');
      const planet = system.children.find((c) => c.value.id === 'planet-arch');
      if (!planet) throw new Error('No planet');
      expect(planet.x).not.toBe(system.x);
      expect(jumpCenter(system, 100)).toBe(status === 'idle' ? system.x : planet.x);
      expect(jumpCenter(system, system.span)).toBe(system.x);
    }
  });
  test('can open siblings and separate roots together, then fold and reopen without overlap or lost choices', () => {
    const tree = new Branches();
    for (const system of snapshot.systems)
      tree.reveal({ kind: 'system', systemId: system.id }, index);
    const expanded = tree.layout(index);
    const machines = expanded.roots;
    const systems = machines.flatMap((m) => m.children);
    const planets = systems.flatMap((s) => s.children);
    expect(systems).toHaveLength(snapshot.systems.length);
    expect(planets).toHaveLength(snapshot.bodies.filter((body) => body.role === 'planet').length);
    for (const row of [machines, systems, planets]) {
      let right = -1;
      for (const node of row) {
        expect(node.x - node.w / 2).toBeGreaterThan(right);
        right = node.x + node.w / 2;
        for (const child of node.children) {
          expect(child.y).toBeGreaterThan(node.y + node.h);
          expect(Math.abs(child.x - node.x) + child.w / 2).toBeLessThanOrEqual(node.span / 2);
        }
      }
      expect(right).toBeLessThanOrEqual(expanded.width);
    }
    const first = machines[0];
    if (!first) throw new Error('missing root');
    tree.toggle(first);
    expect(tree.layout(index).roots[0]?.children).toHaveLength(0);
    expect(tree.layout(index).roots[1]?.children.length).toBeGreaterThan(0);
    tree.toggle(first);
    expect(tree.layout(index)).toEqual(expanded);
  });

  test('revealing a helper opens its planet and retains a readable frame for the branch', () => {
    const tree = new Branches();
    const moon: SelectionTarget = { kind: 'body', bodyId: 'moon-schema' };
    tree.reveal(moon, index);
    const forest = tree.layout(index);
    const path = pathFor(forest, moon, index);
    expect(path.map((node) => node.value.id)).toEqual(['mach-orbital', 'sys-nav', 'planet-arch']);
    const parent = path[1];
    if (!parent) throw new Error('missing system');
    const desktop = frameFor(parent, 1000, 720);
    expect(desktop.zoom).toBe(1);
    expect(desktop.y).toBeGreaterThanOrEqual(44);
    expect(desktop.y + forest.height).toBeLessThanOrEqual(720 - 44);
    const small = frameFor(parent, 460, 488);
    expect(small.zoom).toBeGreaterThan(0.7);
    expect(small.y + parent.y * small.zoom).toBeGreaterThanOrEqual(44);
    expect(small.y + forest.height * small.zoom).toBeLessThanOrEqual(488 - 44);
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
      const text = collectText(draw());
      expect(text).toContain('Architect');
      expect(text).toContain(
        status === 'blocked' ? '! Schema Check asks' : '× Schema Check failed',
      );
      click('tree-mini-moon-schema');
      expect(props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
    }
  });

  test('narrow framing preserves readable names and offers a pan to another branch', () => {
    const { props, draw, click } = harness();
    props.canvasWidth = 410;
    props.index = indexSnapshot({
      ...snapshot,
      systems: snapshot.systems.map((system) => ({ ...system, attentionCount: 2 })),
      bodies: snapshot.bodies.map((b) =>
        b.role === 'planet' ? { ...b, status: 'blocked' as const } : b,
      ),
    });
    draw();
    const { x, zoom } = props.camera;
    expect(zoom).toBeGreaterThanOrEqual(0.48);
    const jump = findById(draw(), 'tree-more-right');
    if (!jump) throw new Error('No jump to the right');
    expect(collectText(jump).join(' ')).toContain('! 2');
    click('tree-more-right');
    expect(props.camera.x).toBeLessThan(x);
    expect(props.camera.zoom).toBe(zoom);
  });
  test('machines alone do not consume the first agent reveal', () => {
    const { props, draw } = harness();
    props.index = indexSnapshot({ ...snapshot, bodies: [] });
    draw();
    draw();
    props.index = index;
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    expect(props.camera.zoom).toBeCloseTo(0.9);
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
    expect(props.selection.kind).toBe('machine');
    props.camera.dragged = false;
    click(machine);
    expect(findById(draw(), 'tree-moon-moon-schema')).not.toBeNull();
    click('tree-system-sys-nav');
    click('tree-system-sys-nav');
    expect(props.selection).toEqual(navigation);
    const text = collectText(draw());
    expect(text).toContain('Architect');
    expect(text).toContain('CTX');
    expect(findById(draw(), machine)).not.toBeNull();
    click('tree-peek-planet-arch');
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
    expect(collectText(panel)).toContain('☾ Schema Check');
    expect(findById(panel, 'tree-peek-planet-arch')).toBeNull();
    click('tree-peek-moon-schema');
    expect(peeked).toEqual(['moon-schema']);
    click('tree-in-universe');
    expect(shown).toEqual([props.selection]);
    click('tree-body-planet-arch-crumb');
    expect(props.selection).toEqual(architect);
    props.canPeek = () => false;
    expect(findById(draw(), 'tree-peek-planet-arch')?.onClick).toBeNull();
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
    canPeek: () => true,
    peek: (body: Body) => peeked.push(body.id),
    showOther: (target: SelectionTarget) => shown.push(target),
    planet: (body: Body) => {
      drawn.push(body.id);
      return createNode('div');
    },
    orbitPhase: () => 0,
  };
  const draw = () => view.render(props);
  const click = (id: string) => {
    const element = findById(draw(), id);
    if (!element?.onClick) throw new Error(`Expected clickable ${id}`);
    element.onClick({ click_count: 1 }, makeFakeContext());
  };
  return { props, draw, click, peeked, shown, drawn };
}
