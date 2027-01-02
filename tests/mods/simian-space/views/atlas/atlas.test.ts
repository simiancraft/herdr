import { afterEach, describe, expect, test } from 'bun:test';
import type { ActionAvailability } from '../../../../../src/mods/simian-space/model/actions.ts';
import { ART } from '../../../../../src/mods/simian-space/model/assets.ts';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import type { NavAction } from '../../../../../src/mods/simian-space/model/nav/state.ts';
import type { WayIn } from '../../../../../src/mods/simian-space/model/nav/way-in.ts';
import type { Lens } from '../../../../../src/mods/simian-space/model/select/lens.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  Body,
  SelectionTarget,
  SimianSpaceSnapshot,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  AtlasPositions,
  homeOf,
  keyFor,
} from '../../../../../src/mods/simian-space/views/atlas/positions.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import { type NestedViewClass, nestedView } from '../../../../nested-view.ts';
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
  resetHerdrMock,
  signsOf,
} from '../../kit-standin.ts';
import { panelHeight } from '../../panel-height.ts';

await installKitStandin();
const { uiTokens, OPACITY } = await importMod<{
  uiTokens: () => unknown;
  OPACITY: Record<string, number>;
}>('ui/tokens.ts');
const { AtlasView } = await importMod<{
  AtlasView: new () => {
    prepare(s: SimianSpaceSnapshot): void;
    cornerFor(p: unknown, target: SelectionTarget): { left: number; top: number } | null;
    render(p: Record<string, unknown>): RecordedNode;
  };
}>('views/atlas/index.ts');
const { sunSize } = await importMod<{ sunSize: (zoom: number) => { glow: number } }>(
  'views/atlas/sun.ts',
);
const nowMs = 1_760_000_000_000;
const system: SelectionTarget = { kind: 'system', systemId: 'sys-nav' };
const architect: SelectionTarget = { kind: 'body', bodyId: 'planet-arch' };

afterEach(resetHerdrMock);

describe('Universe atlas', () => {
  test('a planet panned under the rail remains clickable until it leaves the window', () => {
    const h = harness();
    const id = 'atlas-point-world/planet-arch';
    const start = findById(h.draw(), id);
    if (!start) throw new Error('Missing planet');
    h.props.camera.x -= Number(lastCallArg(start, 'left')) + 150;
    expect(findById(h.draw(), id)).toBeNull();
    Object.assign(h.props, { railWidth: 232 });
    h.click(id);
    expect(h.props.selection).toEqual(architect);
    h.props.camera.x -= 250;
    expect(findById(h.draw(), id)).toBeNull();
  });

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
      expect(line.includes('1 failed')).toBe(Boolean(failures));
      expect(line.includes('1 needs you')).toBe(Boolean(questions));
      expect(line).not.toContain('0 need');
    });
  }
  test('keeps the spiral layer through zoom and releases it on theme, density, removal, and close', async () => {
    const { Galaxies } = await importMod<{
      Galaxies: new () => {
        prepare(ids: string[], activity: Map<string, { sum: number; reported: number }>): void;
        draw(id: string, color: string, size: number, foreground: string): unknown;
        flush(cx: unknown): void;
        close(): void;
      };
    }>('views/atlas/spiral.ts');
    const galaxies = new Galaxies();
    let made = 0;
    let released = 0;
    const cx = {
      new(ViewClass: NestedViewClass, props: unknown) {
        made++;
        nestedView(ViewClass, props).render();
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
    galaxies.prepare(['star'], new Map([['star', { sum: 140, reported: 1 }]]));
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
  test('no set of places holds itself, kept or dropped, so none waits for a clean-up', () => {
    const s = buildDemoSnapshot(nowMs);
    const atlas = new AtlasPositions();
    atlas.prepare(s);
    const kept = atlas.sites;
    const before = JSON.stringify(Array.from(kept.values()));
    expect(atlas.prepare(s)).toBe(false);
    expect(atlas.sites).toBe(kept);
    expect(atlas.compactAlternative(s)).toBeNull();
    expect(JSON.stringify(Array.from(kept.values()))).toBe(before);
    const leaving = s.bodies.findIndex((b) => b.id === 'moon-schema');
    expect(leaving).toBeGreaterThanOrEqual(0);
    s.bodies.splice(leaving, 1);
    expect(atlas.prepare(s)).toBe(true);
    expect(atlas.sites).not.toBe(kept);
    // A value that leads back to itself cannot be written as JSON.
    for (const sites of [kept, atlas.sites])
      expect(() => JSON.stringify(Array.from(sites.values()))).not.toThrow();
  });
  test('a helper belongs to the system of its planet, and a place of its own to itself', () => {
    const atlas = new AtlasPositions();
    atlas.prepare(buildDemoSnapshot(nowMs));
    const at = (key: string) => {
      const site = atlas.sites.get(key);
      if (!site) throw new Error(`No place ${key}`);
      return site;
    };
    expect(homeOf(at('world/moon-schema'), atlas.sites)).toBe(at('star/sys-nav'));
    expect(homeOf(at('star/sys-nav'), atlas.sites)).toBe(at('star/sys-nav'));
    expect(homeOf(at('galaxy/mach-orbital'), atlas.sites)).toBe(at('galaxy/mach-orbital'));
  });
  test('Center frames the system of a helper, and a second click on a planet opens it', () => {
    const framed = (press: (h: ReturnType<typeof harness>) => void) => {
      const h = harness();
      h.props.selection = { kind: 'body', bodyId: 'moon-schema' };
      h.draw();
      press(h);
      const { x, y, zoom } = h.props.camera;
      return [x, y, zoom];
    };
    const sun = framed((h) => {
      h.props.selection = system;
      h.click('atlas-center');
    });
    expect(framed((h) => h.click('atlas-center'))).toEqual(sun);
    const still = framed(() => undefined);
    expect(still).not.toEqual(sun);
    const twice = framed((h) => {
      h.click('atlas-point-world/planet-arch', 2);
      expect(h.presses).toEqual([2]);
    });
    expect(twice).toEqual(still);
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
    const wordOf = (node: RecordedNode) => node.childNodes[0]?.childNodes[1] ?? node;
    const root = h.draw();
    const sender = label(root, moon.id);
    expect(lastCallArg(sender, 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(wordOf(sender), 'text_color')).toBe(ink.attentionBeacon);
    expect(lastCallArg(label(root, msg.toId), 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(label(root, 'planet-arch'), 'border_color')).not.toBe(ink.cyan);
    expect(findById(root, `traffic-${msg.id}`)?.tooltipText).toContain('1 message');
    moon.status = 'error';
    const failed = label(h.draw(), moon.id);
    expect(lastCallArg(failed, 'border_color')).toBe(ink.cyan);
    expect(lastCallArg(wordOf(failed), 'text_color')).toBe(ink.cardFlag);
    h.props.nowMs += 3600000;
    const expired = h.draw();
    expect(lastCallArg(label(expired, moon.id), 'border_color')).not.toBe(ink.cyan);
    expect(lastCallArg(label(expired, msg.toId), 'border_color')).not.toBe(ink.cyan);
  });

  test('a press goes to the message that shows its text, also below a galaxy or a name', () => {
    const h = harness();
    const msg = h.props.snapshot.exchanges[0];
    if (!msg) throw new Error('Missing message fixture');
    const message = `traffic-${msg.id}`;
    const press = (above: string, hovered: string | null): SelectionTarget => {
      Object.assign(h.props, { hoveredMessage: hovered, selection: { kind: 'none' } });
      const root = h.draw();
      // The host tells the topmost first, and then what lies below it.
      const met = [above, message].map((id) => findById(root, id));
      if (met.includes(null)) throw new Error(`Missing ${above} or the message`);
      expect(met.filter((node) => node?.tooltipText).length).toBe(hovered ? 1 : 2);
      const event = { button: 'left', position: { x: 9, y: 9 }, click_count: 1 };
      for (const node of met) node?.mouseDown.get('left')?.(event, makeFakeContext());
      for (const node of met) node?.mouseUp.get('left')?.(event, makeFakeContext());
      for (const node of met) node?.click?.(event, makeFakeContext());
      return h.props.selection;
    };
    for (const [above, target] of [
      ['atlas-point-galaxy/mach-orbital', { kind: 'machine', machineId: 'mach-orbital' }],
      ['atlas-label-galaxy/mach-orbital', { kind: 'machine', machineId: 'mach-orbital' }],
      ['atlas-point-world/planet-arch', architect],
    ] as const) {
      expect(press(above, msg.id)).toEqual({ kind: 'exchange', exchangeId: msg.id });
      expect(press(above, null)).toEqual(target);
    }
  });

  test('a press goes to the message between a sun and the area around it', () => {
    const h = harness();
    const msg = h.props.snapshot.exchanges[0];
    if (!msg) throw new Error('Missing message fixture');
    h.props.camera.zoom = 0.3;
    Object.assign(h.props, { hoveredMessage: msg.id });
    const root = h.draw();
    const ids = ['atlas-point-star/sys-nav', `traffic-${msg.id}`, 'atlas-area-star/sys-nav'];
    const met = ids.map((id) => findById(root, id));
    if (met.includes(null)) throw new Error('Missing the sun, its area, or the message');
    const at = { x: 9, y: 9 };
    const event = { button: 'left', position: at, local_position: at, click_count: 1 };
    for (const node of met) node?.mouseDown.get('left')?.(event, makeFakeContext());
    met[0]?.click?.(event, makeFakeContext());
    expect(h.props.selection).toEqual({ kind: 'exchange', exchangeId: msg.id });
  });

  test('between two renders a message glides on, arrives at its receiver, and sets out at its sender', () => {
    const h = harness();
    const props = h.props as typeof h.props & { glideMs?: number };
    const msg = props.snapshot.exchanges[0];
    if (!msg) throw new Error('Missing message fixture');
    props.snapshot.exchanges = [msg];
    const at = (motionTime: number, glideMs = 250) => {
      Object.assign(props, { motionTime, glideMs });
      const node = findById(h.draw(), `traffic-${msg.id}`);
      if (!node) throw new Error('Missing message');
      const moves = node.calls.filter((call) => call.method === 'transition');
      return {
        x: Number(lastCallArg(node, 'left')),
        y: Number(lastCallArg(node, 'top')),
        properties: moves.map((call) => call.args[0]),
        policies: moves.map((call) => call.args[1]),
      };
    };
    const over = (from: { x: number; y: number }, to: { x: number; y: number }) =>
      Math.hypot(to.x - from.x, to.y - from.y);
    const linear = (duration: number) => [
      { duration, easing: 'linear' },
      { duration, easing: 'linear' },
    ];

    // The only message of a route is half way at 0, at its receiver at 2400, and back at 4800.
    at(0);
    const early = at(250);
    const later = at(500);
    expect(later.properties).toEqual(['left', 'top']);
    expect(later.policies).toEqual(linear(250));
    const perStep = over(early, later);
    expect(perStep).toBeGreaterThan(0);

    // Its last step is a little longer, and ends where the next trip would end, too.
    const last = at(2_200);
    expect(last.policies).toEqual(linear(250));
    expect(over(at(2_399), last)).toBe(0);
    expect(over(early, last)).toBeCloseTo((perStep * (2_400 - 250)) / 250, 6);

    // No glide back over the whole way, and the next step starts from the sender.
    const back = at(2_410);
    expect(back.policies).toEqual(linear(1));
    expect(over(back, last)).toBeCloseTo((perStep * 4_790) / 250, 6);
    expect(at(2_660).policies).toEqual(linear(250));

    // A map that is dragged takes its messages along at once.
    props.camera.x += 40;
    expect(at(2_700).policies).toEqual([]);
    expect(at(2_900, 0).policies).toEqual([]);
  });

  test('a failed moon stays distinct from a question at overview scale', () => {
    const h = harness();
    const moon = h.props.index.bodyById.get('moon-schema');
    if (!moon) throw new Error('Missing helper');
    moon.status = 'error';
    h.props.camera.zoom = 0.1;
    const label = findById(h.draw(), 'atlas-label-world/moon-schema');
    if (!label) throw new Error('Missing error');
    expect(signsOf(label)).toContain('[failed]');
  });
  test('waiting helpers take label priority over quiet bodies even at overview scale', () => {
    const h = harness();
    h.props.camera.zoom = 0.1;
    for (const id of ['world/moon-schema', 'star/sys-nav', 'galaxy/mach-orbital']) {
      const label = findById(h.draw(), `atlas-label-${id}`);
      if (!label) throw new Error(`Missing alert on ${id}`);
      expect(signsOf(label)).toContain('[attention]');
    }
    h.click('atlas-label-world/moon-schema');
    expect(h.props.selection).toEqual({ kind: 'body', bodyId: 'moon-schema' });
  });
  test('machine labels near the left edge remain on screen and clear of the inspector', () => {
    const h = harness();
    h.props.canvasWidth = 580;
    h.props.camera.y = 470;
    h.props.selection = architect;
    for (const x of [34, 120, 210]) {
      h.props.camera.x = x;
      const tag = findById(h.draw(), 'atlas-label-galaxy/mach-orbital');
      if (!tag) throw new Error('Missing machine label');
      const edge = (method: string) => Number(lastCallArg(tag, method));
      expect(edge('left')).toBeGreaterThan(0);
      const panel = panelBox(h);
      expect(edge('left') + widthOf(tag) <= panel.left || edge('top') + 43 <= panel.top).toBe(true);
      expect(edge('top') + 43).toBeLessThan(h.props.canvasHeight);
    }
  });
  test('the map counts the height of the panel as it is drawn, for every kind', () => {
    const body = (bodyId: string) => ({ kind: 'body', bodyId }) as const;
    const seen = new Set<number>();
    for (const height of [780, 300])
      for (const target of [
        { kind: 'machine', machineId: 'mach-orbital' } as const,
        { kind: 'machine', machineId: 'mach-relay' } as const,
        system,
        architect,
        body('planet-review'),
        body('moon-schema'),
      ]) {
        const h = harness();
        h.props.canvasHeight = height;
        h.props.selection = target;
        const counted = h.corner(target);
        const drawn = panelBox(h);
        expect(counted?.left).toBe(drawn.left);
        expect(Math.abs(Number(counted?.top) - drawn.top)).toBeLessThan(1);
        seen.add(Math.round(drawn.top));
      }
    expect(seen.size).toBeGreaterThan(4);
  });
  test('no name and no button of the map lies under the panel, and both are back once it closes', () => {
    let covered = 0;
    for (const zoom of [0.1, 0.35, 0.65, 1.5])
      for (const x of [500, 700, 900])
        for (const target of [
          architect,
          system,
          { kind: 'machine', machineId: 'mach-orbital' },
        ] as const) {
          const h = harness();
          Object.assign(h.props.camera, { x, y: 500, zoom });
          h.props.selection = target;
          const { left, top } = panelBox(h);
          const under = () =>
            findNodes(h.draw(), ({ idName }) => /^atlas-(label-|door$)/.test(idName ?? '')).filter(
              (node) =>
                Number(lastCallArg(node, 'left')) + widthOf(node) > left &&
                Number(lastCallArg(node, 'top')) + 22 > top,
            );
          expect(under().map(({ idName }) => idName)).toEqual([]);
          h.props.selection = { kind: 'none' };
          covered += under().length;
        }
    expect(covered).toBeGreaterThan(20);
  });
  test('the words about messages stand beside the open panel, or not at all without room', () => {
    const h = harness();
    const words = () => {
      const line = findNodes(h.draw(), ({ texts }) =>
        texts.some((text) => text.startsWith('Messages · 60 min')),
      )[0];
      return line && Number(lastCallArg(line, 'right'));
    };
    expect(words()).toBe(12);
    h.props.selection = architect;
    expect(words()).toBe(1200 - panelBox(h).left + 12);
    h.props.canvasWidth = 550;
    expect(words()).toBeUndefined();
    h.props.selection = { kind: 'none' };
    expect(words()).toBe(12);
  });
  test('the card of a machine words its rates as the head of the agents does', () => {
    const h = harness();
    h.props.selection = { kind: 'machine', machineId: 'mach-orbital' };
    const crew = h.props.index.orderedBodies.filter((b) => b.machineId === 'mach-orbital');
    const card = (silent: number, usage: 'off' | 'on' = 'on') => {
      h.props.snapshot.usage = usage;
      for (const [i, body] of crew.entries()) {
        const rates = { readPerMin: 3000, readCachedPerMin: 0, writtenPerMin: 200 };
        if (i < silent) delete body.rates;
        else body.rates = { ...rates, rateCovered: true };
      }
      const panel = findById(h.draw(), 'atlas-inspect');
      if (!panel) throw new Error('Missing inspector');
      return { words: collectText(panel), tips: collectTooltips(panel) };
    };
    const sum = (agents: number, bound = '') =>
      `Read ${bound}${agents * 3}k · Written ${bound}${agents / 5}k / min`;
    expect(crew.length).toBeGreaterThan(6);
    expect(card(0).words).toContain(sum(crew.length));
    const partly = card(1);
    expect(partly.words).toContain(sum(crew.length - 1, '≥'));
    expect(partly.tips).toContain(
      `${sum(crew.length - 1, '≥')}\n1 of ${crew.length} agents did not report.`,
    );
    expect(card(crew.length).words).toContain('Tokens not reported');
    expect(card(0, 'off').words).toContain('Tokens off');
  });
  test('the card of an agent shows its context and rates whole, and its tooltip the rest', () => {
    const h = harness();
    h.props.selection = architect;
    const body = h.props.index.bodyById.get(architect.bodyId);
    if (!body) throw new Error('No agent');
    h.props.snapshot.usage = 'on';
    body.rates = {
      readPerMin: 3000,
      readCachedPerMin: 1000,
      writtenPerMin: 200,
      rateCovered: true,
    };
    const panel = findById(h.draw(), 'atlas-inspect');
    if (!panel) throw new Error('Missing inspector');
    const shown = collectText(panel).find((text) => text.includes('Read 3k')) ?? '';
    expect(shown.split('\n')).toEqual([
      expect.stringMatching(/^Context \d+%$/),
      'Read 3k · Written 200 / min',
    ]);
    expect(collectTooltips(panel).join()).toContain(`${shown}\nNew 2k · From cache 1k\n`);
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

describe('the way into a chosen sun', () => {
  const box = (h: ReturnType<typeof harness>, id: string) => boxOf(h.draw(), id);
  const boxOf = (root: RecordedNode, id: string) => {
    const node = findById(root, id);
    if (!node) return null;
    const last = (method: string) => Number(lastCallArg(node, method));
    return { x: last('left'), y: last('top'), w: widthOf(node), h: id === 'atlas-door' ? 28 : 22 };
  };
  type Rect = NonNullable<ReturnType<typeof box>>;
  const overlap = (a: Rect, b: Rect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const sunAt = (h: ReturnType<typeof harness>) => {
    const at = box(h, 'atlas-point-star/sys-nav');
    if (!at) throw new Error('Missing sun');
    return at;
  };

  const bringSun = (h: ReturnType<typeof harness>, x: number, y: number, zoom: number) => {
    const { camera } = h.props;
    const sun = sunAt(h);
    const worldX = (sun.x + sun.w / 2 - camera.x) / camera.zoom;
    const worldY = (sun.y + sun.w / 2 - camera.y) / camera.zoom;
    camera.set(x - worldX * zoom, y - worldY * zoom, zoom);
  };

  test('the sun and the panel each have a button, which goes with the choice', () => {
    const h = harness();
    expect(findById(h.draw(), 'atlas-door')).toBeNull();
    expect(findById(h.draw(), 'atlas-way-in')).toBeNull();
    h.click('atlas-point-star/sys-nav');
    expect(h.presses).toEqual([1]);
    expect(h.entered).toEqual([]);
    expect(findById(h.draw(), 'atlas-door')?.tooltipText).toBe('Open solar system');
    const panel = findById(h.draw(), 'atlas-inspect');
    const order = panel ? buttonIds(panel) : [];
    expect(order.slice(0, 2)).toEqual(['atlas-close', 'atlas-way-in']);
    h.click('atlas-door');
    h.click('atlas-way-in');
    const open = { type: 'zoom-system', systemId: 'sys-nav' } as const;
    expect(h.entered).toEqual([open, open]);
    h.props.camera.dragged = true;
    h.click('atlas-door');
    expect(h.entered).toHaveLength(2);
    h.click('atlas-close');
    expect(findById(h.draw(), 'atlas-door')).toBeNull();
  });

  test('a planet has both buttons, and the one beside it goes along without changing sides', () => {
    const h = harness();
    h.props.camera.dragged = false;
    h.click('atlas-point-world/planet-arch');
    expect(h.presses).toEqual([1]);
    h.props.selection = architect;
    bringSun(h, 800, 300, 1);
    const offset = () => {
      const door = box(h, 'atlas-door');
      const planet = findById(h.draw(), 'atlas-point-world/planet-arch');
      if (!(door && planet)) throw new Error('Missing button or planet');
      const half = widthOf(planet) / 2;
      const at = (method: string) => Number(lastCallArg(planet, method)) + half;
      return [door.x + door.w / 2 - at('left'), door.y + door.h / 2 - at('top')];
    };
    const [x = 0, y = 0] = offset();
    expect(Math.hypot(x, y)).toBeLessThan(60);
    for (let step = 1; step <= 36; step++) {
      h.setPhase((step * 2 * Math.PI) / 36);
      const [dx = 0, dy = 0] = offset();
      expect(Math.hypot(dx - x, dy - y), `step ${step}`).toBeLessThan(2);
    }
    h.click('atlas-door');
    h.click('atlas-way-in');
    const open = { type: 'zoom-body', bodyId: 'planet-arch' } as const;
    expect(h.entered).toEqual([open, open]);
  });

  test('the button stays on the map, beside the sun, and off its name at every edge and zoom', () => {
    for (const zoom of [0.1, 0.35, 0.65, 1.5, 3]) {
      for (const [x, y] of [
        [600, 400],
        [6, 300],
        [1194, 300],
        [700, 4],
        [700, 776],
        [1194, 4],
      ] as const) {
        const h = harness();
        h.props.selection = system;
        bringSun(h, x, y, zoom);
        const where = `zoom ${zoom} at ${x},${y}`;
        const door = box(h, 'atlas-door');
        if (!door) throw new Error(`Missing button, ${where}`);
        expect(door.x, where).toBeGreaterThanOrEqual(0);
        expect(door.y, where).toBeGreaterThanOrEqual(0);
        expect(door.x + door.w, where).toBeLessThanOrEqual(1200);
        expect(door.y + door.h, where).toBeLessThanOrEqual(780);
        const inside = door.x < x && x < door.x + door.w && door.y < y && y < door.y + door.h;
        expect(inside, where).toBe(false);
        const name = box(h, 'atlas-label-star/sys-nav');
        if (name) expect(overlap(name, door), where).toBe(false);
      }
    }
  });

  test.each([0.65, 1.5])(
    'at zoom %p the button keeps its spot below all that goes round',
    (zoom) => {
      const h = harness();
      h.props.selection = system;
      bringSun(h, 600, 400, zoom);
      const order = () => {
        const root = h.draw();
        const ids = root.childNodes.flatMap(({ idName }) => (idName ? [idName] : []));
        return { door: ids.indexOf('atlas-door'), ids };
      };
      const first = box(h, 'atlas-door');
      if (!first) throw new Error('Missing button');
      const steps = 72;
      for (let step = 0; step < steps; step++) {
        h.setPhase((step * 2 * Math.PI) / steps);
        expect(box(h, 'atlas-door'), `step ${step}`).toEqual(first);
        const planet = findById(h.draw(), 'atlas-point-world/planet-arch');
        if (!planet) throw new Error('Missing planet');
        const size = widthOf(planet);
        const at = {
          x: Number(lastCallArg(planet, 'left')),
          y: Number(lastCallArg(planet, 'top')),
          w: size,
          h: size,
        };
        // Room that no planet ever passes is taken where there is any.
        if (zoom > 1) expect(overlap(first, at), `step ${step}`).toBe(false);
      }
      const { door, ids } = order();
      for (const [at, id] of ids.entries()) {
        if (/^atlas-(point-world|label)/.test(id)) expect(at, id).toBeGreaterThan(door);
        if (/^atlas-(area|point-(star|galaxy))/.test(id)) expect(at, id).toBeLessThan(door);
      }
    },
  );

  describe('a small bright star', () => {
    const ZOOMS = Array.from({ length: 60 }, (_, step) => 0.03 * 1.095 ** step);
    const suns = (root: RecordedNode) =>
      root.childNodes.filter(({ idName }) => idName?.startsWith('atlas-point-star/'));
    const glowOf = (sun: RecordedNode) => {
      const glow = sun.childNodes.find(({ srcPath }) => srcPath === ART.starGlow);
      if (!glow) throw new Error(`No glow in ${sun.idName}`);
      return glow;
    };
    const size = (node: RecordedNode | undefined) => (node ? Number(lastCallArg(node, 'size')) : 0);

    test('its picture has two sizes over the whole zoom, and one color for each machine', () => {
      const h = harness();
      const sizes = new Set<number>();
      const colors = new Map<string, Set<unknown>>();
      for (const zoom of ZOOMS) {
        h.props.camera.zoom = zoom;
        for (const sun of suns(h.draw())) {
          const glow = glowOf(sun);
          sizes.add(size(glow));
          const id = h.props.index.systemById.get(sun.idName?.split('/')[1] ?? '')?.machineId;
          if (!id) throw new Error(`No machine for ${sun.idName}`);
          colors.set(id, (colors.get(id) ?? new Set()).add(lastCallArg(glow, 'text_color')));
        }
      }
      expect(sizes).toEqual(new Set([sunSize(0.03).glow, sunSize(6).glow]));
      expect(sizes.size).toBe(2);
      expect(colors.size).toBeGreaterThan(1);
      for (const [id, own] of colors) expect(own.size, id).toBe(1);
      expect(new Set([...colors.values()].flatMap((own) => [...own])).size).toBe(colors.size);
    });

    test('the pictures all suns ask for are as many after 600 steps of the zoom as after 12', () => {
      const pictures = (steps: number) => {
        const h = harness();
        const asked = new Set<string>();
        const collect = (node: RecordedNode) => {
          if (node.srcPath !== null)
            asked.add([node.srcPath, size(node), lastCallArg(node, 'text_color')].join(' '));
          node.childNodes.forEach(collect);
        };
        for (let step = 0; step < steps; step++) {
          h.props.camera.zoom = 0.03 * 200 ** (step / (steps - 1));
          suns(h.draw()).forEach(collect);
        }
        return [...asked].sort();
      };
      const few = pictures(12);
      expect(few.filter((picture) => picture.startsWith(ART.starGlow)).length).toBeGreaterThan(2);
      expect(few.length).toBeLessThanOrEqual(10);
      for (const picture of few) expect(Number(picture.split(' ')[1]), picture).toBeGreaterThan(0);
      expect(pictures(600)).toEqual(few);
    });

    test('its waiting mark is large enough to read, and no name, button, or bright middle is under or over it', () => {
      let names = 0;
      for (const zoom of ZOOMS) {
        const h = harness();
        h.props.selection = system;
        bringSun(h, 600, 400, zoom);
        const where = `zoom ${zoom}`;
        const root = h.draw();
        const door = boxOf(root, 'atlas-door');
        const sun = findById(root, 'atlas-point-star/sys-nav');
        if (!sun) throw new Error(`Missing sun, ${where}`);
        const sign = sun.childNodes.find((node) => signsOf(node).includes('[attention]'));
        if (!sign) throw new Error(`Missing mark, ${where}`);
        const side = size(sign);
        expect(side, where).toBeGreaterThanOrEqual(14);
        const frame = widthOf(sun);
        const away = frame / 2 - Number(lastCallArg(sign, 'right')) - side / 2;
        const core = size(sun.childNodes.find((node) => node.kind !== 'svg'));
        expect(core, where).toBeGreaterThan(0);
        expect(Math.hypot(away, away), where).toBeGreaterThanOrEqual((core + side) / 2);
        const disc = { x: 600 + away - side / 2, y: 400 - away - side / 2, w: side, h: side };
        if (!door) throw new Error(`Missing button, ${where}`);
        expect(overlap(disc, door), `button, ${where}`).toBe(false);
        for (const { idName } of root.childNodes) {
          if (!idName?.startsWith('atlas-label-') || idName.includes('galaxy/')) continue;
          const name = boxOf(root, idName);
          if (!name) throw new Error(`Missing ${idName}`);
          names += 1;
          expect(overlap(disc, name), `${idName}, ${where}`).toBe(false);
        }
      }
      expect(names).toBeGreaterThan(0);
    });

    test('its ring goes around the bright middle and stays inside the area that can be pressed', () => {
      for (const zoom of ZOOMS) {
        const h = harness();
        h.props.selection = system;
        bringSun(h, 600, 400, zoom);
        const root = h.draw();
        const where = `zoom ${zoom}`;
        const sun = findById(root, 'atlas-point-star/sys-nav');
        const area = findById(root, 'atlas-area-star/sys-nav');
        if (!(sun && area)) throw new Error(`Missing sun or area, ${where}`);
        const ring = sun.childNodes.find((node) => node.calls.some((c) => c.method === 'inset_0'));
        expect(ring, where).toBeDefined();
        const across = widthOf(sun);
        expect(across, where).toBeGreaterThanOrEqual(
          size(sun.childNodes.find((node) => node.kind !== 'svg')) + 8,
        );
        expect(widthOf(area), where).toBeGreaterThanOrEqual(Math.max(32, across));
      }
    });
  });

  test('a sun answers for 32 px around it, and of two close ones the nearest is meant', () => {
    const h = harness();
    h.props.camera.zoom = 0.05;
    const suns = h.props.snapshot.systems.filter(({ machineId }) => machineId === 'mach-orbital');
    const [a, b] = suns.map(({ id }) => {
      const area = findById(h.draw(), `atlas-area-star/${id}`);
      if (!area) throw new Error(`Missing area of ${id}`);
      expect(widthOf(area)).toBe(32);
      return {
        id,
        x: Number(lastCallArg(area, 'left')) + 16,
        y: Number(lastCallArg(area, 'top')) + 16,
      };
    });
    if (!(a && b)) throw new Error('Two suns expected');
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    h.props.camera.zoom *= 20 / gap;
    const press = (on: string, toward: number) => {
      const root = h.draw();
      const sun = (id: string) => {
        const area = findById(root, `atlas-area-star/${id}`);
        if (!area) throw new Error(`Missing area of ${id}`);
        return { left: Number(lastCallArg(area, 'left')), top: Number(lastCallArg(area, 'top')) };
      };
      const [from, to] = [sun(a.id), sun(b.id)];
      const area = findById(root, `atlas-area-star/${on}`);
      const own = sun(on);
      const at = {
        x: from.left + 16 + toward * (to.left - from.left) - own.left,
        y: from.top + 16 + toward * (to.top - from.top) - own.top,
      };
      const event = { button: 'left', click_count: 1, position: at, local_position: at };
      area?.mouseDown.get('left')?.(event, makeFakeContext());
      area?.onClick?.(event, makeFakeContext());
      return h.props.selection;
    };
    for (const on of [a.id, b.id]) {
      expect(press(on, 0.4)).toEqual({ kind: 'system', systemId: a.id });
      expect(press(on, 0.6)).toEqual({ kind: 'system', systemId: b.id });
    }
  });

  test('a connected machine has the same buttons, an unavailable one has none', () => {
    const h = harness();
    for (const { id, connection } of h.props.snapshot.machines) {
      h.props.selection = { kind: 'machine', machineId: id };
      const shown = connection === 'connected';
      expect(!!findById(h.draw(), 'atlas-door'), id).toBe(shown);
      expect(!!findById(h.draw(), 'atlas-way-in'), id).toBe(shown);
    }
  });
});

describe('a question asked of the map', () => {
  const lensed = (answers: readonly string[], text = '82%') => {
    const h = harness();
    Object.assign(h.props, {
      lens: {
        question: 'context',
        answers: new Map(answers.map((id) => [id, text])),
        unit: '',
        unknown: 0,
      } satisfies Lens,
    });
    return h;
  };
  const names = (root: RecordedNode) =>
    findNodes(root, (node) => !!node.idName?.startsWith('atlas-label-world/')).map(
      (node) => node.idName?.slice('atlas-label-world/'.length) ?? '',
    );
  /** What lies in the layer that steps back. */
  const back = (root: RecordedNode) =>
    findNodes(root, (node) => lastCallArg(node, 'opacity') === OPACITY.emphasisQuiet).flatMap(
      (layer) =>
        findNodes(layer, (node) => !!node.idName?.startsWith('atlas-point-world/')).map(
          (node) => node.idName?.slice('atlas-point-world/'.length) ?? '',
        ),
    );

  test('its answers stay strong with name and number, all other planets step back without', () => {
    const h = lensed(['planet-arch', 'planet-design']);
    const plain = names(harness().draw());
    const root = h.draw();
    const calling = h.props.snapshot.bodies
      .filter(({ status }) => status === 'blocked' || status === 'error')
      .map(({ id }) => id);
    expect(calling).toEqual(['moon-schema']);
    const shown = names(root);
    expect(plain.length).toBeGreaterThan(shown.length);
    expect(shown).toContain('moon-schema');
    for (const id of shown) expect(['planet-arch', 'planet-design', ...calling]).toContain(id);
    for (const id of ['planet-arch', 'planet-design'])
      expect(collectText(findById(root, `atlas-label-world/${id}`) as RecordedNode)).toContain(
        '82%',
      );
    for (const id of calling.filter((body) => shown.includes(body)))
      expect(collectText(findById(root, `atlas-label-world/${id}`) as RecordedNode)).not.toContain(
        '82%',
      );
    const points = findNodes(root, (node) => !!node.idName?.startsWith('atlas-point-world/'));
    expect(back(root).length).toBe(points.length - 2);
    expect(back(root)).not.toContain('planet-arch');
    expect(back(harness().draw())).toEqual([]);
    // Names of machines and systems stay.
    for (const id of ['galaxy/mach-orbital', 'star/sys-nav'])
      expect(findById(root, `atlas-label-${id}`), id).not.toBeNull();
  });

  test('a line leads from an answer to its name where that does not stand right beside it', () => {
    const number = (node: RecordedNode | null, method: string) =>
      Number(node && lastCallArg(node, method));
    const h = lensed(['planet-arch']);
    const id = 'atlas-line-to-world/planet-arch';
    expect(findById(h.draw(), id)).toBeNull();

    // Zoomed out on a low map, names of machines and systems take the places beside the planets.
    const bodies = h.props.snapshot.bodies.filter(({ role }) => role === 'planet');
    const sides = new Set<string>();
    for (const [body, y] of bodies.flatMap((each) => [
      [each, 250] as const,
      [each, 500] as const,
    ])) {
      const far = lensed([body.id]);
      Object.assign(far.props, { canvasWidth: 308, canvasHeight: 600, glideMs: 250 });
      far.props.camera.set(154, y, 0.12);
      far.draw();
      const root = far.draw();
      const line = findById(root, `atlas-line-to-world/${body.id}`);
      if (!line) continue;
      const label = findById(root, `atlas-label-world/${body.id}`);
      const point = findById(root, `atlas-point-world/${body.id}`);
      const planet = {
        x: number(point, 'left') + widthOf(point as RecordedNode) / 2,
        y: number(point, 'top') + widthOf(point as RecordedNode) / 2,
      };
      const [top, bottom] = [number(line, 'top'), number(line, 'top') + number(line, 'h')];
      // One end at the edge of the planet's dot, the other at the nearest edge of its name.
      const name = number(label, 'top');
      sides.add(name > planet.y ? 'below' : 'above');
      const ends = name > planet.y ? [top, bottom] : [bottom, top];
      expect(Math.abs((ends[0] ?? 0) - planet.y)).toBeLessThanOrEqual(6.01);
      expect(ends[1]).toBeCloseTo(name > planet.y ? name : name + 22, 3);
      const left = number(line, 'left');
      expect(left).toBeGreaterThanOrEqual(Math.min(planet.x, number(label, 'left')) - 6.01);
      const glides = (node: RecordedNode | null) =>
        node?.calls.filter(({ method }) => method === 'transition').map(({ args }) => args);
      expect(glides(line)?.length).toBe(2);
      expect(glides(line)).toEqual(glides(point));
      // It lies under its name and above all that steps back.
      const order = findNodes(root, (node) => node === line || node === label || node === point);
      expect(order).toEqual([line, point, label] as RecordedNode[]);
    }
    expect([...sides].sort()).toEqual(['above', 'below']);
  });

  test('the place of a name is not kept for an agent that was gone in between', () => {
    const number = (root: RecordedNode, id: string) => {
      const node = findById(root, `atlas-label-world/${id}`);
      return node && ['left', 'top'].map((method) => Number(lastCallArg(node, method)));
    };
    const bodies = harness().props.snapshot.bodies.filter(({ role }) => role === 'planet');
    let kept = 0;
    for (const { id } of bodies)
      for (const zoom of [0.14, 0.16, 0.18, 0.2]) {
        const look = (between: 'nothing' | 'gone' | 'elsewhere') => {
          const h = lensed([id]);
          Object.assign(h.props, { canvasWidth: 308, canvasHeight: 600 });
          const { snapshot } = h.props;
          if (between !== 'nothing') {
            h.props.camera.set(154, 500, 0.12);
            h.draw();
          }
          if (between === 'gone') {
            const without = {
              ...snapshot,
              bodies: snapshot.bodies.filter((body) => body.id !== id),
            };
            const show = (shown: typeof snapshot) => {
              h.prepare(shown);
              Object.assign(h.props, { snapshot: shown, index: indexSnapshot(shown) });
              return number(h.draw(), id);
            };
            expect(show(without)).toBeNull();
            h.props.camera.set(154, 250, zoom);
            return show(snapshot);
          }
          h.props.camera.set(154, 250, zoom);
          return number(h.draw(), id);
        };
        const fresh = look('nothing');
        expect(look('gone'), `${id} at ${zoom}`).toEqual(fresh);
        if (JSON.stringify(look('elsewhere')) !== JSON.stringify(fresh)) kept++;
      }
    // The control: without that gap a name does keep its place.
    expect(kept).toBeGreaterThan(0);
  });

  test('messages step back with the planets, but for the one that is pointed at', () => {
    const strength = (map: ReturnType<typeof harness>) => {
      const message = map.props.snapshot.exchanges[0];
      const dot = findById(map.draw(), `traffic-${message?.id}`)?.childNodes[0];
      return Number(dot && lastCallArg(dot, 'opacity'));
    };
    // The line steps back by its color: a painted path does not take the opacity around it.
    const { cyan } = uiTokens() as Record<string, string>;
    const lines = (map: ReturnType<typeof harness>) => [
      ...new Set(
        findNodes(map.draw(), (node) => String(node.paintColor).startsWith(`${cyan}`)).map((node) =>
          String(node.paintColor).slice(-2),
        ),
      ),
    ];
    const plain = strength(harness());
    expect(lines(harness())).toEqual(['ab']);
    const h = lensed(['planet-arch']);
    expect(plain).toBeGreaterThan(0);
    expect(strength(h)).toBeCloseTo(plain * (OPACITY.emphasisQuiet ?? 1), 6);
    expect(lines(h)).toEqual(['3a']);
    Object.assign(h.props, { hoveredMessage: h.props.snapshot.exchanges[0]?.id });
    expect(strength(h)).toBeCloseTo(plain, 6);
    expect(lines(h).sort()).toEqual(['3a', 'ff']);
  });

  test('the chosen planet keeps its name and its strength, without a number', () => {
    const h = lensed(['planet-arch']);
    const other = h.props.snapshot.bodies.find(
      ({ id, role, status }) => role === 'planet' && status === 'working' && id !== 'planet-arch',
    );
    if (!other) throw new Error('Expected another planet');
    expect(back(h.draw())).toContain(other.id);
    h.props.selection = { kind: 'body', bodyId: other.id };
    const root = h.draw();
    expect(back(root)).not.toContain(other.id);
    const name = findById(root, `atlas-label-world/${other.id}`);
    expect(name && collectText(name)).not.toContain('82%');
    expect(name).not.toBeNull();
    // The one that the map was opened from is marked without its card, and counts as chosen.
    Object.assign(h.props, { selection: { kind: 'none' }, marked: undefined });
    expect(names(h.draw())).not.toContain(other.id);
    Object.assign(h.props, { marked: { kind: 'body', bodyId: other.id } });
    expect(back(h.draw())).not.toContain(other.id);
    expect(names(h.draw())).toContain(other.id);
  });

  test('a pressed name stays until the release, also when its agent is no answer any more', () => {
    const at = (root: RecordedNode) => {
      const node = findById(root, 'atlas-label-world/planet-arch');
      return node && ['left', 'top'].map((method) => Number(lastCallArg(node, method)));
    };
    const h = lensed(['planet-arch', 'planet-design']);
    const pressed = h.draw();
    const before = at(pressed);
    expect(before).not.toBeNull();
    const name = findById(pressed, 'atlas-label-world/planet-arch');
    name?.mouseDown.get('left')?.({ button: 'left', click_count: 1 }, makeFakeContext());
    Object.assign(h.props.camera, { isHolding: true });
    const { lens } = lensed(['planet-design']).props as { lens?: Lens };
    Object.assign(h.props, { lens });
    const held = at(h.draw());
    expect(held?.[1]).toBe(before?.[1]);
    // It may become narrower without its number, and then does so around the same side.
    expect(Math.abs((held?.[0] ?? 0) - (before?.[0] ?? 0))).toBeLessThan(40);
    Object.assign(h.props.camera, { isHolding: false });
    expect(at(h.draw())).toBeNull();
  });

  test('the tooltip says the number with its unit, also where the window leaves it out', () => {
    for (const unit of ['/min', '']) {
      const h = lensed([]);
      const lens: Lens = {
        question: 'consumption',
        answers: new Map([['planet-arch', '183k']]),
        unit,
        unknown: 0,
      };
      Object.assign(h.props, { lens });
      const root = h.draw();
      const label = findById(root, 'atlas-label-world/planet-arch');
      expect(label && collectText(label)).toContain(`183k${unit}`);
      for (const part of ['label', 'point'])
        expect(findById(root, `atlas-${part}-world/planet-arch`)?.tooltipText?.split('\n')[0]).toBe(
          'Architect · 183k/min',
        );
      expect(findById(root, 'atlas-point-world/planet-design')?.tooltipText).not.toContain('183k');
    }
  });

  test('zoomed out, where planets are dots, an answer has a larger dot, its name, and its number', () => {
    const size = (map: RecordedNode) =>
      widthOf(findById(map, 'atlas-point-world/planet-arch')?.childNodes[0] ?? createNode('div'));
    const far = (h: ReturnType<typeof harness>) => {
      h.props.camera.zoom = 0.05;
      return h.draw();
    };
    const root = far(lensed(['planet-arch']));
    expect(size(far(harness()))).toBe(8);
    expect(size(root)).toBe(12);
    // The numbers are painted last, so that no gliding name hides them.
    expect(names(root).at(-1)).toBe('planet-arch');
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
  const presses: number[] = [];
  const entered: NavAction[] = [];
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
    pressPlace: (target: SelectionTarget, count: number) => {
      presses.push(count);
      props.selection = target;
    },
    enterPlace: (way: WayIn) => entered.push(way.action),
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
  const click = (id: string, count = 1) => {
    const element = findById(draw(), id);
    if (!element?.onClick) throw new Error(`Missing click ${id}`);
    element.onClick({ click_count: count }, makeFakeContext());
  };
  return {
    prepare: (next: typeof snapshot) => view.prepare(next),
    corner: (target: SelectionTarget) => view.cornerFor(props, target),
    draw,
    click,
    props,
    drawn,
    sizes,
    presses,
    entered,
    shown,
    peeked,
    focused,
    setPhase: (n: number) => {
      phase = n;
    },
  };
}

/** From where on the panel covers the map, by its own place and the sum of its parts. */
function panelBox(h: ReturnType<typeof harness>) {
  const panel = findById(h.draw(), 'atlas-inspect');
  if (!panel) throw new Error('Missing inspector');
  const last = (method: string) => Number(lastCallArg(panel, method));
  return {
    left: h.props.canvasWidth - last('right') - last('w'),
    top: h.props.canvasHeight - last('bottom') - panelHeight(panel),
  };
}

/** What is as high as it is wide says both at once. */
function widthOf(node: RecordedNode): number {
  return Number(lastCallArg(node, 'w') ?? lastCallArg(node, 'size'));
}

/** Ids of everything that can be pressed, in the order it is drawn. */
function buttonIds(node: RecordedNode): string[] {
  const own = node.onClick && node.idName ? [node.idName] : [];
  return own.concat(node.childNodes.flatMap(buttonIds));
}
