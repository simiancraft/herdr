import { describe, expect, test } from 'bun:test';
import { computeSparklineGeometry } from '../../../../src/lib/simian-herdr-ui/behaviors/sparkline-geometry.ts';

describe('sparkline-geometry', () => {
  test('gives the line, the area below it, and the lowest and highest place', () => {
    const spark = computeSparklineGeometry([10, 25, 15, 40], { width: 100, height: 28, pad: 2 });
    expect(spark.points.length).toBe(4);
    expect(spark.areaPolygon.length).toBe(6);
    expect(spark.minIndex).toBe(0);
    expect(spark.maxIndex).toBe(3);
    expect(spark.lastValue).toBe(40);
  });
});
