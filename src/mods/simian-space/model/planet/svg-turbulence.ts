/** SVG 1.1 feTurbulence algorithm, independently expressed with packed tables.
 * Reference: https://www.w3.org/TR/SVG11/filters.html#feTurbulenceElement
 * Tile origin is zero; returned channels are straight, unclamped SVG values.
 */
export function createSvgTurbulence(seed: number) {
  if (!Number.isFinite(seed)) throw new RangeError('Seed must be finite');
  let state = Math.trunc(seed);
  if (state <= 0) state = -(state % 2147483646) + 1;
  state = Math.min(state, 2147483646);
  const random = () => {
    state = (16807 * state) % 2147483647;
    return state;
  };
  const lattice = new Uint16Array(514);
  const gradients = new Float64Array(4 * 514 * 2);
  for (let channel = 0; channel < 4; channel++) {
    for (let i = 0; i < 256; i++) {
      lattice[i] = i;
      const x = (random() % 512) - 256;
      const y = (random() % 512) - 256;
      const length = Math.sqrt(x * x + y * y);
      const offset = (channel * 514 + i) * 2;
      gradients[offset] = x / length;
      gradients[offset + 1] = y / length;
    }
  }
  for (let i = 255; i > 0; i--) {
    const j = random() % 256;
    const old = lattice[i] ?? 0;
    lattice[i] = lattice[j] ?? 0;
    lattice[j] = old;
  }
  for (let i = 0; i < 258; i++) {
    lattice[256 + i] = lattice[i] ?? 0;
    for (let c = 0; c < 4; c++) {
      const source = (c * 514 + i) * 2;
      const target = (c * 514 + 256 + i) * 2;
      gradients[target] = gradients[source] ?? 0;
      gradients[target + 1] = gradients[source + 1] ?? 0;
    }
  }
  function noise(
    channel: number,
    x: number,
    y: number,
    width: number,
    height: number,
    originX = 0,
    originY = 0,
  ) {
    const tx = x + 4096,
      ty = y + 4096;
    let bx = Math.trunc(tx),
      by = Math.trunc(ty),
      bx1 = bx + 1,
      by1 = by + 1;
    const rx = tx - bx,
      ry = ty - by;
    if (width >= 0) {
      if (bx >= 4096 + width + Math.trunc(originX)) bx -= width;
      if (bx1 >= 4096 + width + Math.trunc(originX)) bx1 -= width;
      if (by >= 4096 + height + Math.trunc(originY)) by -= height;
      if (by1 >= 4096 + height + Math.trunc(originY)) by1 -= height;
    }
    const dot = (ix: number, iy: number, dx: number, dy: number) => {
      const index = lattice[(lattice[ix & 255] ?? 0) + (iy & 255)] ?? 0;
      const offset = (channel * 514 + index) * 2;
      return dx * (gradients[offset] ?? 0) + dy * (gradients[offset + 1] ?? 0);
    };
    const sx = rx * rx * (3 - 2 * rx),
      sy = ry * ry * (3 - 2 * ry);
    const a = dot(bx, by, rx, ry),
      b = dot(bx1, by, rx - 1, ry);
    const c = dot(bx, by1, rx, ry - 1),
      d = dot(bx1, by1, rx - 1, ry - 1);
    return a + sx * (b - a) + sy * (c + sx * (d - c) - a - sx * (b - a));
  }
  return (
    channel: number,
    x: number,
    y: number,
    fx: number,
    fy: number,
    octaves: number,
    fractal = true,
    tileWidth = 0,
    tileHeight = 0,
    tileX = 0,
    tileY = 0,
  ): number => {
    if (!Number.isInteger(channel) || channel < 0 || channel > 3) throw new RangeError('Channel');
    let px = x,
      py = y,
      frequencyX = fx,
      frequencyY = fy;
    const stitch = tileWidth > 0 && tileHeight > 0;
    if (stitch) {
      frequencyX = stitchFrequency(fx, tileWidth);
      frequencyY = stitchFrequency(fy, tileHeight);
    }
    let width = stitch ? Math.trunc(tileWidth * frequencyX + 0.5) : -1;
    let height = stitch ? Math.trunc(tileHeight * frequencyY + 0.5) : -1;
    let sum = 0,
      ratio = 1;
    px *= frequencyX;
    py *= frequencyY;
    for (let octave = 0; octave < octaves; octave++) {
      const value = noise(
        channel,
        px,
        py,
        width,
        height,
        Math.trunc(tileX * frequencyX) * ratio,
        Math.trunc(tileY * frequencyY) * ratio,
      );
      sum += (fractal ? value : Math.abs(value)) / ratio;
      px *= 2;
      py *= 2;
      ratio *= 2;
      if (stitch) {
        width *= 2;
        height *= 2;
      }
    }
    return fractal ? (sum + 1) / 2 : sum;
  };
}

function stitchFrequency(frequency: number, size: number): number {
  if (frequency === 0) return 0;
  const low = Math.floor(size * frequency) / size;
  const high = Math.ceil(size * frequency) / size;
  return frequency / low < high / frequency ? low : high;
}
