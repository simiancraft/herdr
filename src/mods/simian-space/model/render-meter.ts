/**
 * Pure rolling 5-second render-time meter for the workspace shell.
 * Tracks whole-render script time and per-zone timings (`rail`, `topBar`, `canvas`,
 * `inspector`, `bottomBar`) with amber (>16 ms) and red (>35 ms) severity thresholds
 * against the host's 50 ms QuickJS render deadline.
 */

type RenderZoneName = 'rail' | 'topBar' | 'canvas' | 'inspector' | 'bottomBar';

export type RenderMeterTone = 'ok' | 'amber' | 'red';

export const RENDER_METER_WINDOW_MS = 5000;
export const RENDER_METER_AMBER_MS = 16;
export const RENDER_METER_RED_MS = 35;

export interface RenderZoneTimings {
  readonly totalMs: number;
  readonly zones: Readonly<Record<RenderZoneName, number>>;
}

export interface RenderMeterSnapshot {
  readonly lastMs: number;
  readonly worst5sMs: number;
  readonly worstZone: RenderZoneName;
  readonly worstZoneMs: number;
  readonly tone: RenderMeterTone;
  /** Renders the host cut short since the view opened. */
  readonly cut: number;
}

interface RenderSample {
  readonly tsMs: number;
  readonly totalMs: number;
  readonly worstZone: RenderZoneName;
  readonly worstZoneMs: number;
}

const ZONE_ORDER: readonly RenderZoneName[] = [
  'canvas',
  'inspector',
  'rail',
  'topBar',
  'bottomBar',
];

const ZONE_LABELS: Readonly<Record<RenderZoneName, string>> = {
  canvas: 'canvas',
  inspector: 'inspector',
  rail: 'rail',
  topBar: 'top bar',
  bottomBar: 'bottom bar',
};

/** Classifies a render script time against the 16 ms target and 35 ms danger threshold. */
export function renderMeterToneFor(ms: number): RenderMeterTone {
  if (ms > RENDER_METER_RED_MS) return 'red';
  if (ms > RENDER_METER_AMBER_MS) return 'amber';
  return 'ok';
}

/** Formats a fixed-width single-line readout for the shell HUD overlay. */
export function formatRenderMeterLabel(snap: RenderMeterSnapshot): string {
  const last = formatFixedMs(snap.lastMs);
  const worst = formatFixedMs(snap.worst5sMs);
  const zone = ZONE_LABELS[snap.worstZone].padEnd(10);
  return `JS ${last} · 5s ${worst} · ${zone}`;
}

/** Rolling 5-second tracker of shell render durations and worst-zone attribution. */
export class RenderMeter {
  private readonly samples: RenderSample[] = [];
  private lastSample: RenderSample = {
    tsMs: 0,
    totalMs: 0,
    worstZone: 'canvas',
    worstZoneMs: 0,
  };
  private cut = 0;

  noteCut(): void {
    this.cut += 1;
  }

  /** Records one timed render and returns the updated 5-second rolling snapshot. */
  record(timings: RenderZoneTimings, nowMs: number = Date.now()): RenderMeterSnapshot {
    const safeTotal = sanitizeMs(timings.totalMs);
    let worstZone: RenderZoneName = 'canvas';
    let worstZoneMs = -1;
    for (const zone of ZONE_ORDER) {
      const zMs = sanitizeMs(timings.zones[zone]);
      if (zMs > worstZoneMs) {
        worstZone = zone;
        worstZoneMs = zMs;
      }
    }
    const sample: RenderSample = {
      tsMs: nowMs,
      totalMs: safeTotal,
      worstZone,
      worstZoneMs: Math.max(0, worstZoneMs),
    };
    this.lastSample = sample;
    this.samples.push(sample);
    this.prune(nowMs);
    return this.buildSnapshot();
  }

  /** Returns the current rolling 5-second snapshot without adding a new sample. */
  snapshot(nowMs: number = Date.now()): RenderMeterSnapshot {
    this.prune(nowMs);
    return this.buildSnapshot();
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - RENDER_METER_WINDOW_MS;
    while (this.samples.length > 1 && (this.samples[0]?.tsMs ?? nowMs) < cutoff) {
      this.samples.shift();
    }
  }

  private buildSnapshot(): RenderMeterSnapshot {
    let worst = this.lastSample;
    for (const s of this.samples) {
      if (s.totalMs >= worst.totalMs) {
        worst = s;
      }
    }
    const worst5sMs = Math.max(this.lastSample.totalMs, worst.totalMs);
    return {
      lastMs: this.lastSample.totalMs,
      worst5sMs,
      worstZone: worst.worstZone,
      worstZoneMs: worst.worstZoneMs,
      tone: renderMeterToneFor(worst5sMs),
      cut: this.cut,
    };
  }
}

function sanitizeMs(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function formatFixedMs(ms: number): string {
  const clamped = Math.min(999.9, sanitizeMs(ms));
  return `${clamped.toFixed(1).padStart(5)} ms`;
}
