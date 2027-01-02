import { type Context, div, type Path } from 'gpui-kit';
import { PathTrace } from '../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import { destination, footprint, miniSize, projection } from '../model/nav/minimap.ts';
import { border } from '../views/atlas/hulls.ts';
import { type AtlasPositions, homeOf, keyFor, type Site } from '../views/atlas/positions.ts';
import { alpha, machineColor } from '../views/atlas/spiral.ts';
import { drawMinimap, drawPlaces, type PlacesProps } from '../views/minimap/index.ts';
import { pathFor, TREE_MIN_ZOOM } from '../views/tree/branches.ts';
import type { TreeView } from '../views/tree/index.ts';
import type { Projection } from '../views/universe/spatial-stage.ts';
import type { UniverseCanvasProps } from '../views/universe/types.ts';
import { KeptView } from './kept-view.ts';
import type { WholeWindow } from './whole-window.ts';

type Options = UniverseCanvasProps &
  Pick<Parameters<TreeView['render']>[0], 'select' | 'camera' | 'marked'>;
type Tab = 'tree' | 'universe';

export class Minimap {
  private open = false;
  private drawn = false;
  get opened(): boolean {
    return this.open;
  }
  show(cx: Context): void {
    this.open = true;
    cx.notify();
  }
  /** Takes the open list of places away; false where none is to be seen. */
  fold(cx: Context): boolean {
    if (!(this.open && this.drawn)) return false;
    this.open = false;
    cx.stop_propagation();
    cx.notify();
    return true;
  }
  /** Call before each frame: not every page has room for the small map. */
  begin(): void {
    this.drawn = false;
  }
  private action: ((key: string, cx: Context) => void) | null = null;
  activate(key: string, cx: Context) {
    this.action?.(key, cx);
  }
  private cache?: ReturnType<typeof chart>;
  private places: PlacesProps | null = null;
  /** The places stay as they are while the map under them moves. */
  private readonly placesView = new KeptView(() =>
    this.places === null ? div() : drawPlaces(this.places),
  );
  private readonly wholeWindow: WholeWindow;
  constructor(wholeWindow: WholeWindow) {
    this.wholeWindow = wholeWindow;
  }
  /** Between renders: gives places that rest a view of their own. */
  flush(cx: Context): void {
    this.placesView.flush(cx);
  }
  close(): void {
    this.placesView.release();
  }
  render(
    p: Options,
    mode: Projection,
    atlas: Readonly<AtlasPositions>,
    tree: TreeView['geography'],
    focus: string | null,
    fit: (tab: Tab, cx: Context) => void,
    /** Drawn only while it is open or holds the keyboard's place. */
    folded = false,
    /** Its distance from the right and lower edge of a place made for it. */
    inset?: { readonly right: number; readonly bottom: number },
  ) {
    const { t, camera, canvasHeight: h, index } = p;
    const w = p.canvasWidth - (p.overlayWidth ?? 0);
    this.action = null;
    if (!atlas.sites.size || w < 160) return null;
    const { width, height, bottom } = miniSize(w, mode);
    if (!this.cache || this.cache.sites !== atlas.sites || this.cache.map.width !== width)
      this.cache = chart(atlas, width, height);
    const { map, dots, list, regions } = this.cache;
    const selected = keyFor(p.selection) || (p.marked ? keyFor(p.marked) : '');
    const place =
      mode !== 'cards'
        ? ''
        : p.planetId
          ? `world/${p.planetId}`
          : p.systemId
            ? `star/${p.systemId}`
            : p.machineId
              ? `galaxy/${p.machineId}`
              : '';
    // On a planet's own screen the map marks that planet, whatever was selected before.
    const pin =
      (p.scale === 'planet' ? dots.get(place) : undefined) || dots.get(selected) || dots.get(place);
    let anchor = pin ?? { x: width / 2, y: height / 2 };
    if (mode === 'tree') {
      let distance = Infinity;
      for (const root of tree.layout(index, p.canvasWidth).roots) {
        for (const node of [root, ...root.children]) {
          const d = Math.hypot(
            camera.x + (node.x + node.w / 2) * camera.zoom - w / 2,
            camera.y + node.center * camera.zoom - h / 2,
          );
          const dot = dots.get(keyFor(node.target));
          if (dot && d < distance) {
            anchor = dot;
            distance = d;
          }
        }
      }
    }
    const level =
      mode === 'cards' ? { all: 1, galaxy: 0.55, system: 0.29, planet: 0.14 }[p.scale] : undefined;
    const box = footprint(map, camera, w, h, mode === 'atlas' ? undefined : anchor, level);
    const jump = (site: Site, cx: Context) => {
      const target = site.target;
      if (mode === 'cards') {
        if (target.kind === 'machine') p.handlers.onZoomMachine(target.machineId, cx);
        else if (target.kind === 'system') p.handlers.onZoomSystem(target.systemId, cx);
        else if (p.scale === 'system' && 'systemId' in site.source)
          p.handlers.onZoomSystem(site.source.systemId, cx, target.bodyId);
        else p.handlers.onZoomPlanet(target.bodyId, cx);
        return;
      }
      let center = { x: site.x, y: site.y };
      if (mode === 'tree') {
        tree.reveal(target, index);
        const forest = tree.layout(index, p.canvasWidth);
        const node = pathFor(forest, target, index).at(-1);
        if (!node) return;
        center = { x: node.x + node.w / 2, y: node.y };
      } else {
        center = homeOf(site, atlas.sites);
      }
      const dest = destination(camera, w, h, center, mode === 'tree' ? TREE_MIN_ZOOM : 0);
      camera.set(dest.x, dest.y, dest.zoom, cx);
      p.select(target, cx);
    };

    this.action = (key, cx) => {
      this.open = false;
      if (key === 'universe' || key === 'tree') fit(key, cx);
      else {
        const dot = dots.get(key);
        if (dot) jump(dot.site, cx);
      }
    };
    if (folded && !this.open && !focus?.startsWith('mini-')) return null;
    this.drawn = true;
    const slots = p.machineSlots;
    const answers = [...((mode === 'atlas' && p.lens?.answers.keys()) || [])].map((bodyId) =>
      keyFor({ kind: 'body', bodyId }),
    );
    const places = {
      t,
      width,
      dots: list,
      pin,
      focused: focus?.startsWith('mini-') ? dots.get(focus.slice('mini-'.length)) : undefined,
      answers,
      ink: (host: string) => machineColor(host, slots?.get(host)),
      alpha,
      jump: (key: string, cx: Context) => this.activate(key, this.wholeWindow.insteadOf(cx)),
    };
    this.places = places;
    let names = '';
    for (const { site } of list) names += `${site.name}\n`;
    return drawMinimap({
      ...places,
      places: this.placesView.place([t, this.cache, names, pin, places.focused, answers.join()]),
      height,
      bottom: inset?.bottom ?? bottom,
      mode,
      right: inset?.right ?? (p.overlayWidth ?? 0) + 12,
      box,
      regions,
      focus,
      fit: (tab, cx) => this.activate(tab, cx),
      open: this.open,
      toggle: (cx) => {
        this.open = !this.open;
        cx.notify();
      },
    });
  }
}

function chart(atlas: Readonly<AtlasPositions>, width: number, height: number) {
  const map = projection(atlas.bounds, width, height);
  const dots = new Map<
    string,
    { x: number; y: number; site: Site; parent: Site | undefined; host: string }
  >();
  const regions: { host: string; path: Path }[] = [];
  for (const site of atlas.sites.values()) {
    const parent = site.parentKey === null ? undefined : dots.get(site.parentKey);
    const host = site.target.kind === 'machine' ? site.target.machineId : (parent?.host ?? '');
    const pos =
      site.target.kind === 'body' && parent
        ? { x: parent.x + site.x * map.scale, y: parent.y + site.y * map.scale }
        : map.point(site);
    dots.set(site.key, { ...pos, site, parent: parent?.site, host });
    if (site.target.kind !== 'machine') continue;
    const shape = PathTrace.fill();
    for (const [i, pt] of border(site).entries()) {
      const { x, y } = map.point(pt);
      if (i === 0) shape.move_to(x, y);
      else shape.line_to(x, y);
    }
    regions.push({ host, path: shape.close().build() });
  }
  return { map, dots, list: [...dots.values()], regions, sites: atlas.sites };
}
