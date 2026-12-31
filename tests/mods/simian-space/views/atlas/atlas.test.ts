import { describe, expect, test } from 'bun:test';
import type { ActionAvailability } from '../../../../../src/mods/simian-space/model/actions.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  SelectionTarget,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  AtlasPositions,
  keyFor,
} from '../../../../../src/mods/simian-space/views/atlas/positions.ts';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { AtlasView } = await importMod<{
  AtlasView: new () => {
    prepare(s: SimianSpaceSnapshot): void;
    render(p: Record<string, unknown>): RecordedNode;
  };
}>('views/atlas/index.ts');
const nowMs = 1_760_000_000_000;
const system: SelectionTarget = { kind: 'system', systemId: 'sys-nav' };
const architect: SelectionTarget = { kind: 'body', bodyId: 'planet-arch' };

describe('Universe atlas', () => {
  for (const [questions, failures] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    test(`atlas shows ${questions} requests and ${failures} failures separately`, () => {
      const h = harness();
      const m = h.props.index.machineById.get('mach-orbital');
      if (!m) throw new Error('No machine');
      m.attentionCount = questions;
      const f = h.props.index.attention.byMachine;
      if (failures) f.set(m.id, failures);
      else f.delete(m.id);
      const node = findById(h.draw(), 'atlas-label-galaxy/mach-orbital');
      if (!node) throw new Error('No machine label');
      const line = collectText(node).join(' ');
      expect(line).not.toContain('! 0');
      expect(line.includes('1 failed')).toBe(Boolean(failures));
      expect(line.includes(failures ? '! 1' : '1 waiting')).toBe(Boolean(questions));
    });
  }
  test('keeps the spiral layer through zoom and releases it on theme, density, removal, and close', async () => {
    const { Galaxies } = await importMod<{
      Galaxies: new () => {
        prepare(
          ids: string[],
          activity: Map<string, { sum: number; reported: number; total: number }>,
        ): void;
        draw(id: string, color: string, size: number, foreground: string): unknown;
        flush(cx: unknown): void;
        close(): void;
      };
    }>('views/atlas/spiral.ts');
    const galaxies = new Galaxies();
    let made = 0;
    let released = 0;
    const cx = {
      new(ViewClass: new () => { render(): unknown }) {
        made++;
        new ViewClass().render();
        return {
          release() {
            released++;
            return true;
          },
        };
      },
    };
    const draw = (size: number, color = '#992200') => {
      galaxies.draw('star', color, size, '#ffffff');
      galaxies.flush(cx);
    };
    galaxies.prepare(['star'], new Map());
    draw(40);
    draw(80);
    expect(made).toBe(1);
    draw(80, '#123456');
    expect(released).toBe(1);
    galaxies.prepare(['star'], new Map([['star', { sum: 140, reported: 1, total: 1 }]]));
    expect(released).toBe(2);
    draw(80);
    galaxies.prepare([], new Map());
    expect(released).toBe(3);
    galaxies.prepare(['star'], new Map());
    draw(40);
    galaxies.close();
    expect(made).toBe(4);
    expect(released).toBe(made);
  });
  test('small crews show actual planet pictures at fit', () => {
    const h = harness();
    h.props.camera.zoom = h.props.camera.fitZoom;
    h.draw();
    expect(h.sizes.length).toBeGreaterThan(0);
    expect(Math.min(...h.sizes)).toBeGreaterThanOrEqual(22);
  });
  test('a fitted overview gives planets more space than helpers and retains readable sizes', () => {
    const h = harness();
    h.props.camera.zoom = h.props.camera.fitZoom;
    h.draw();
    const size = (id: string) => h.sizes[h.drawn.indexOf(id)] ?? 0;
    expect(size('planet-arch')).toBeGreaterThanOrEqual(44);
    expect(size('moon-schema')).toBeGreaterThanOrEqual(26);
    expect(size('planet-arch')).toBeGreaterThan(size('moon-schema'));
  });
  test('adding a host and reordering peers keeps settled anchors and orbit slots', () => {
    const s = buildDemoSnapshot(nowMs);
    const atlas = new AtlasPositions();
    atlas.prepare(s);
    const sites = atlas.sites;
    const first = s.machines[0];
    if (!first) throw new Error('expected machine');
    s.machines.unshift({ ...first, id: 'additional', systemIds: [] });
    s.bodies.reverse();
    atlas.prepare(s);
    expect(atlas.sites.size).toEqual(sites.size + 1);
    for (const [key, point] of sites) {
      const next = atlas.sites.get(key);
      expect(next?.x).toEqual(point.x);
      expect(next?.y).toEqual(point.y);
    }
  });
  test('helpers use the parent size scale, with clearance for a full revolution', () => {
    const s = buildDemoSnapshot(nowMs);
    const host = s.bodies.find((b) => b.id === 'planet-arch');
    const helper = s.bodies.find((b) => b.id === 'moon-schema');
    if (!(host && helper)) throw new Error('expected helper');
    host.modelName = 'Haiku';
    helper.modelName = 'Fable';
    const atlas = new AtlasPositions();
    atlas.prepare(s);
    const parent = atlas.sites.get(keyFor(architect));
    const moon = atlas.sites.get('world/moon-schema');
    if (!(moon && parent)) throw new Error('missing pair');
    expect(moon.radius).toBeGreaterThan(parent.radius);
    expect(moon.lane).toBeGreaterThan(moon.radius + parent.radius);
    for (const node of atlas.sites.values()) {
      if (node.target.kind === 'machine') continue;
      let distance = node.radius;
      for (const child of node.children) {
        expect(child.lane - child.extent).toBeGreaterThan(distance);
        distance = child.lane + child.extent;
      }
    }
  });
  test('absent rates and measured zero stay distinct', () => {
    const s = buildDemoSnapshot(nowMs);
    const atlas = new AtlasPositions();
    for (const b of s.bodies) {
      delete b.rates;
    }
    atlas.prepare(s);
    expect(atlas.activity.get('mach-orbital')?.reported).toBe(0);
    for (const b of s.bodies)
      b.rates = { writtenPerMin: 0, readPerMin: 0, readCachedPerMin: 0, rateCovered: true };
    atlas.prepare(s);
    expect(atlas.activity.get('mach-orbital')?.reported).toBeGreaterThan(0);
    expect(atlas.activity.get('mach-orbital')?.sum).toBe(0);
  });
  test('selection, stationary child list, preview, jump, and dismissal work without a drill route', () => {
    const h = harness();
    h.props.reveal = system;
    h.draw();
    h.props.reveal = null;
    h.props.camera.dragged = true;
    h.click('atlas-point-star/sys-nav');
    expect(h.props.selection).toEqual({ kind: 'none' });
    h.props.camera.dragged = false;
    h.click('atlas-point-star/sys-nav');
    h.click('atlas-child-world/planet-arch');
    expect(h.props.selection).toEqual(architect);
    expect(collectText(h.draw()).join(' ')).toContain('Context');
    h.click('atlas-terminal');
    expect(h.peeked).toEqual(['planet-arch']);
    h.click('atlas-tree');
    expect(h.shown).toEqual([architect]);
    h.click('atlas-child-world/moon-schema');
    expect(h.props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
    h.click('atlas-parent');
    expect(h.props.selection).toEqual(architect);
    h.click('atlas-close');
    expect(h.props.selection).toEqual({ kind: 'none' });
  });
  test('Terminal and Focus sit side by side, Focus keeps the selection, and Center and Tree are icons', () => {
    const h = harness();
    const body = h.props.index.bodyById.get('planet-arch');
    if (!body) throw new Error('Missing planet');
    body.paneId = 'pane-arch';
    h.props.selection = architect;
    const root = h.draw();
    const button = (id: string) => {
      const node = findById(root, id);
      if (!node) throw new Error(id);
      return node;
    };
    expect(collectText(button('atlas-terminal'))).toContain('Terminal');
    expect(collectText(button('atlas-focus'))).toContain('Focus');
    expect(button('atlas-focus').tooltipText).toBe('Show this terminal in the terminal area');
    expect(collectText(button('atlas-center'))).not.toContain('Center');
    expect(button('atlas-center').tooltipText).toBe('Center the map here');
    expect(collectText(button('atlas-tree'))).not.toContain('Tree');
    h.click('atlas-focus');
    expect(h.focused).toEqual(['planet-arch']);
    expect(h.props.selection).toEqual(architect);
    h.click('atlas-terminal');
    expect(h.peeked).toEqual(['planet-arch']);

    body.paneId = null;
    const paneless = findById(h.draw(), 'atlas-focus');
    expect(paneless?.tooltipText).toBe('Agent has no pane; use Terminal');
  });

  test('message edges follow both participants, preserve status ink, and expire with the line', () => {
    const h = harness();
    const { snapshot, index, t } = h.props;
    const ink = t as Record<string, string>;
    const msg = snapshot.exchanges[0];
    const moon = index.bodyById.get('moon-schema');
    if (!(msg && moon)) throw new Error('Missing message fixture');
    snapshot.exchanges = [{ ...msg, fromId: moon.id, fromLabel: 'Schema Check' }];
    function label(tree: RecordedNode, id: string) {
      const node = findById(tree, `atlas-label-world/${id}`);
      if (!node) throw new Error(id);
      return node;
    }
    const root = h.draw();
    const sender = label(root, moon.id);
    expect(lastCallArg(sender, 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(sender, 'text_color')).toBe(ink.attentionBeacon);
    expect(lastCallArg(label(root, msg.toId), 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(label(root, 'planet-arch'), 'border_color')).not.toBe(ink.cyan);
    expect(findById(root, `traffic-${msg.id}`)?.tooltipText).toContain('1 message');
    moon.status = 'error';
    const failed = label(h.draw(), moon.id);
    expect(lastCallArg(failed, 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(failed, 'text_color')).toBe(ink.cardFlag);
    h.props.nowMs += 3600000;
    const expired = h.draw();
    expect(lastCallArg(label(expired, moon.id), 'border_color')).not.toBe(ink.cyan);
    expect(lastCallArg(label(expired, msg.toId), 'border_color')).not.toBe(ink.cyan);
  });

  test('a failed moon stays distinct from a question at overview scale', () => {
    const h = harness();
    const moon = h.props.index.bodyById.get('moon-schema');
    if (!moon) throw new Error('Missing helper');
    moon.status = 'error';
    h.props.camera.zoom = 0.1;
    const label = findById(h.draw(), 'atlas-label-world/moon-schema');
    if (!label) throw new Error('Missing error');
    expect(collectText(label).join(' ')).toContain('×');
  });
  test('waiting helpers take label priority over quiet bodies even at overview scale', () => {
    const h = harness();
    h.props.camera.zoom = 0.1;
    for (const id of ['world/moon-schema', 'star/sys-nav', 'galaxy/mach-orbital']) {
      const label = findById(h.draw(), `atlas-label-${id}`);
      if (!label) throw new Error(`Missing alert on ${id}`);
      expect(collectText(label).join(' ')).toContain('!');
    }
    h.click('atlas-label-world/moon-schema');
    expect(h.props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
  });
  test('machine labels near the left edge remain on screen and clear of the inspector', () => {
    const h = harness();
    h.props.canvasWidth = 580;
    h.props.camera.x = 34;
    h.props.camera.y = 470;
    h.props.selection = architect;
    const tag = findById(h.draw(), 'atlas-label-galaxy/mach-orbital');
    if (!tag) throw new Error('Missing machine label');
    const edge = (method: string) =>
      Number(tag.calls.filter((call) => call.method === method).at(-1)?.args[0]);
    expect(edge('left')).toBeGreaterThan(0);
    const panel = findById(h.draw(), 'atlas-inspect');
    if (!panel) throw new Error('Missing inspector');
    const upper = panel.calls.some((c) => c.method === 'top');
    expect(upper).toBe(true);
    expect(edge('top')).toBeGreaterThan(300);
    expect(edge('top') + 43).toBeLessThan(h.props.canvasHeight);
  });
  test('a moon travels along with its moving parent and a distant view culls raster demand', () => {
    const h = harness();
    h.props.reveal = architect;
    const positions = () => {
      const tree = h.draw();
      return ['planet-arch', 'moon-schema'].map((id) => {
        const node = findById(tree, `atlas-point-world/${id}`);
        const axis = (axisName: string) =>
          Number(node?.calls.find((c) => c.method === axisName)?.args[0]);
        return { x: axis('left'), y: axis('top') };
      });
    };
    const before = positions();
    h.props.reveal = null;
    h.setPhase(Math.PI);
    const delta = positions().map((point, i) => ({
      x: point.x - Number(before[i]?.x),
      y: point.y - Number(before[i]?.y),
    }));
    const [planet, moon] = delta;
    if (!(planet && moon)) throw new Error('Missing orbital pair');
    expect(Math.hypot(planet.x, planet.y)).toBeGreaterThan(4);
    expect(moon.x).toBeCloseTo(planet.x, 2);
    expect(moon.y).toBeCloseTo(planet.y, 2);
    h.drawn.length = 0;
    h.props.camera.x = -1e6;
    h.draw();
    expect(h.drawn).toEqual([]);
  });
});

test('a machine caption holds its place through a complete orbit', () => {
  const h = harness();
  const location = () => {
    const label = findById(h.draw(), 'atlas-label-galaxy/mach-orbital');
    if (!label) throw new Error('missing galaxy');
    return label.calls
      .filter((c) => c.method === 'left' || c.method === 'top')
      .map((c) => c.args[0]);
  };
  const initial = location();
  for (let i = 1; i <= 24; i++) {
    h.setPhase((i * Math.PI) / 12);
    expect(location()).toEqual(initial);
  }
});

function harness() {
  const snapshot = buildDemoSnapshot(nowMs);
  const view = new AtlasView();
  view.prepare(snapshot);
  const shown: SelectionTarget[] = [];
  const peeked: string[] = [];
  const focused: string[] = [];
  const drawn: string[] = [];
  const sizes: number[] = [];
  let phase = 0;
  const props = {
    canvasWidth: 1200,
    canvasHeight: 780,
    t: uiTokens(),
    index: indexSnapshot(snapshot),
    snapshot,
    nowMs,
    motionTime: 0,
    freeze: () => {},
    animate: () => {},
    camera: {
      x: 600,
      y: 350,
      zoom: 0.65,
      fitZoom: 0.35,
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
    terminalAction: (): ActionAvailability => ({ available: true, tooltip: 'Open terminal' }),
    openTerminal: (body: Body) => peeked.push(body.id),
    focusAction: (body: Body): ActionAvailability =>
      body.paneId === null
        ? { available: false, reason: 'Agent has no pane; use Terminal' }
        : { available: true, tooltip: 'Focus this agent in its workspace' },
    focusAgent: (body: Body) => focused.push(body.id),
    showOther: (target: SelectionTarget) => shown.push(target),
    planet: (body: Body, size: number) => {
      sizes.push(size);
      drawn.push(body.id);
      return createNode('div');
    },
    orbitPhase: (body: Body) => (body.id === 'planet-arch' ? phase : 0),
  };
  const draw = () => view.render(props);
  const click = (id: string) => {
    const element = findById(draw(), id);
    if (!element?.onClick) throw new Error(`Missing click ${id}`);
    element.onClick({ click_count: 1 }, makeFakeContext());
  };
  return {
    draw,
    click,
    props,
    drawn,
    sizes,
    shown,
    peeked,
    focused,
    setPhase: (n: number) => {
      phase = n;
    },
  };
}
