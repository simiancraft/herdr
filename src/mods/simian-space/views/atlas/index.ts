import { type Color, type Context, div, type NativeElement, PathBuilder } from 'gpui-kit';
import { onPressClick } from '../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SpatialProps } from '../../bodies/spatial.ts';
import { reportedTokenRate } from '../../model/body/orbit-rate.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import { STATUS_PRESENTATION } from '../../model/presentation.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { SimianSpaceSnapshot } from '../../model/types.ts';
import { HEADING_FONT, RULE, SPACE, TEXT_SIZE, toneColor } from '../../ui/tokens.ts';
import { detail, inspect } from './inspection.ts';
import { AtlasPositions, keyFor, type Point, type Site } from './positions.ts';
import { alpha, Galaxies, machineColor } from './spiral.ts';
import { border, domains } from './territory.ts';
import { traffic } from './traffic.ts';

export interface Mark extends Point {
  tooltip?: string;
  site: Site;
  radius: number;
  color: Color;
}

/** Stable geometry and host-owned paths are prepared once per data change. */
export class AtlasView {
  private readonly lanes = new Map<string, string>();
  private padding = -1;
  private readonly borders = new Map<string, Point[]>();
  private readonly positions = new AtlasPositions();
  private readonly galaxies = new Galaxies();
  prepare(snapshot: SimianSpaceSnapshot) {
    this.positions.prepare(snapshot);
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
    this.galaxies.prepare(
      snapshot.machines.map((m) => m.id),
      this.positions.activity,
    );
  }
  render(p: SpatialProps): NativeElement {
    const { camera, t } = p;
    const canvas = div().relative().size_full().overflow_hidden().font_family(HEADING_FONT);
    const { sites, bounds, activity } = this.positions;
    if (!sites.size)
      return canvas.child(
        div().text_color(t.textMuted).p(SPACE.s20).child('Waiting for Herdr to report a machine.'),
      );
    camera.fit(bounds.x, bounds.y, bounds.width, bounds.height);
    const reveal = p.reveal && sites.get(keyFor(p.reveal));
    if (reveal) focus(p, reveal);
    const selectedKey = keyFor(p.selection);
    // Keep small crews recognizable at Fit. Below Fit, shrink with the camera.
    const scale = p.snapshot.bodies.length <= 20 ? Math.min(1, camera.zoom / camera.fitZoom) : 0;
    // The camera reserves 54 px on every edge. Allow for two enlarged
    // orbital offsets without making the domain move with its occupants.
    const padding = scale ? Math.max(0, 46 / camera.fitZoom - 42) : 0;
    if (this.padding !== padding) {
      this.padding = padding;
      for (const s of sites.values())
        if (s.target.kind === 'machine') this.borders.set(s.key, border(s, padding));
    }
    const marks = new Map<string, Mark>();
    for (const site of sites.values()) {
      const parent = site.parent ? marks.get(site.parent.key) : undefined;
      const mark = project(site, p, scale, parent);
      marks.set(site.key, mark);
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
    canvas.children(domains(marks, p, this.borders));
    canvas.children(tracks(p, marks, this.lanes));
    canvas.child(traffic(p, marks));
    const labels: NativeElement[] = [];
    const occupied: { x: number; y: number; w: number; h: number }[] = [];
    // Only fixed anchors can move the panel, so moving agents never dislodge a control.
    const upperLeft = Array.from(marks.values()).some(
      (m) =>
        m.site.target.kind !== 'body' &&
        m.x >= 0 &&
        m.x < 300 &&
        m.y <= p.canvasHeight &&
        m.y > p.canvasHeight - 285,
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
      occupied.push({ x: m.x, y: m.y - r, w: r * 2, h: 2 * r });
    }
    for (const mark of marks.values()) {
      const { site, radius, color } = mark;
      if (!visible(p, mark, radius)) continue;
      const { source } = site;
      const selected = site.key === selectedKey;
      const size = radius * 2;
      const hit = Math.max(16, size);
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
      if (selected)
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
        const side = urgent ? 19 : 15;
        const offset = Math.round(hit * 0.15 - side / 2);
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
            .text_size(urgent ? TEXT_SIZE.subhead : TEXT_SIZE.body)
            .font_semibold()
            .accessibility_label(status.label)
            .child(status.glyph),
        );
      }
      canvas.child(box);
      candidates.push(mark);
    }
    const priority = (m: Mark) =>
      attention.has(m.site.key)
        ? m.site.target.kind === 'body'
          ? 0
          : 1
        : m.site.key === selectedKey
          ? 2
          : failures.has(m.site.key)
            ? 2.5
            : m.site.target.kind === 'machine'
              ? 3
              : m.site.target.kind === 'system'
                ? 4
                : 5;
    candidates.sort((a, b) => priority(a) - priority(b));
    for (const mark of candidates) {
      const { site, radius, x, y } = mark;
      const urgent = attention.has(site.key);
      const machine = site.target.kind === 'machine';
      const selected = site.key === selectedKey;
      const failed = failures.has(site.key);
      if (
        !(urgent || selected || failed) &&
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
      const gap = Math.max(radius, 8) + (urgent || failed ? 11 : 6);
      const slots = [
        [x, y + gap],
        [x, y - gap - h],
        [x + gap + w / 2, y - h / 2],
        [x - gap - w / 2, y - h / 2],
      ];
      if (urgent || failed)
        for (let i = 1; i <= 5; i++)
          slots.push([x, y + gap + i * (h + 4)], [x, y - gap - h - i * (h + 4)]);
      for (const [cx = 0, top = 0] of slots) {
        const center = Math.min(p.canvasWidth - 4 - w / 2, Math.max(w / 2 + 4, cx));
        if (
          top < 4 ||
          top + h > p.canvasHeight - 4 ||
          occupied.some(
            (r) =>
              Math.abs(r.x - center) < (w + r.w) / 2 + 3 &&
              top + h > r.y - 2 &&
              top < r.y + r.h + 2,
          )
        )
          continue;
        occupied.push({ x: center, y: top, w, h });
        labels.push(label(p, mark, selected, w, top, center - w / 2, urgent, failed));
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

function project(site: Site, p: SpatialProps, scale: number, anchor?: Mark): Mark {
  const { zoom, x, y } = p.camera;
  const source = site.source;
  const hostId =
    'displayName' in source
      ? source.id
      : 'placedMachineId' in source
        ? source.placedMachineId
        : source.machineId;
  const color = machineColor(hostId, p.machineSlots?.get(hostId));
  const radius = Math.max(
    3,
    Math.round(site.radius * zoom),
    'role' in source ? Math.round(11 * scale) : 0,
  );
  const { parent } = site;
  if (parent && anchor && 'role' in source) {
    const dx = site.x;
    const dy = site.y;
    const angle = p.orbitPhase(source);
    const distance = Math.max(
      site.lane * zoom,
      anchor.radius + radius + 6 * scale,
      Math.min(site.lane * 0.68 * scale, site.lane * zoom + 22 * scale),
    );
    const localZoom = distance / site.lane;
    return {
      site,
      color,
      radius,
      x: anchor.x + localZoom * (dx * Math.cos(angle) - dy * Math.sin(angle)),
      y: anchor.y + localZoom * (dx * Math.sin(angle) + dy * Math.cos(angle)),
    };
  }
  return { site, x: x + site.x * zoom, y: y + site.y * zoom, radius, color };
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

function buttonAt(p: SpatialProps, mark: Mark, side: number, id: string) {
  const elId = id + mark.site.key;
  mark.tooltip ??=
    'role' in mark.site.source
      ? [mark.site.name, ...detail(p, mark.site, undefined)].join('\n')
      : mark.site.name;
  const el = div()
    .absolute()
    .left(mark.x - side / 2)
    .top(mark.y - side / 2)
    .size(side)
    .id(elId)
    .cursor_pointer()
    .tooltip(mark.tooltip);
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
  const target = buttonAt(p, mark, w, 'atlas-label-')
    .left(left)
    .flex()
    .flex_col()
    .justify_center()
    .top(top)
    .h(isMachine ? 43 : 22)
    .bg(urgent ? t.dialogPlate : selected ? t.scrimSelected : t.scrimPlate)
    .hover((s) => s.bg(t.hoverBg))
    .border_t(urgent ? RULE.medium : RULE.hairline)
    .border_color(
      urgent ? t.attentionBeacon : selected ? t.cyan : failed ? t.cardFlag : alpha(color, '88'),
    )
    .px(SPACE.s6)
    .text_center()
    .child(
      div()
        .truncate()
        .text_size(isMachine ? TEXT_SIZE.subhead : TEXT_SIZE.body)
        .text_color(urgent ? t.attentionBeacon : selected ? t.cyan : failed ? t.cardFlag : t.text)
        .child(urgent ? `! ${site.name}` : failed ? `× ${site.name}` : site.name),
    );
  const m = site.source;
  const failedHere = p.index.attention.byMachine.get(m.id) ?? 0;
  if ('displayName' in m)
    target.child(
      div()
        .truncate()
        .text_size(TEXT_SIZE.caption)
        .text_color(m.attentionCount ? t.text : t.textMuted)
        .child(
          m.connection === 'connected'
            ? failedHere
              ? `! ${m.attentionCount} · ${failedHere} failed`
              : `${formatCountNoun(m.systemIds.length, 'system', 'systems')} · ${m.attentionCount ? `${m.attentionCount} waiting` : formatCountNoun(m.totalAgents, 'agent', 'agents')}`
            : m.connection,
        ),
    );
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
      const missing = reportedTokenRate(site.source) === null;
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
