export type RGB = readonly [number, number, number];
export type SeedRole = 'continents' | 'rock' | 'wind' | 'vapor' | 'pressure';
export interface PlanetDefinition {
  readonly name: string;
  /** Internal units, centered in the fixed 896-unit viewport. */
  readonly geometry: { readonly radius: number };
  readonly geology: {
    readonly seed: number;
    readonly seeds?: Partial<Readonly<Record<SeedRole, number>>>;
    /** Relative to the reference's continent scale. */
    readonly continentSize: number;
    readonly ruggedness: number;
    /** Elevation shift, not a promise of a measured ocean area. */
    readonly seaLevel: number;
    /** 41 evenly spaced samples; the coast lies between samples 17 and 18. */
    readonly palette: readonly RGB[];
  };
  readonly atmosphere: { readonly color: RGB; readonly strength: number };
  readonly weather: { readonly cloudCover: number; readonly softness: number };
  /** Direction toward the sun; positive y is down, positive z faces the viewer. */
  readonly lighting: { readonly direction: RGB };
}

export function range(value: number, min: number, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new RangeError(`${name} must be in [${min}, ${max}]`);
  return value;
}

export function color(value: RGB): RGB {
  if (value.length !== 3) throw new RangeError('Expected three color channels');
  return [
    range(value[0], 0, 1, 'Color'),
    range(value[1], 0, 1, 'Color'),
    range(value[2], 0, 1, 'Color'),
  ];
}
