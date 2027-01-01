import { type Element, element } from './graph.ts';

/**
 * A small blur as a fixed kernel. The renderer's own blur takes most of the drawing time of a
 * turning picture, although here it spreads a pixel by about one neighbour.
 */
export function soften(
  input: string,
  result: string,
  deviation: number,
  pixelsPerUnit: number,
): readonly Element[] {
  const weights = spread(deviation * pixelsPerUnit);
  const count = weights.length;
  const kernel = (name: string, output: string, order: string, values: readonly number[]) =>
    element('feConvolveMatrix', {
      in: name,
      order,
      kernelMatrix: values.map((v) => v.toFixed(6)).join(' '),
      divisor: '1',
      edgeMode: 'none',
      result: output,
    });
  // A row and a column need fewer steps than one large square.
  return count === 3
    ? [kernel(input, result, '3', whole(weights.flatMap((a) => weights.map((b) => a * b))))]
    : [
        kernel(input, `${result}Row`, `${count} 1`, whole(weights)),
        kernel(`${result}Row`, result, `1 ${count}`, whole(weights)),
      ];
}

/** Bell-shaped weights that spread by exactly `deviation` pixels. */
function spread(deviation: number): readonly number[] {
  const reach = Math.max(1, Math.ceil(2 * deviation - 0.5));
  const steps = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  const bell = (width: number) => {
    const values = steps.map((i) => Math.exp(-0.5 * (i / width) ** 2));
    const sum = values.reduce((total, v) => total + v, 0);
    return values.map((v) => v / sum);
  };
  let low = 0.05,
    high = 6 + deviation;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    const variance = bell(middle).reduce((sum, v, j) => sum + v * (steps[j] ?? 0) ** 2, 0);
    if (variance < deviation * deviation) low = middle;
    else high = middle;
  }
  return bell(low);
}

/** The renderer cuts off fractions, so weights that add up to less than one would darken. */
function whole(weights: readonly number[]): readonly number[] {
  const rounded = weights.map((v) => Number(v.toFixed(6)));
  const middle = (rounded.length - 1) / 2;
  const missing = 1.00002 - rounded.reduce((sum, v) => sum + v, 0);
  return rounded.map((v, i) => (i === middle ? v + missing : v));
}
