/** Reserve one portrait row and its gutter only when the roster still has room. */
export function agentStripSpace(width: number, height: number): number {
  return width >= 306 && height >= 525 ? 211 : 0;
}
