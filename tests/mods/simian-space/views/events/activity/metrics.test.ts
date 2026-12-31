import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../../../kit-standin.ts';

await installKitStandin();
const { activityMetrics } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/metrics.ts')
>('views/events/activity/metrics.ts');

test('everything fits the page at every width from 360 to 1400 pixels', () => {
  for (let width = 360; width <= 1400; width += 1) {
    const m = activityMetrics(width, 10);
    expect(m.contentWidth + 2 * m.padX).toBeLessThanOrEqual(width);
    expect(m.chartWidth + 2 * m.panelPadX).toBe(m.contentWidth);
    expect(m.tileColumns * m.tileWidth + (m.tileColumns - 1) * m.tileGap).toBeLessThanOrEqual(
      m.contentWidth,
    );
    // The chart needs room for its time axis, whatever stands beside it.
    expect(m.chartWidth - m.headWidth - m.tailWidth).toBeGreaterThan(200);
    expect(m.tailWidth === 0).toBe(width < 700);
    // "at least 999 turns" under a name: 18 characters of 6.2 px, and the head's own margins.
    expect(m.headWidth).toBeGreaterThanOrEqual(130);
    // One pixel less than measured must not wrap the legend into a line it has no height for.
    const legendColumns = Math.ceil(10 / (m.legendHeight / 20));
    expect(legendColumns * m.legendColumnWidth).toBeLessThan(m.chartWidth - 16);
    const columns = Math.floor(m.chartWidth / m.legendColumnWidth);
    expect(columns * m.legendColumnWidth).toBeLessThanOrEqual(m.chartWidth);
    expect((columns * m.legendHeight) / 20).toBeGreaterThanOrEqual(10);
  }
});
