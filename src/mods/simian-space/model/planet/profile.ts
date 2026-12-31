const size = 896;
const radius = 416;
const center = size / 2;
const warpNormalization = 0.365;

export const pelagosGeometry = Object.freeze({
  size,
  radius,
  center,
  near: center - radius,
  far: center + radius,
  projectionScale: 2 * radius * warpNormalization,
});

export function warpTable(): string {
  return Array.from({ length: 17 }, (_, index) => {
    const z = index / 16;
    const ratio = index === 16 ? 1 : Math.acos(z) / Math.sqrt(1 - z * z);
    return String(Number(((1 - (2 * ratio) / Math.PI) / warpNormalization).toFixed(4))).replace(
      /^0\./,
      '.',
    );
  }).join(' ');
}
