import { div, type NativeElement } from 'gpui-kit';
import {
  renderVectorSurface,
  type VectorShapeSpec,
} from '../../../../lib/simian-herdr-ui/adapter/vector-canvas.ts';
import { createLinearScale } from '../../../../lib/simian-herdr-ui/behaviors/chart-geometry.ts';
import {
  type FlowBucket,
  type FlowSummary,
  formatFlowTurns,
  formatFlowWaiting,
} from '../../model/flow/summary.ts';
import { TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';

const TREND_HEIGHT = 28;
const PLOT_TOP = 10;
const BASELINE = 80;
const STRIP_TOP = 90;
const BAR_HEIGHT = 6;
const AXES = {
  '30m': ['30 min', '5 min'],
  '24h': ['24 h', '1 h'],
  '14d': ['14 days', '24 h'],
} as const;
// The kit can reuse immutable paths for a summary. Elements belong to one frame.
const trends = new WeakMap<FlowSummary, Map<string, VectorShapeSpec[]>>();
type Point = readonly [number, number];

/** A break in observation also breaks the line. Never interpolate a gap. */
export function flowTrend(
  t: UiTokens,
  data: FlowSummary,
  id: string,
  width: number,
): NativeElement {
  const w = Math.max(1, Math.round(width));
  const height = TREND_HEIGHT;
  if (data.finishedTurns === null)
    return div()
      .id(id)
      .w(w)
      .h(height)
      .text_color(t.textDim)
      .text_size(TEXT_SIZE.caption)
      .truncate()
      .child('History unavailable');
  let cache = trends.get(data);
  if (!cache) {
    cache = new Map();
    trends.set(data, cache);
  }
  const key = [id, w, t.cyan, t.cyanFill].join('|');
  let shapes = cache.get(key);
  if (!shapes) {
    shapes = trendGeometry(t, data, id, w, height);
    if (cache.size >= 4) cache.clear();
    cache.set(key, shapes);
  }
  const note = `${formatFlowTurns(data.finishedTurns)} · ${formatFlowWaiting(data.waitingSeconds)}${data.readFailure ? ` · ${data.readFailure}` : data.complete ? '' : ' · Partial history'}`;
  return renderVectorSurface({ id, width: w, height, shapes, reusePaths: true })
    .flex_none()
    .tooltip(note)
    .accessibility_label(note);
}

/** The amber strip shares time bins with the cyan bars. Width is the measured
 * time waiting as a fraction of the entire interval, including any gaps. */
export function flowChart(
  t: UiTokens,
  data: FlowSummary,
  id: string,
  width: number,
): NativeElement {
  const w = Math.max(1, Math.round(width));
  if (data.finishedTurns === null)
    return div()
      .id(id)
      .w(w)
      .text_color(t.textDim)
      .text_size(TEXT_SIZE.body)
      .child('History unavailable');
  const peak = maximum(data);
  const step = Math.max(1, Math.ceil(peak / 3));
  const top = step * Math.ceil(peak / step);
  const axis = Math.min(w / 4, 10 + String(top).length * 7);
  const x = createLinearScale(0, data.buckets.length, axis, w);
  const y = createLinearScale(0, top, BASELINE, PLOT_TOP);
  const shapes: VectorShapeSpec[] = [];
  const overlayNodes: NativeElement[] = [];
  const text = (label: string) =>
    div().absolute().text_size(TEXT_SIZE.caption).text_color(t.textMuted).child(label);
  for (let tick = 0; tick <= top; tick += step) {
    const py = y(tick);
    shapes.push({
      id: `${id}-line-${tick}`,
      points: [
        [axis, py],
        [w, py],
      ],
      strokeColor: t.borderStrong,
      strokeWidth: 1,
    });
    overlayNodes.push(
      text(String(tick))
        .left(0)
        .w(axis - 4)
        .top(py - 7)
        .text_right(),
    );
  }
  for (const [i, b] of data.buckets.entries()) {
    const start = x(i),
      slot = x(i + 1) - start;
    const description = tooltip(b);
    const node = div()
      .absolute()
      .id(`${id}-bin-${i}`)
      .left(start)
      .top(0)
      .w(slot)
      .h(STRIP_TOP + BAR_HEIGHT)
      .tooltip(description)
      .accessibility_label(description)
      .hover((s) => s.bg(t.hoverBg));
    if (b.finishedTurns === null || b.waitingSeconds === null) {
      node.child(
        text('–')
          .top((PLOT_TOP + BASELINE) / 2 - 7)
          .left(0)
          .w(slot)
          .text_center(),
      );
    } else {
      const barWidth = Math.max(1, slot * 0.64);
      const high = BASELINE - y(b.finishedTurns);
      const left = (slot - barWidth) / 2;
      const part = (offset: number, h: number) =>
        div().absolute().left(left).top(offset).w(barWidth).h(h);
      if (high > 0) node.child(part(BASELINE - high, high).bg(b.complete ? t.cyan : t.cyanMuted));
      else node.child(part(BASELINE - 1, 1).bg(t.cyan));
      if (!b.complete) node.child(part(2, 2).bg(t.textMuted));
      const waitWidth = barWidth * Math.min(1, (b.waitingSeconds * 1000) / (b.endMs - b.startMs));
      const track = part(STRIP_TOP, BAR_HEIGHT).bg(t.borderStrong);
      if (waitWidth > 0)
        track.child(div().h(BAR_HEIGHT).w(Math.max(1, waitWidth)).bg(t.attentionBeacon));
      node.child(track);
    }
    overlayNodes.push(node);
  }
  const [span, period] = AXES[data.range];
  overlayNodes.push(text(`${span} ago`).left(axis).top(102), text('Latest').right(0).top(102));
  if (w >= 210)
    overlayNodes.push(
      text(`${period} bins`)
        .left(axis)
        .w(w - axis)
        .top(102)
        .text_center()
        .text_color(t.textDim),
    );
  if (!data.complete) overlayNodes.push(text('– gap    ▔ partial').left(axis).top(120));
  return renderVectorSurface({
    id,
    width: w,
    height: data.complete ? 120 : 138,
    shapes,
    overlayNodes,
  })
    .flex_none()
    .accessibility_label(`Finished turns and waiting time per ${period}`);
}

function maximum(data: FlowSummary) {
  return Math.max(1, ...data.buckets.map((b) => b.finishedTurns ?? 0));
}

function tooltip(b: FlowBucket) {
  const stamp = (time: number) => {
    const d = new Date(time);
    return `${[d.getMonth() + 1, d.getDate()].join('/')} ${[d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')}`;
  };
  const span = `${stamp(b.startMs)} to ${stamp(b.endMs)}`;
  if (b.finishedTurns === null) return `${span}\nNot recorded`;
  const status = b.complete ? '' : `\nPartial · ${Math.floor(b.coveredSeconds)} s observed`;
  return `${span}\n${formatFlowTurns(b.finishedTurns)} · ${formatFlowWaiting(b.waitingSeconds)}${status}`;
}

function trendGeometry(t: UiTokens, data: FlowSummary, id: string, w: number, height: number) {
  const x = createLinearScale(0, data.buckets.length, w > 6 ? 3 : 0, w > 6 ? w - 3 : w);
  const y = createLinearScale(0, maximum(data), height - 3, 3);
  const shapes: VectorShapeSpec[] = [];
  let points: Point[] = [];
  const finish = () => {
    const first = points[0],
      last = points.at(-1);
    if (!(first && last)) return;
    const key = `${id}-run-${shapes.length}`;
    if (points.length === 1)
      points = [
        [first[0] - 1.5, first[1]],
        [first[0] + 1.5, first[1]],
      ];
    else
      shapes.push({
        id: `${key}-area`,
        closed: true,
        fill: t.cyanFill,
        points: [[first[0], y(0)], ...points, [last[0], y(0)]],
      });
    shapes.push({ id: key, strokeColor: t.cyan, strokeWidth: 1.5, points });
    points = [];
  };
  for (const [i, b] of data.buckets.entries()) {
    const cx = x(i + 0.5);
    if (!b.complete || b.finishedTurns === null) {
      finish();
      if (b.finishedTurns !== null) {
        const cy = y(b.finishedTurns);
        shapes.push({
          id: `${id}-partial-${i}`,
          points: [
            [cx, cy - 2],
            [cx + 2, cy],
            [cx, cy + 2],
            [cx - 2, cy],
          ],
          strokeColor: t.cyan,
          strokeWidth: 1,
          closed: true,
        });
      }
    } else points.push([cx, y(b.finishedTurns)]);
  }
  finish();
  return shapes;
}
