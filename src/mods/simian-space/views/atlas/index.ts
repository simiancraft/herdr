import { type Color, type Context, div, type NativeElement, PathBuilder } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { mapTokensPerMinute } from '../../model/body/orbit-rate.ts';
import { formatAttentionBadge } from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { miniSize } from '../../model/nav/minimap.ts';
import { STATUS_PRESENTATION } from '../../model/presentation.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SimianSpaceSnapshot } from '../../model/types.ts';
import { HEADING_FONT, RULE, SPACE, TEXT_SIZE, toneColor } from '../../ui/tokens.ts';
import { border } from './hulls.ts';
import { detail, inspect } from './inspection.ts';
import { AtlasPositions, keyFor, type Point, type Site } from './positions.ts';
import { fitProfile, placeAtFit, project } from './projection.ts';
import { alpha, Galaxies } from './spiral.ts';
import { domains, TerritoryPaths } from './territory.ts';
import { traffic } from './traffic.ts';

export interface Mark extends Point {
  tooltip?: string;
  endpoint?: boolean;
  hoveredEndpoint?: boolean;
  site: Site;
  radius: number;
  color: Color;
}

/** Stable geometry and host-owned paths are prepared once per data change. */
export class AtlasView {
  private readonly hints = new Map<string, string>();
  private lastCamera = '';
  private hintSecond = -1;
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
  render(p: SpatialProps): NativeElement {
    const { camera, t } = p;
    const canvas = div().relative().size_full().overflow_hidden().font_family(HEADING_FONT);
    const { sites, bounds, activity } = this.positions;
    if (!sites.size)
      return canvas.child(
        div().text_color(t.textMuted).p(SPACE.s20).child('Waiting for Herdr to report a machine.'),
      );
    camera.fit(bounds.x, bounds.y, bounds.width, bounds.height, true);
    const reveal = p.reveal && sites.get(keyFor(p.reveal));
    if (reveal) focus(p, reveal);
    const selectedKey = keyFor(p.selection);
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
      const parent = site.parent ? marks.get(site.parent.key) : undefined;
      const mark = project(site, p, profile, parent, this.angles.get(site.key));
      marks.set(site.key, mark);
    }
    const second = Math.floor(p.nowMs / 1000);
    if (second !== this.hintSecond) {
      this.hintSecond = second;
      this.hints.clear();
    }
    const picked = marks.get(selectedKey);
    if (picked && !reveal) {
      const side = picked.radius * 2;
      const move = camera.contain?.(picked.x, picked.y, side, side);
      if (move)
        for (const mark of marks.values()) {
          mark.x += move.dx;
          mark.y += move.dy;
        }
    }
    canvas.children(domains(marks, p, this.borders, this.paths));
    canvas.children(tracks(p, marks, this.lanes));
    canvas.child(traffic(p, marks));
    const pose = [camera.x, camera.y, camera.zoom].join('/');
    const duration = pose === this.lastCamera && !p.reducedMotion ? p.glideMs : 0;
    this.lastCamera = pose;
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
    const occupied: { x: number; y: number; w: number; h: number }[] = [];
    const moving: typeof occupied = [];
    const mini = miniSize(p.canvasWidth, 'atlas');
    occupied.push({
      x: p.canvasWidth - 19 - mini.width / 2,
      y: p.canvasHeight - mini.bottom - mini.height - 50,
      w: mini.width + 26,
      h: mini.height + 56,
    });
    // Only fixed anchors can move the panel, so moving agents never dislodge a control.
    const upperLeft = Array.from(marks.values()).some(
      (m) =>
        m.site.target.kind !== 'body' &&
        m.x >= 0 &&
        m.x < 300 &&
        m.y <= p.canvasHeight &&
        m.y + (m.site.target.kind === 'machine' ? m.radius + 50 : 0) > p.canvasHeight - 285,
    );
    if (marks.has(selectedKey))
      occupied.push({ x: 150, y: upperLeft ? 0 : p.canvasHeight - 300, w: 290, h: 300 });
    const attention = new Set<string>();
    const failures = new Set<string>();
    const candidates: Mark[] = [];
    for (const m of marks.values()) {
      const source = m.site.source;
      if ('role' in source && source.status === 'blocked' && !isHostUnavailable(source, p.index)) {
        for (let node: Site | null = m.site; node; node = node.parent) {
          if (node === m.site || node.target.kind !== 'body') attention.add(node.key);
        }
      }
      if ('role' in source && source.status === 'error' && !isHostUnavailable(source, p.index))
        failures.add(m.site.key);
      if (!visible(p, m, m.radius)) continue;
      const r = Math.max(8, m.radius);
      (m.site.target.kind === 'body' ? moving : occupied).push({
        x: m.x,
        y: m.y - r,
        w: r * 2,
        h: 2 * r,
      });
    }
    for (const mark of marks.values()) {
      const { site, radius, color } = mark;
      if (!visible(p, mark, radius)) continue;
      const { source } = site;
      const selected = site.key === selectedKey;
      const size = radius * 2;
      const hit = Math.max(16, size);
      mark.tooltip =
        this.hints.get(site.key) ??
        ('role' in source ? [site.name, ...detail(p, site, undefined)].join('\n') : site.name);
      this.hints.set(site.key, mark.tooltip);
      const box = buttonAt(p, mark, hit, 'atlas-point-')
        .flex()
        .items_center()
        .justify_center()
        .rounded_full()
        .hover((s) => s.bg(t.hoverBg));
      if ('displayName' in source) {
        box.child(this.galaxies.draw(source.id, color, size, t.text));
      } else if ('planetIds' in source) box.child(star(mark, t.text));
      else if (size >= 14) box.child(p.planet(source, size));
      else
        box.child(
          div()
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
      if (urgent || failed || ('role' in source && size >= 14)) {
        const status =
          'role' in source
            ? STATUS_PRESENTATION[isHostUnavailable(source, p.index) ? 'unknown' : source.status]
            : STATUS_PRESENTATION.blocked;
        const side = Math.min(urgent ? 18 : 14, Math.max(5, Math.floor(size / 3)));
        const offset = Math.round((hit - size) / 2 + size * 0.146 - side * 0.9);
        box.child(
          div()
            .absolute()
            .right(offset)
            .top(offset)
            .size(side)
            .rounded_full()
            .flex()
            .items_center()
            .justify_center()
            .bg(urgent ? t.attentionBeacon : failed ? t.cardFlag : t.scrimPlate)
            .text_color(urgent || failed ? t.onAccent : toneColor(t, status.tone))
            .text_size(Math.min(TEXT_SIZE.body, side))
            .font_semibold()
            .accessibility_label(status.label)
            .child(status.glyph),
        );
      }
      canvas.child(glide(box));
      candidates.push(mark);
    }
    const priority = (m: Mark) =>
      m.site.target.kind === 'machine'
        ? -1
        : attention.has(m.site.key)
          ? m.site.target.kind === 'body'
            ? 0
            : 1
          : m.site.key === selectedKey
            ? 2
            : failures.has(m.site.key)
              ? 2.5
              : m.endpoint
                ? 3
                : m.site.target.kind === 'system'
                  ? 4
                  : 5;
    candidates.sort((a, b) => priority(a) - priority(b));
    for (const mark of candidates) {
      const { site, radius, x, y } = mark;
      if (mark.site.target.kind !== 'machine' && moving.length) {
        occupied.push(...moving);
        moving.length = 0;
      }
      const urgent = attention.has(site.key);
      const machine = site.target.kind === 'machine';
      const selected = site.key === selectedKey;
      const failed = failures.has(site.key);
      if (
        !(urgent || selected || failed || mark.endpoint) &&
        site.target.kind === 'body' &&
        radius < 5 &&
        candidates.length > 40
      )
        continue;
      const w = Math.min(
        p.canvasWidth - 8,
        machine
          ? 164
          : Math.min(210, Math.max(64, site.name.length * 8 + (urgent || failed ? 34 : 18))),
      );
      const h = machine ? 43 : 22;
      if (w < 40 || x < 0 || x > p.canvasWidth || y < 0 || y > p.canvasHeight) continue;
      const gap = Math.max(radius, 8) + (machine ? 3 : 6);
      // Try the nearest positions first. Only search additional rows when crowded.
      const rows = urgent || failed || site.target.kind === 'body' ? 5 : 0;
      slots: for (let slot = 0; slot < 4 + 2 * rows; slot++) {
        const side = slot === 2 || slot === 3;
        const cx = side ? x + (slot === 2 ? 1 : -1) * (gap + w / 2) : x;
        const offset = gap + (slot < 4 ? 0 : Math.floor((slot - 2) / 2) * (h + 4));
        const top = side ? y - h / 2 : slot % 2 === 0 ? y + offset : y - offset - h;
        if (top < 4 || top + h > p.canvasHeight - 4) continue;
        const center = Math.min(p.canvasWidth - 4 - w / 2, Math.max(w / 2 + 4, cx));
        for (const r of occupied) {
          if (
            top < r.y + r.h + 2 &&
            top + h > r.y - 2 &&
            Math.abs(r.x - center) < (w + r.w) / 2 + 3
          )
            continue slots;
        }
        occupied.push({ x: center, y: top, w, h });
        labels.push(glide(label(p, mark, selected, w, top, center - w / 2, urgent, failed)));
        break;
      }
    }
    canvas.children(labels);
    const active = marks.get(selectedKey);
    if (active) {
      const site = active.site;
      const children = site.children;
      canvas.child(
        inspect(
          p,
          site,
          activity.get(site.source.id),
          (node, cx) => focus(p, node, cx),
          children,
          upperLeft,
        ),
      );
    }
    return canvas;
  }
}

function visible(p: SpatialProps, { x, y }: Point, r: number) {
  return x + r >= 0 && x - r <= p.canvasWidth && y + r >= 0 && y - r <= p.canvasHeight;
}

function home(site: Site): Site {
  let s = site;
  while (s.target.kind === 'body' && s.parent) s = s.parent;
  return s;
}

function focus(p: SpatialProps, site: Site, cx?: Context) {
  const { canvasWidth: w, canvasHeight: h } = p;
  const anchor = home(site);
  // Keep the selected agent visible throughout its orbit by framing the system
  // envelope, including every helper. The camera is independent of orbital phase.
  const inset = w >= 720 ? 290 : 0;
  let span = anchor.extent * 2 + 72;
  if (anchor.target.kind === 'machine') {
    for (const child of anchor.children)
      span = Math.max(
        span,
        2 * (Math.hypot(child.x - anchor.x, child.y - anchor.y) + child.extent + 48),
      );
  }
  const z = Math.min(6, Math.max(0.03, Math.min(w - inset, h - 44) / Math.max(208, span)));
  p.camera.set((w + inset) / 2 - anchor.x * z, h / 2 + 22 - anchor.y * z, z, cx);
}

function buttonAt(
  p: SpatialProps,
  mark: Mark,
  side: number,
  id: string,
  left = mark.x - side / 2,
  top = mark.y - side / 2,
  height = side,
) {
  const elId = id + mark.site.key;
  const el = div().absolute().left(left).top(top).w(side).h(height).id(elId).cursor_pointer();
  if (!p.hoveredMessage) el.tooltip(mark.tooltip ?? mark.site.name);
  return onPressClick(el, elId, (e, cx) => {
    if (p.camera.dragged) return;
    p.select(mark.site.target, cx);
    if (e.click_count > 1) focus(p, mark.site, cx);
  });
}

function star({ radius, color }: Mark, light: Color) {
  const core = Math.max(4, radius * 0.86);
  return div()
    .relative()
    .size(radius * 2)
    .rounded_full()
    .bg(alpha(color, '38'))
    .border(RULE.hairline)
    .border_color(alpha(color, '88'))
    .child(
      div()
        .absolute()
        .left(radius - core / 2 - RULE.hairline)
        .top(radius - core / 2 - RULE.hairline)
        .size(core)
        .rounded_full()
        .bg(light),
    );
}

function label(
  p: SpatialProps,
  mark: Mark,
  selected: boolean,
  w: number,
  top: number,
  left: number,
  urgent: boolean,
  failed: boolean,
) {
  const { site, color } = mark;
  const isMachine = site.target.kind === 'machine';
  const t = p.t;
  const target = buttonAt(p, mark, w, 'atlas-label-', left, top, isMachine ? 43 : 22)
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
          ? t.attentionBeacon
          : selected
            ? t.cyan
            : failed
              ? t.cardFlag
              : alpha(color, '88'),
    )
    .px(SPACE.s6)
    .text_center()
    .truncate()
    .text_size(isMachine ? TEXT_SIZE.subhead : TEXT_SIZE.body)
    .text_color(urgent ? t.attentionBeacon : failed ? t.cardFlag : selected ? t.cyan : t.text)
    .child(urgent ? `! ${site.name}` : failed ? `× ${site.name}` : site.name);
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
              ? (formatAttentionBadge(m.attentionCount, false, { failed: failedHere }) ?? '')
              : `${formatCountNoun(m.systemIds.length, 'system', 'systems')} · ${m.attentionCount ? `${m.attentionCount} waiting` : formatCountNoun(m.totalAgents, 'agent', 'agents')}`
            : m.connection,
        ),
    );
  }
  return target;
}

function tracks(p: SpatialProps, marks: Map<string, Mark>, lanes: Map<string, string>) {
  const backbone = PathBuilder.stroke(0.8);
  for (const [from, to] of lanes) {
    const a = marks.get(from),
      b = marks.get(to);
    if (a && b) backbone.move_to(a.x, a.y).line_to(b.x, b.y);
  }
  const links = PathBuilder.stroke(1);
  const orbits = PathBuilder.stroke(1);
  const unreported = PathBuilder.stroke(1).dash_array([3, 6]);
  let linked = false,
    known = false,
    unknown = false;
  for (const mark of marks.values()) {
    const { site, x, y } = mark;
    if (!site.parent) continue;
    const parent = marks.get(site.parent.key);
    if (!parent) continue;
    if (site.target.kind === 'system') {
      links.move_to(parent.x, parent.y).line_to(x, y);
      linked = true;
    } else if ('role' in site.source && p.camera.zoom > 0.48) {
      const radius = Math.hypot(x - parent.x, y - parent.y);
      if (!visible(p, parent, radius)) continue;
      const missing = mapTokensPerMinute(site.source) === null;
      const path = missing ? unreported : orbits;
      path
        .move_to(parent.x - radius, parent.y)
        .arc_to(radius, radius, 0, false, true, parent.x + radius, parent.y)
        .arc_to(radius, radius, 0, false, true, parent.x - radius, parent.y);
      if (missing) unknown = true;
      else known = true;
    }
  }
  const layers: NativeElement[] = [];
  if (lanes.size)
    layers.push(
      globalThis.window.paint_path(backbone.build(), alpha(p.t.text, '72')).absolute().inset_0(),
    );
  if (linked)
    layers.push(
      globalThis.window.paint_path(links.build(), alpha(p.t.textMuted, '69')).absolute().inset_0(),
    );
  if (known)
    layers.push(
      globalThis.window.paint_path(orbits.build(), alpha(p.t.textMuted, '48')).absolute().inset_0(),
    );
  if (unknown)
    layers.push(
      globalThis.window
        .paint_path(unreported.build(), alpha(p.t.textMuted, '48'))
        .absolute()
        .inset_0(),
    );
  return layers;
}
