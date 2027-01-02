import { h_flex } from 'gpui-base';
import { type Color, type Context, div, type NativeElement, svg } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { PathTrace } from '../../../../lib/simian-herdr-ui/adapter/path-trace.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { ICONS } from '../../model/assets.ts';
import { mapTokensPerMinute } from '../../model/body/orbit-rate.ts';
import { attentionWords, formatNeedsYouCount } from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { wayInto } from '../../model/nav/way-in.ts';
import { callsPerson, STATUS_PRESENTATION } from '../../model/presentation.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import { lensNumber } from '../../model/select/lens.ts';
import { mapCall } from '../../model/select/map-marks.ts';
import type { SelectionTarget, SimianSpaceSnapshot } from '../../model/types.ts';
import { iconDisc } from '../../ui/icon-disc.ts';
import { iconWord } from '../../ui/icon-word.ts';
import {
  CONTROL,
  callColor,
  HEADING_FONT,
  ICON_SIZE,
  OPACITY,
  RULE,
  SPACE,
  TEXT_SIZE,
  toneColor,
} from '../../ui/tokens.ts';
import { type Corner, cornerOf, freeRoom, stepClear, stepIntoView } from './corner.ts';
import { type Box, DOOR_SIDE, DoorAtPlace, planetPaths } from './door.ts';
import { border } from './hulls.ts';
import { detail, inspect } from './inspection.ts';
import { AtlasPositions, homeOf, keyFor, type Point, type Site } from './positions.ts';
import { fitProfile, leftEdge, placeAtFit, project } from './projection.ts';
import { alpha, Galaxies } from './spiral.ts';
import { type SunSize, sunStar } from './sun.ts';
import { domains, TerritoryPaths } from './territory.ts';
import { traffic } from './traffic.ts';

/** A sun can be pressed this far around, in pixels from side to side. */
const SUN_AREA = 32;
/** Names keep this much from the left and right edges of the map. */
const NAME_EDGE = 8;

export interface Mark extends Point {
  tooltip?: string;
  endpoint?: boolean;
  hoveredEndpoint?: boolean;
  site: Site;
  /** The system or machine that the camera frames for this place. */
  home: Site;
  radius: number;
  /** From its middle to where names and buttons may begin. */
  reach: number;
  /** Given for the sun of a system. */
  sun: SunSize | null;
  color: Color;
}

/** How a map lies in its window. */
export interface Pose extends Point {
  readonly zoom: number;
}

export interface AtlasProps extends SpatialProps {
  /** The message that shows its text and lies under the press of now, below what is pressed. */
  readonly messagePress: { id: string | null };
}
/** Stable geometry and host-owned paths are prepared once per data change. */
export class AtlasView {
  private readonly hints = new Map<string, string>();
  /** Where the names of answers stood that found no place beside their planet. */
  private answerPlaces: ReadonlyMap<string, NamePlace> = new Map();
  private lastCamera = '';
  private hintSecond = -1;
  private lastMotion = 0;
  private readonly lanes = new Map<string, string>();
  private angles = new Map<string, number>();
  private padding = -1;
  private fitBase = 0;
  private readonly paths = new TerritoryPaths();
  private readonly borders = new Map<string, Point[]>();
  get geography(): Readonly<AtlasPositions> {
    return this.positions;
  }
  private positions = new AtlasPositions();
  readonly galaxies = new Galaxies();
  /** Whether the panel of a chosen place was drawn. */
  inspecting = false;
  private readonly door = new DoorAtPlace();
  private readonly suns: Suns = { marks: new Map(), pressed: null };
  private readonly messagePress: AtlasProps['messagePress'] = { id: null };
  /** The name under the button that is down. Planets go on and would push it out of its slot. */
  private heldName: { readonly key: string; readonly place: NamePlace } | null = null;
  prepare(snapshot: SimianSpaceSnapshot, returning = false) {
    const updated = this.positions.prepare(snapshot);
    const compact = returning ? this.positions.compactAlternative(snapshot) : null;
    if (compact) this.positions = compact;
    const changed = updated || compact !== null;
    this.hints.clear();
    if (changed) {
      this.lastCamera = '';
      this.padding = -1;
      this.borders.clear();
      this.lanes.clear();
      // Add hosts to their nearest established neighbor without rerouting old lanes.
      const hosts = Array.from(this.positions.sites.values())
        .filter((s) => s.target.kind === 'machine')
        .sort(
          (a, b) =>
            Math.hypot(a.x, a.y / 0.72) - Math.hypot(b.x, b.y / 0.72) || a.key.localeCompare(b.key),
        );
      const placed: Site[] = [];
      for (const site of hosts) {
        let nearest = Infinity;
        for (const other of placed) {
          const d = (site.x - other.x) ** 2 + (site.y - other.y) ** 2;
          if (d < nearest) {
            nearest = d;
            this.lanes.set(site.key, other.key);
          }
        }
        placed.push(site);
      }
    }
    this.galaxies.prepare(
      snapshot.machines.map((m) => m.id),
      this.positions.activity,
    );
    return compact !== null;
  }
  /** What the panel of a chosen place takes of the map; null where none opens. */
  cornerFor(p: Parameters<typeof cornerOf>[0], target: SelectionTarget): Corner | null {
    const site = this.positions.sites.get(keyFor(target));
    return site ? cornerOf(p, site) : null;
  }
  /**
   * For a place that is about to be chosen: how far the map steps aside for its panel. The map may
   * still be on its way, so this counts where the place will stand at `goal`. Null where the panel
   * covers nothing of it, or where it is not in view; a map that is on its way there brings it in.
   */
  stepFor(p: SpatialProps, target: SelectionTarget, goal: Pose, isOnWay: boolean): Point | null {
    const { sites } = this.positions;
    const site = sites.get(keyFor(target));
    // The line of hints may come later, and the map does not move for it again.
    const corner = this.cornerFor({ ...p, hintHeight: CONTROL.focusHintH }, target);
    if (!(site && corner)) return null;
    const { fitZoom } = p.camera;
    const at: SpatialProps = {
      ...p,
      camera: { ...p.camera, ...goal, fitZoom },
      // Without a radius this asks where the body is, and not for a step of its orbit.
      orbitPhase: (body) => p.orbitPhase(body, 0),
    };
    const profile = fitProfile(at);
    const markOf = (node: Site): Mark => {
      const parent = node.parentKey === null ? undefined : sites.get(node.parentKey);
      return project(node, at, profile, parent && markOf(parent), this.angles.get(node.key));
    };
    const mark = markOf(site);
    const name = nameSize(site, true);
    if (!isOnWay) return visible(p, mark, mark.radius) ? stepClear(p, mark, name, corner) : null;
    const into = stepIntoView(p, mark, name);
    const rest = stepClear(p, { ...mark, x: mark.x + into.x, y: mark.y + into.y }, name, corner);
    const step = { x: into.x + (rest?.x ?? 0), y: into.y + (rest?.y ?? 0) };
    return step.x === 0 && step.y === 0 ? null : step;
  }
  render(props: SpatialProps): NativeElement {
    const p: AtlasProps = { ...props, messagePress: this.messagePress };
    const { camera, t } = p;
    const canvas = div().relative().size_full().font_family(HEADING_FONT);
    const { sites, bounds } = this.positions;
    if (!sites.size)
      return canvas.child(
        div().text_color(t.textMuted).p(SPACE.s20).child('Waiting for Herdr to report a machine.'),
      );
    camera.fit(bounds.x, bounds.y, bounds.width, bounds.height, true);
    const reveal = p.reveal && sites.get(keyFor(p.reveal));
    if (reveal) focus(p, homeOf(reveal, sites), this.cornerFor(p, p.selection));
    const selectedKey = keyFor(p.selection);
    const markedKey = selectedKey || (p.marked ? keyFor(p.marked) : '');
    // Keep small crews recognizable at Fit. Below Fit, shrink with the camera.
    const profile = fitProfile(p);
    // The camera reserves 54 px on every edge. Allow for two enlarged
    // orbital offsets without making the domain move with its occupants.
    const padding = Math.min(profile.padding, this.positions.maxPadding);
    if (this.padding !== padding || this.fitBase !== profile.base) {
      this.fitBase = profile.base;
      this.padding = padding;
      this.angles = placeAtFit(sites, p, profile, {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      });
      for (const s of sites.values())
        if (s.target.kind === 'machine') this.borders.set(s.key, border(s, padding));
    }
    const marks = new Map<string, Mark>();
    for (const site of sites.values()) {
      const parent = site.parentKey === null ? undefined : marks.get(site.parentKey);
      const mark = project(site, p, profile, parent, this.angles.get(site.key));
      marks.set(site.key, mark);
    }
    const answers = lensAnswers(p);
    for (const key of answers.keys()) {
      const mark = marks.get(key);
      if (!mark) continue;
      mark.radius = Math.max(mark.radius, LEAST_ANSWER / 2);
      mark.reach = Math.max(mark.reach, mark.radius);
    }
    const second = Math.floor(p.nowMs / 1000);
    if (second !== this.hintSecond) {
      this.hintSecond = second;
      this.hints.clear();
    }
    const picked = marks.get(selectedKey);
    const taken = this.cornerFor(p, p.selection);
    if (picked && !reveal) {
      const side = picked.radius * 2;
      const shift = (dx: number, dy: number) => {
        for (const mark of marks.values()) {
          mark.x += dx;
          mark.y += dy;
        }
      };
      const move = camera.contain?.(picked.x, picked.y, side, side);
      if (move) {
        shift(move.dx, move.dy);
        // After a change of the window the corner lies elsewhere.
        const step = taken && stepClear(p, picked, nameSize(picked.site, true), taken);
        if (step) {
          camera.set(camera.x + step.x, camera.y + step.y, camera.zoom);
          shift(step.x, step.y);
        }
      }
    }
    canvas.children(domains(marks, p, this.borders, this.paths));
    canvas.children(tracks(p, marks, this.lanes));
    this.suns.marks = marks;
    canvas.children(sunAreas(p, this.suns));
    const pose = [camera.x, camera.y, camera.zoom].join('/');
    const duration = pose === this.lastCamera && !p.reducedMotion ? (p.glideMs ?? 0) : 0;
    this.lastCamera = pose;
    canvas.child(
      traffic(p, marks, duration, p.motionTime - this.lastMotion, taken?.left ?? p.canvasWidth),
    );
    this.lastMotion = p.motionTime;
    const glide = (el: NativeElement) => {
      if (!p.reducedMotion && this.positions.movedUntil > Date.now())
        el.transition('left', { duration: 240, easing: 'ease-out' }).transition('top', {
          duration: 240,
          easing: 'ease-out',
        });
      else if (duration)
        el.transition('left', { duration, easing: 'linear' }).transition('top', {
          duration,
          easing: 'linear',
        });
      return el;
    };
    const labels: NativeElement[] = [];
    /** From an answer to its name, where that does not stand right beside it. */
    const lines: NativeElement[] = [];
    const keptPlaces = new Map<string, NamePlace>();
    const occupied: Box[] = [];
    const moving: Box[] = [];
    const edge = leftEdge(p);
    const railBottom = p.railBottom ?? 0;
    if (railBottom > 0) occupied.push({ x: edge / 2, y: 0, w: -edge, h: railBottom });
    const smallMapTop = p.smallMapTop ?? p.canvasHeight;
    if (smallMapTop < p.canvasHeight)
      occupied.push({ x: edge / 2, y: smallMapTop, w: -edge, h: p.canvasHeight - smallMapTop });
    const way = picked ? wayInto(picked.site.target, p.index) : null;
    const moves = picked?.site.target.kind === 'body';
    if (taken)
      occupied.push({
        x: (taken.left + p.canvasWidth) / 2,
        y: taken.top,
        w: p.canvasWidth - taken.left,
        h: p.canvasHeight - taken.top,
      });
    const stepsBack = ({ site }: Mark) =>
      !!p.lens && site.target.kind === 'body' && site.key !== markedKey && !answers.has(site.key);
    const quietBoxes = new Set<Box>();
    const attention = new Set<string>();
    const failures = new Set<string>();
    const candidates: Mark[] = [];
    for (const m of marks.values()) {
      const source = m.site.source;
      const call = 'role' in source ? mapCall(source, p.index) : null;
      if (call === 'needs') {
        for (let node: Site | undefined = m.site; node; node = sites.get(node.parentKey ?? '')) {
          if (node === m.site || node.target.kind !== 'body') attention.add(node.key);
        }
      }
      if (call === 'failed') failures.add(m.site.key);
      if (!visible(p, m, m.radius)) continue;
      const r = m.reach;
      const box = { x: m.x, y: m.y - r, w: r * 2, h: 2 * r };
      (m.site.target.kind === 'body' ? moving : occupied).push(box);
      if (stepsBack(m)) quietBoxes.add(box);
    }
    const worlds: NativeElement[] = [];
    const quiet: NativeElement[] = [];
    // No name may cover a disc that calls; the button finds its place without those that move.
    const discs: Box[] = [];
    for (const mark of marks.values()) {
      const { site, radius, color, sun } = mark;
      if (!visible(p, mark, radius)) continue;
      const { source } = site;
      const selected = site.key === markedKey;
      const size = radius * 2;
      const hit = sun ? sun.ring : Math.max(16, size);
      mark.tooltip =
        this.hints.get(site.key) ??
        ('role' in source
          ? [site.name, ...detail(p, source).map(({ text, tip }) => tip ?? text)].join('\n')
          : site.name);
      this.hints.set(site.key, mark.tooltip);
      const number = site.target.kind === 'body' && p.lens?.answers.get(site.target.bodyId);
      if (p.lens && number)
        mark.tooltip = `${site.name} · ${lensNumber(p.lens.question, number)}${mark.tooltip.slice(site.name.length)}`;
      const suns = 'role' in source ? undefined : this.suns;
      const box = buttonAt(p, mark, hit, 'atlas-point-', { suns })
        .flex()
        .items_center()
        .justify_center()
        .rounded_full()
        .hover((s) => s.bg(t.hoverBg));
      if ('displayName' in source) {
        box.child(this.galaxies.draw(source.id, color, size, t.text));
      } else if (sun) box.children(sunStar(sun, color, t.text));
      else if ('role' in source)
        box.child(
          size >= 14
            ? p.planet(source, size)
            : div()
                .size(size)
                .rounded_full()
                .bg(source.status === 'blocked' ? t.blocked : color),
        );
      if (selected || mark.hoveredEndpoint)
        box.child(
          div().absolute().inset_0().rounded_full().border(RULE.medium).border_color(t.cyan),
        );
      const urgent = attention.has(site.key);
      const failed = failures.has(site.key);
      const sign = signAt(p, source, sun ? 3 * LEAST_SIGN_ROOM : size, urgent, failed);
      if (sign) {
        // Beside the bright middle of a sun, and over the edge of anything else.
        const corner = sun
          ? ((sun.core + sign.side) / 2 + RULE.strong) * Math.SQRT1_2
          : size * 0.354 + sign.side * 0.4;
        const offset = Math.round((hit - sign.side) / 2 - corner);
        box.child(sign.mark.absolute().right(offset).top(offset));
        if (sun) mark.reach = Math.ceil(corner + sign.side / 2);
        // That of a sun stands still, so the names of machines keep clear of it as well.
        if (sign.calls)
          (sun ? occupied : discs).push({
            x: mark.x + corner,
            y: mark.y - corner - sign.side / 2,
            w: sign.side,
            h: sign.side,
          });
      }
      if ('role' in source) (stepsBack(mark) ? quiet : worlds).push(glide(box));
      else canvas.child(glide(box));
      candidates.push(mark);
    }
    const priority = (m: Mark) =>
      m.site.target.kind === 'machine'
        ? -1
        : answers.has(m.site.key)
          ? -0.5
          : attention.has(m.site.key)
            ? m.site.target.kind === 'body'
              ? 0
              : 1
            : m.site.key === markedKey
              ? 2
              : failures.has(m.site.key)
                ? 2.5
                : m.endpoint
                  ? 3
                  : m.site.target.kind === 'system'
                    ? 4
                    : 5;
    if (!camera.isHolding) this.heldName = null;
    const held = this.heldName;
    const order = new Map<Mark, number>();
    for (const mark of candidates) order.set(mark, priority(mark));
    // The held name is the first of its kind, also before the answers, so that the others make room.
    const first = candidates.find((mark) => mark.site.key === held?.key);
    if (first) order.set(first, first.site.target.kind === 'machine' ? -2 : -0.75);
    candidates.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    let doorAt: Box | null = null;
    const settleMoving = () => {
      // The names of the machines stand by now, and every other name makes room for the button.
      if (picked && way && visible(p, picked, picked.radius)) {
        doorAt = this.door.place(p, picked, {
          fixed: occupied,
          moving,
          // The button goes along with a planet, whose own path would count against every spot.
          orbits: moves ? [] : planetPaths(marks),
        });
        occupied.push(doorAt);
      } else this.door.leave();
      occupied.push(...moving, ...discs);
    };
    let settled = false;
    for (const mark of candidates) {
      const { site, radius, x, y } = mark;
      if (mark.site.target.kind !== 'machine' && !settled) {
        settled = true;
        settleMoving();
      }
      const urgent = attention.has(site.key);
      const machine = site.target.kind === 'machine';
      const selected = site.key === markedKey;
      const failed = failures.has(site.key);
      const answer = answers.get(site.key);
      if (
        !(
          urgent ||
          selected ||
          failed ||
          answer ||
          mark === first ||
          (p.lens ? mark.hoveredEndpoint : mark.endpoint)
        ) &&
        site.target.kind === 'body' &&
        (p.lens || (radius < 5 && candidates.length > 40))
      )
        continue;
      // A name has room to spare, so its number takes no more than its characters are wide.
      const { w: own, h } = nameSize(site, urgent || failed);
      const w = Math.min(
        p.canvasWidth - 2 * NAME_EDGE,
        own + (answer ? answer.length * 6 + SPACE.s6 : 0),
      );
      if (w < 40 || x < edge || x > p.canvasWidth || y < 0 || y > p.canvasHeight) continue;
      // Nothing may be named that lies under a card.
      if (x < 0 && (y < railBottom || y > smallMapTop)) continue;
      const near = mark.reach + (machine ? 3 : 6);
      // The button beside the chosen sun is a little taller than the sun; the name clears both.
      const gap = selected && doorAt ? Math.max(near, DOOR_SIDE / 2 + 3) : near;
      // Try the nearest positions first. Only search additional rows when crowded.
      const heldPlace = site.key === held?.key ? held.place : null;
      const places = answer
        ? answerPlaces(this.answerPlaces.get(site.key))
        : namePlaces(urgent || failed || site.target.kind === 'body');
      placing: for (const place of heldPlace ? [heldPlace, ...places] : places) {
        const { slot, aside, overQuiet } = place;
        const side = slot === 2 || slot === 3;
        const cx = side ? x + (slot === 2 ? 1 : -1) * (gap + w / 2) : x + aside * (gap + w / 2);
        const offset = gap + (slot < 4 ? 0 : Math.floor((slot - 2) / 2) * (h + 4));
        const top = side ? y - h / 2 : slot % 2 === 0 ? y + offset : y - offset - h;
        if (top < 4 || top + h > p.canvasHeight - 4) continue;
        // Under the rail a name may go along with its place, little by little.
        const center = Math.min(
          p.canvasWidth - NAME_EDGE - w / 2,
          Math.max(w / 2 + NAME_EDGE + Math.max(edge, Math.min(0, 2 * x)), cx),
        );
        for (const r of place === heldPlace ? [] : occupied) {
          if (overQuiet && quietBoxes.has(r)) continue;
          if (
            top < r.y + r.h + 2 &&
            top + h > r.y - 2 &&
            Math.abs(r.x - center) < (w + r.w) / 2 + 3
          )
            continue placing;
        }
        occupied.push({ x: center, y: top, w, h });
        if (answer && (slot > 3 || aside !== 0)) {
          keptPlaces.set(site.key, { slot, aside, overQuiet: true });
          lines.push(glide(lineToName(p, mark, { x: center, y: top, w, h })));
        }
        const hold = () => {
          this.heldName = { key: site.key, place };
        };
        labels.push(
          glide(label(p, mark, selected, w, top, center - w / 2, urgent, failed, answer, hold)),
        );
        break;
      }
    }
    if (!settled) settleMoving();
    this.answerPlaces = keptPlaces;
    // Planets and names come after the button, so neither is ever covered by it.
    if (way && doorAt) canvas.child(glide(this.door.draw(p, way, doorAt)));
    if (quiet.length > 0)
      canvas.child(div().absolute().inset_0().opacity(OPACITY.emphasisQuiet).children(quiet));
    if (lines.length > 0) canvas.children(lines);
    canvas.children(worlds);
    // While names glide to new places they may cross; the numbers then lie on top.
    canvas.children(p.lens ? labels.reverse() : labels);
    const active = marks.get(selectedKey);
    this.inspecting = active !== undefined;
    if (active) {
      const site = active.site;
      const children = site.children;
      canvas.child(
        inspect(
          p,
          site,
          sites.get(site.parentKey ?? ''),
          (cx) => focus(p, active.home, taken, cx),
          children,
        ),
      );
    }
    return canvas;
  }
}

/** An answer to the question asked of the map is never smaller than this, also far out. */
const LEAST_ANSWER = 12;

/** A place for a name: slots 0 to 3 are below, above, right, and left; further ones are rows. */
interface NamePlace {
  readonly slot: number;
  /** So many halves of its own width further to the right. */
  readonly aside: number;
  /** It may cover planets that step back. */
  readonly overQuiet: boolean;
}

function* namePlaces(crowded: boolean): Generator<NamePlace> {
  for (let slot = 0; slot < (crowded ? 14 : 4); slot++) yield { slot, aside: 0, overQuiet: false };
}

/**
 * The name of an answer may cover planets that step back, so it stays close: one row after the
 * other, each also a little to the right and left, and far aside comes last. In a small window a
 * number may still find no place beside the card of a chosen one.
 * A name in a row keeps its place until one beside its planet is free, so a crowd stays calm.
 */
function* answerPlaces(kept: NamePlace | undefined): Generator<NamePlace> {
  yield* namePlaces(false);
  for (let slot = 0; slot < 4; slot++) yield { slot, aside: 0, overQuiet: true };
  if (kept) yield kept;
  for (let row = 0; row < 40; row += 2)
    for (let aside = 0; aside < 3; aside++)
      for (const slot of [row, row + 1])
        yield { slot, aside: aside === 2 ? -1 : aside, overQuiet: true };
  for (const aside of [2, -2])
    for (let slot = 0; slot < 40; slot++) yield { slot, aside, overQuiet: true };
}

/** From the edge of a planet to the nearest point of its name; `name.x` is the middle of it. */
function lineToName(p: SpatialProps, { site, x, y, radius }: Mark, name: Box): NativeElement {
  const endX = Math.min(Math.max(x, name.x - name.w / 2), name.x + name.w / 2);
  const endY = y < name.y ? name.y : name.y + name.h;
  const part = radius / Math.hypot(endX - x, endY - y);
  const startX = x + (endX - x) * part;
  const startY = y + (endY - y) * part;
  const left = Math.min(startX, endX);
  const top = Math.min(startY, endY);
  const path = PathTrace.stroke(RULE.hairline)
    .move_to(startX - left, startY - top)
    .line_to(endX - left, endY - top);
  return globalThis.window
    .paint_path(path.build(), alpha(p.t.text, '99'))
    .id(`atlas-line-to-${site.key}`)
    .absolute()
    .left(left)
    .top(top)
    .w(Math.abs(endX - startX))
    .h(Math.abs(endY - startY));
}

/** The number of each agent that answers, by the key of its place. */
function lensAnswers({ lens }: SpatialProps): ReadonlyMap<string, string> {
  const answers = new Map<string, string>();
  for (const [bodyId, text] of lens?.answers ?? [])
    answers.set(keyFor({ kind: 'body', bodyId }), `${text}${lens?.unit ?? ''}`);
  return answers;
}

/** The room a name takes; one with a sign is wider. */
function nameSize({ target, name }: Site, hasSign: boolean): { w: number; h: number } {
  return target.kind === 'machine'
    ? { w: MACHINE_NAME_W, h: 43 }
    : { w: Math.min(210, Math.max(64, name.length * 8 + (hasSign ? 36 : 18))), h: 22 };
}

/** Room for `12 systems · 10 need you` under the name of a machine. */
const MACHINE_NAME_W = 172;

/** Below this much room beside a planet, a sign is its color alone. */
const LEAST_SIGN_ROOM = 9;

/**
 * The state at the corner of a place. A filled disc means that there is something for the person,
 * a line that the agent runs by itself. Where nothing is known there is no sign.
 */
function signAt(
  p: SpatialProps,
  source: Site['source'],
  size: number,
  urgent: boolean,
  failed: boolean,
): { readonly mark: NativeElement; readonly side: number; readonly calls: boolean } | null {
  const { t } = p;
  const body = 'role' in source ? source : null;
  if (!(urgent || failed || (body && size >= 14))) return null;
  const known = body && !isHostUnavailable(body, p.index) ? body : null;
  const status = urgent
    ? STATUS_PRESENTATION.blocked
    : failed
      ? STATUS_PRESENTATION.error
      : STATUS_PRESENTATION[known?.status ?? 'unknown'];
  const { icon, label: spoken } = status;
  if (icon === null) return null;
  const color =
    urgent || failed ? callColor(t, urgent ? 'needs' : 'failed') : toneColor(t, status.tone);
  const calls = urgent || failed || (known !== null && callsPerson(known));
  const room = Math.max(5, Math.floor(size / 3));
  if (room < LEAST_SIGN_ROOM)
    return {
      mark: div().size(room).rounded_full().bg(color).accessibility_label(spoken),
      side: room,
      calls: false,
    };
  if (calls) {
    const side =
      urgent || failed ? Math.min(20, Math.max(16, room)) : Math.min(16, Math.max(14, room));
    return { mark: iconDisc({ icon, side, fill: color, ink: t.onAccent, spoken }), side, calls };
  }
  const side = Math.min(14, Math.max(12, room));
  return {
    mark: svg(icon)
      .size(side)
      .rounded_full()
      .bg(t.scrimPlate)
      .text_color(color)
      .accessibility_label(spoken),
    side,
    calls,
  };
}

function visible(p: SpatialProps, { x, y }: Point, r: number) {
  return x + r >= leftEdge(p) && x - r <= p.canvasWidth && y + r >= 0 && y - r <= p.canvasHeight;
}

function focus(p: SpatialProps, anchor: Site, corner: Corner | null, cx?: Context) {
  // Keep the selected agent visible throughout its orbit by framing the system
  // envelope, including every helper. The camera is independent of orbital phase.
  let span = anchor.extent * 2 + 72;
  if (anchor.target.kind === 'machine') {
    for (const child of anchor.children)
      span = Math.max(
        span,
        2 * (Math.hypot(child.x - anchor.x, child.y - anchor.y) + child.extent + 48),
      );
  }
  const zoomIn = (width: number, height: number) =>
    Math.min(6, Math.max(0.03, Math.min(width, height - 44) / Math.max(208, span)));
  const { w, h } = corner ? freeRoom(p, corner, zoomIn) : { w: p.canvasWidth, h: p.canvasHeight };
  const z = zoomIn(w, h);
  p.camera.set(w / 2 - anchor.x * z, h / 2 + 22 - anchor.y * z, z, cx);
}

/**
 * A sun is a dot of a few pixels, so the room around it answers for it too. These areas lie below
 * everything that can be pressed for itself, and where two meet, the nearest sun is meant.
 */
function sunAreas(p: AtlasProps, suns: Suns): NativeElement[] {
  const areas: NativeElement[] = [];
  for (const mark of suns.marks.values()) {
    if (mark.site.target.kind !== 'system' || mark.radius * 2 >= SUN_AREA) continue;
    if (visible(p, mark, SUN_AREA / 2))
      areas.push(buttonAt(p, mark, SUN_AREA, 'atlas-area-', { suns, hint: false }));
  }
  return areas;
}

function nearestTo(at: Point, mark: Mark, { marks }: Suns): Site {
  let found = mark;
  let least = Math.hypot(at.x - mark.x, at.y - mark.y);
  for (const other of marks.values()) {
    if (other.site.target.kind !== 'system') continue;
    const dx = Math.abs(at.x - other.x);
    const dy = Math.abs(at.y - other.y);
    const reach = Math.max(SUN_AREA / 2, other.radius);
    const distance = Math.hypot(dx, dy);
    if (dx <= reach && dy <= reach && distance < least) {
      found = other;
      least = distance;
    }
  }
  return found.site;
}

interface Suns {
  marks: ReadonlyMap<string, Mark>;
  pressed: Site | null;
}

interface ButtonPlace {
  readonly left?: number;
  readonly top?: number;
  readonly height?: number;
  readonly hint?: boolean;
  readonly onPress?: () => void;
  /** Given where suns can stand close together: a press goes to the nearest of them. */
  readonly suns?: Suns | undefined;
}

function buttonAt(p: AtlasProps, mark: Mark, side: number, id: string, place: ButtonPlace = {}) {
  const { left = mark.x - side / 2, top = mark.y - side / 2, height, suns } = place;
  const elId = id + mark.site.key;
  /** Messages lie above it. */
  const isArea = id === 'atlas-area-';
  const el = div().absolute().left(left).top(top).id(elId).cursor_pointer();
  if (height === undefined) el.size(side);
  else el.w(side).h(height);
  // A message that passes below this shows its text now.
  if (place.hint !== false && !p.overRail && !p.hoveredMessage)
    el.tooltip(mark.tooltip ?? mark.site.name);
  const hold = p.camera.hold?.();
  return onPressClick(
    el,
    elId,
    (e, cx) => {
      if (!p.camera.click()) return;
      const { id: message } = p.messagePress;
      if (message !== null && !isArea) {
        // A press means what shows its text.
        p.select({ kind: 'exchange', exchangeId: message }, cx);
        return;
      }
      const site = suns?.pressed ?? mark.site;
      if (wayInto(site.target, p.index)) {
        p.pressPlace(site.target, e.click_count, cx);
        return;
      }
      p.select(site.target, cx);
      if (e.click_count > 1) focus(p, suns?.pressed ?? mark.home, cornerOf(p, site), cx);
    },
    {
      // The drawing is often replaced before the release, so the choice is made at the press.
      onMouseDown: ({ local_position: at }) => {
        hold?.();
        // What lies below hears of the press after this.
        if (!isArea) p.messagePress.id = null;
        place.onPress?.();
        if (suns)
          suns.pressed = at ? nearestTo({ x: left + at.x, y: top + at.y }, mark, suns) : null;
      },
    },
  );
}

function label(
  p: AtlasProps,
  mark: Mark,
  selected: boolean,
  w: number,
  top: number,
  left: number,
  urgent: boolean,
  failed: boolean,
  answer: string | undefined,
  onPress: () => void,
) {
  const { site, color } = mark;
  const isMachine = site.target.kind === 'machine';
  const t = p.t;
  const name =
    urgent || failed
      ? iconWord({
          icon: urgent ? ICONS.attention : ICONS.failed,
          word: site.name,
          color: callColor(t, urgent ? 'needs' : 'failed'),
          size: isMachine ? ICON_SIZE.md : ICON_SIZE.sm,
        }).justify_center()
      : div()
          .truncate()
          .text_color(selected ? t.cyan : t.text)
          .child(site.name);
  const target = buttonAt(p, mark, w, 'atlas-label-', {
    left,
    top,
    height: isMachine ? 43 : 22,
    onPress,
  })
    .flex()
    .flex_col()
    .justify_center()
    .bg(urgent ? t.dialogPlate : selected ? t.scrimSelected : t.scrimPlate)
    .hover((s) => s.bg(t.hoverBg))
    .border_t(urgent || mark.endpoint ? RULE.medium : RULE.hairline)
    .border_color(
      mark.endpoint
        ? t.cyan
        : urgent
          ? callColor(t, 'needs')
          : selected
            ? t.cyan
            : failed
              ? callColor(t, 'failed')
              : alpha(color, '88'),
    )
    .px(SPACE.s6)
    .text_center()
    .truncate()
    .text_size(isMachine ? TEXT_SIZE.subhead : TEXT_SIZE.body)
    .child(
      answer === undefined
        ? name
        : h_flex()
            .justify_center()
            .gap(SPACE.s6)
            .child(name.min_w(SPACE.s0))
            .child(div().flex_none().text_color(t.cyan).child(answer)),
    );
  const m = site.source;
  if ('displayName' in m) {
    const failedHere = p.index.attention.byMachine.get(m.id) ?? 0;
    target.child(
      div()
        .truncate()
        .text_size(TEXT_SIZE.caption)
        .text_color(m.attentionCount ? t.text : t.textMuted)
        .child(
          m.connection === 'connected'
            ? failedHere
              ? (attentionWords(m.attentionCount, false, { failed: failedHere })?.text ?? '')
              : `${formatCountNoun(m.systemIds.length, 'system', 'systems')} · ${m.attentionCount ? formatNeedsYouCount(m.attentionCount) : formatCountNoun(m.totalAgents, 'agent', 'agents')}`
            : m.connection,
        ),
    );
  }
  return target;
}

function tracks(p: SpatialProps, marks: Map<string, Mark>, lanes: Map<string, string>) {
  const backbone = PathTrace.stroke(0.8);
  for (const [from, to] of lanes) {
    const a = marks.get(from),
      b = marks.get(to);
    if (a && b) backbone.move_to(a.x, a.y).line_to(b.x, b.y);
  }
  const links = PathTrace.stroke(1);
  const orbits = PathTrace.stroke(1);
  const unreported = PathTrace.stroke(1, [3, 6]);
  for (const mark of marks.values()) {
    const { site, x, y } = mark;
    const parent = site.parentKey === null ? undefined : marks.get(site.parentKey);
    if (!parent) continue;
    if (site.target.kind === 'system') {
      links.move_to(parent.x, parent.y).line_to(x, y);
    } else if ('role' in site.source && p.camera.zoom > 0.48) {
      const radius = Math.hypot(x - parent.x, y - parent.y);
      if (!visible(p, parent, radius)) continue;
      const missing = mapTokensPerMinute(site.source) === null;
      const path = missing ? unreported : orbits;
      path.circle(parent.x, parent.y, radius);
    }
  }
  const layers: NativeElement[] = [];
  if (!backbone.empty)
    layers.push(
      globalThis.window.paint_path(backbone.build(), alpha(p.t.text, '72')).absolute().inset_0(),
    );
  if (!links.empty)
    layers.push(
      globalThis.window.paint_path(links.build(), alpha(p.t.textMuted, '69')).absolute().inset_0(),
    );
  if (!orbits.empty)
    layers.push(
      globalThis.window.paint_path(orbits.build(), alpha(p.t.textMuted, '48')).absolute().inset_0(),
    );
  if (!unreported.empty)
    layers.push(
      globalThis.window
        .paint_path(unreported.build(), alpha(p.t.textMuted, '48'))
        .absolute()
        .inset_0(),
    );
  return layers;
}
