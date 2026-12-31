/** Reserve one portrait row and its gutter only when the roster still has room. */
export function agentStripSpace(width: number, height: number): number {
  if (width < 202 || height < 525) return 0;
  // Card, carousel controls, and gutter. Narrow cards move the stats below the orbit.
  return width < 306 ? 337 : 295;
}
