/** Half a period on either side leaves the visible hemisphere inside one image. */
export function periodicBorder(pixels: Uint8Array, width: number, height: number) {
  const output = new Uint8Array(pixels.length * 2);
  const rowBytes = width * 4;
  const halfBytes = (width / 2) * 4;
  for (let y = 0; y < height; y++) {
    const src = y * rowBytes;
    const dst = y * rowBytes * 2;
    output.set(pixels.subarray(src + halfBytes, src + rowBytes), dst);
    output.set(pixels.subarray(src, src + rowBytes), dst + halfBytes);
    output.set(pixels.subarray(src, src + halfBytes), dst + halfBytes + rowBytes);
  }
  return output;
}
