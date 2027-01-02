/** Which stretch of a planet's page comes into view with what the keyboard is on. */

import { SPACE } from '../../../ui/tokens.ts';
import { contextSectionHeight } from './context-section.ts';
import type { PlanetLayout } from './layout.ts';
import { tokensSectionHeight } from './tokens-section.ts';
import { workSectionHeight } from './work-section.ts';

/** The space between two sections, and under the last one. */
export const SECTION_GAP = SPACE.s24;

interface Band {
  readonly top: number;
  readonly height: number;
}

type Place = 'first' | 'context' | 'tokens' | 'work';

/** Each control by the beginning of its id, with the end of its place that it stands at. */
const PLACES: readonly (readonly [id: string, place: Place, at: 'start' | 'end'])[] = [
  ['jump-parent-planet', 'first', 'start'],
  ['planet-gone-back', 'first', 'start'],
  ['planet-zoom', 'first', 'start'],
  ['planet-terminal-', 'first', 'end'],
  ['planet-focus-', 'first', 'end'],
  ['planet-pin-', 'first', 'end'],
  ['moon-request-', 'first', 'end'],
  ['orbit-moon-', 'first', 'end'],
  ['planet-open-data', 'context', 'start'],
  ['planet-context-strip', 'context', 'start'],
  ['planet-context-', 'context', 'end'],
  ['planet-tokens-chart', 'tokens', 'end'],
  ['planet-tokens-', 'tokens', 'start'],
  ['planet-work-', 'work', 'start'],
];

/** Whether a control scrolls with the page; those of the shell and the small map do not. */
export function isOnPage(focusedId: string): boolean {
  return PLACES.some(([id]) => focusedId.startsWith(id));
}

/**
 * The whole first screen or section the control is in, so that its words come along; where that is
 * higher than the view, the end of it with the control. Null for what is not on the page.
 */
export function focusBand(layout: PlanetLayout, view: number, focusedId: string): Band | null {
  const found = PLACES.find(([id]) => focusedId.startsWith(id));
  if (found === undefined) return null;
  const [, place, at] = found;
  const { top, height } = bandOf(layout, place);
  const shown = Math.min(height, view);
  return { top: at === 'start' ? top : top + height - shown, height: shown };
}

function bandOf({ firstHeight, sectionWidth }: PlanetLayout, place: Place): Band {
  if (place === 'first') return { top: 0, height: firstHeight };
  const context = { top: firstHeight, height: contextSectionHeight(sectionWidth) };
  if (place === 'context') return context;
  const tokens = {
    top: context.top + context.height + SECTION_GAP,
    height: tokensSectionHeight(sectionWidth),
  };
  if (place === 'tokens') return tokens;
  return {
    top: tokens.top + tokens.height + SECTION_GAP,
    height: workSectionHeight(sectionWidth),
  };
}
