import type { Backgrounds } from '../model/backgrounds.ts';
import { pictureSignature, type ResolvedFactoryLook } from '../model/factory/looks.ts';

/** Of each kind, with those on the screen. Each one holds its pixels, about 5 MB. */
const KEPT = 8;

/**
 * The skies of the places seen last, and those of the factory cards. The host forgets a picture soon
 * after it leaves the view, and to draw a sky again takes up to 60 MB that the drawing thread keeps.
 * So they stay in the view, unseen.
 */
export class KeptSkies {
  /** The longest unused first, as in `cards`. */
  private places: readonly string[] = [];
  private cards: readonly string[] = [];
  private prefs: Backgrounds | undefined;
  private width = 0;
  private height = 0;
  private looks: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
  private pictures = '';

  /** Forgets every sky when the settings, the window's size, or a factory's picture changed. */
  settle(
    prefs: Backgrounds,
    width: number,
    height: number,
    looks: ReadonlyMap<string, ResolvedFactoryLook> | undefined,
  ): void {
    const pictures = looks === this.looks ? this.pictures : signatures(looks);
    if (
      prefs !== this.prefs ||
      width !== this.width ||
      height !== this.height ||
      pictures !== this.pictures
    )
      this.clear();
    this.prefs = prefs;
    this.width = width;
    this.height = height;
    this.looks = looks;
    this.pictures = pictures;
  }

  /** Notes the skies on the screen, the top one last, and returns the others to keep unseen. */
  besides(place: readonly string[], cards: readonly string[]): readonly string[] {
    this.places = ranked(this.places, place);
    this.cards = ranked(this.cards, cards);
    return [...new Set([...this.places, ...this.cards])].filter(
      (path) => !(place.includes(path) || cards.includes(path)),
    );
  }

  clear(): void {
    this.places = [];
    this.cards = [];
  }
}

/** The shown ones last; of the others only as many as there is room for. */
function ranked(paths: readonly string[], shown: readonly string[]): readonly string[] {
  const now = [...new Set(shown)];
  const others = paths.filter((path) => !now.includes(path));
  const room = Math.max(0, KEPT - now.length);
  return [...others.slice(Math.max(0, others.length - room)), ...now];
}

function signatures(looks: ReadonlyMap<string, ResolvedFactoryLook> | undefined): string {
  let text = '';
  for (const [id, look] of looks ?? []) text += `${id}/${pictureSignature(look)}|`;
  return text;
}
