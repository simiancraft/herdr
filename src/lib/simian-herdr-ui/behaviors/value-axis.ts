/** The box a chart draws in, and its value axis: the round range, its steps, and where a value stands. */

export interface ChartPlotBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LinearDomainResult {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly ticks: readonly number[];
}

/** Computes a rounded 1-2-5 linear axis domain and tick array covering `values`. */
export function computeNiceLinearDomain(
  values: readonly number[],
  options?: {
    readonly includeZero?: boolean;
    readonly tickCount?: number;
    readonly integer?: boolean | undefined;
  },
): LinearDomainResult {
  const finite = values.filter((v) => Number.isFinite(v));
  const includeZero = options?.includeZero ?? true;
  const targetTicks = Math.max(2, Math.round(options?.tickCount ?? 5));

  if (finite.length === 0) {
    return { min: 0, max: 100, step: 25, ticks: [0, 25, 50, 75, 100] };
  }

  let rawMin = Math.min(...finite);
  let rawMax = Math.max(...finite);
  if (includeZero) {
    rawMin = Math.min(0, rawMin);
    rawMax = Math.max(0, rawMax);
  }
  if (rawMin === rawMax) {
    if (rawMax === 0) {
      rawMax = 10;
    } else if (rawMax > 0) {
      rawMin = includeZero ? 0 : rawMax * 0.5;
      rawMax = rawMax * 1.2;
    } else {
      rawMax = includeZero ? 0 : rawMin * 0.5;
      rawMin = rawMin * 1.2;
    }
  }

  const span = rawMax - rawMin;
  const rawStep = span / Math.max(1, targetTicks - 1);
  const step = computeNiceStep(options?.integer === true ? Math.max(1, rawStep) : rawStep);
  const min = Math.floor(rawMin / step) * step;
  const max = Math.ceil(rawMax / step) * step;

  const ticks: number[] = [];
  const count = Math.max(1, Math.round((max - min) / step));
  for (let i = 0; i <= count; i += 1) {
    ticks.push(roundClean(min + i * step));
  }

  return { min: roundClean(min), max: roundClean(max), step: roundClean(step), ticks };
}

/** Creates a pure linear projection from `[domainMin, domainMax]` to `[rangeStart, rangeEnd]`. */
export function createLinearScale(
  domainMin: number,
  domainMax: number,
  rangeStart: number,
  rangeEnd: number,
): (value: number) => number {
  const span = domainMax - domainMin;
  if (!Number.isFinite(span) || span === 0) {
    return () => (rangeStart + rangeEnd) / 2;
  }
  return (value: number) => rangeStart + ((value - domainMin) / span) * (rangeEnd - rangeStart);
}

/** Takes away the tiny errors that sums of fractions leave. */
export function roundClean(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function computeNiceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const power = 10 ** exponent;
  const fraction = rawStep / power;
  if (fraction <= 1) return 1 * power;
  if (fraction <= 2) return 2 * power;
  if (fraction <= 5) return 5 * power;
  return 10 * power;
}
