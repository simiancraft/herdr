/**
 * The chart values one system's day is made of, in the shapes a line chart takes. Declared here so
 * that `model/` stays free of the drawing library; the view hands them over as they are.
 */

export interface SeriesPoint {
  readonly x: number;
  /** `null` where nothing is known. */
  readonly y: number | null;
}

export interface SeriesGap {
  readonly from: number;
  readonly to: number;
  readonly label?: string;
}

type SeriesShape = 'circle' | 'square' | 'diamond' | 'triangle-up' | 'triangle-down' | 'ring';

export type SeriesMark = SeriesShape | `${SeriesShape}-hollow`;

export type SeriesDash = 'solid' | 'dashed' | 'dotted' | 'long-dash';
