/** Half a period on either side leaves the visible hemisphere inside one image. */
export function periodicBorder(pixels: Uint8Array, width: number, height: number) {
  const output = new Uint8Array(pixels.length * 2);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width * 2; x++) {
      const source = (y * width + ((x + width / 2) % width)) * 4;
      output.set(pixels.subarray(source, source + 4), (y * width * 2 + x) * 4);
    }
  return output;
}
