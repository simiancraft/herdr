/** Shared surface phase for every size and weather layer. Changing the period
 * changes angular velocity from this instant without moving the prime meridian.
 */
export class PlanetClock {
  private originMs = 0;
  private originPhase = 0;
  private periodMs = 60_000;

  reset(nowMs: number, periodSec: number, phase = 0): void {
    this.originMs = nowMs;
    this.originPhase = phase;
    this.periodMs = periodSec * 1000;
  }

  setPeriod(nowMs: number, periodSec: number): void {
    if (this.periodMs === periodSec * 1000) return;
    this.originPhase = this.phase(nowMs);
    this.originMs = nowMs;
    this.periodMs = periodSec * 1000;
  }

  /** Sample the latest due frame on the original time grid, skipping missed
   * slots instead of replaying them or accumulating timer rounding errors. */
  sample(nowMs: number, rateHz: number, previousMs: number): number | null {
    if (previousMs < 0) return this.originMs;
    const tick = Math.floor((Math.max(0, nowMs - this.originMs) * rateHz) / 1000);
    const timeMs = this.originMs + (tick * 1000) / rateHz;
    return timeMs > previousMs ? timeMs : null;
  }

  phase(nowMs: number): number {
    return (this.originPhase + Math.max(0, nowMs - this.originMs) / this.periodMs) % 1;
  }
}
