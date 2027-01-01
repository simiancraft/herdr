/**
 * Where the parts of a planet's own screen stand. Everything follows from the size of the canvas
 * alone, never from what is known of the agent, so that nothing moves when data arrives.
 */

/** What of the first chart shows below the first screen. */
const PEEK_H = 84;
const PAD_WIDE = 24;
const PAD_NARROW = 14;
const NARROW_W = 560;
const COLUMN_GAP = 28;
const PICTURE_MIN = 220;
const FACTS_MIN_W = 320;
const FACTS_MAX_W = 380;
/** From here the facts stand in two columns under the picture. */
const TWO_COLUMNS_W = 580;

export const FACT_GAP = 12;
/** Each part of the facts keeps its height, whatever it has to say. */
export const FACT_H = {
  place: 26,
  name: 32,
  software: 20,
  state: 26,
  message: 132,
  context: 26,
  tokens: 40,
  actions: 32,
  moonsHeading: 20,
  moonRow: 34,
} as const;

/** Two lines of a task. A longer one scrolls in its place. */
const TASK_H = 46;

const ABOUT_H =
  FACT_H.place + FACT_H.name + FACT_H.software + FACT_H.state + FACT_H.message + FACT_GAP * 4;
const NUMBERS_H = FACT_H.context + FACT_H.tokens + FACT_H.actions + FACT_GAP * 2;
/** One column under the picture leaves the planet more room: the state stands beside the software. */
const SHORT_MESSAGE_H = 88;
const SHORT_ABOUT_H = ABOUT_H - FACT_H.state - FACT_GAP - (FACT_H.message - SHORT_MESSAGE_H);
/** Two moons and the edge of a third. */
const MOONS_MIN_H = Math.round(FACT_H.moonsHeading + FACT_H.moonRow * 2.6);

export interface PlanetLayout {
  readonly side: 'beside' | 'below';
  /** The facts in one or two columns. */
  readonly columns: 1 | 2;
  readonly pad: number;
  readonly gap: number;
  /** The first screen; the first chart begins under it. */
  readonly firstHeight: number;
  readonly picture: number;
  readonly factsWidth: number;
  readonly columnWidth: number;
  readonly factsHeight: number;
  readonly messageHeight: number;
  /** The state has a line of its own, or shares that of the software. */
  readonly stateAlone: boolean;
  readonly moonsHeight: number;
  /** Whether the small map has room of its own under the facts. */
  readonly showsMap: boolean;
  readonly sectionWidth: number;
}

/**
 * The place of what the agent does or asks, and of its moons, which begin higher under a short task.
 * A request that waits for an answer is the one thing that takes more room; together they stay as
 * high, so that nothing outside the facts moves.
 */
export function factRooms(
  { columns, messageHeight, moonsHeight }: PlanetLayout,
  waits: boolean,
): { readonly message: number; readonly moons: number } {
  if (waits || columns === 2) return { message: messageHeight, moons: moonsHeight };
  return { message: TASK_H, moons: moonsHeight + messageHeight - TASK_H };
}

/** Where the picture ends, from the top of the page. */
export function pictureEnd({ side, pad, picture, firstHeight }: PlanetLayout): number {
  return side === 'beside' ? (firstHeight + picture) / 2 : pad + picture;
}

/** Puts the facts where the planet comes out larger. */
export function planetLayout(input: {
  readonly width: number;
  readonly height: number;
  readonly mapHeight: number;
}): PlanetLayout {
  const { width, height, mapHeight } = input;
  const pad = width < NARROW_W ? PAD_NARROW : PAD_WIDE;
  const inner = Math.max(1, width - pad * 2);
  const first = Math.max(1, height - PEEK_H);
  const factsWidth = Math.min(FACTS_MAX_W, Math.max(FACTS_MIN_W, Math.round(inner * 0.3)));
  const beside = Math.min(inner - factsWidth - COLUMN_GAP, first - pad * 2);
  const columns = inner >= TWO_COLUMNS_W ? 2 : 1;
  const belowHeight =
    columns === 2
      ? Math.max(ABOUT_H, NUMBERS_H + FACT_GAP + MOONS_MIN_H)
      : SHORT_ABOUT_H + NUMBERS_H + MOONS_MIN_H + FACT_GAP * 2;
  const below = Math.min(inner, first - belowHeight - FACT_GAP - pad * 2);
  if (beside >= below && beside >= PICTURE_MIN) {
    const oneColumn = ABOUT_H + NUMBERS_H + MOONS_MIN_H + FACT_GAP * 2;
    const factsRoom = Math.max(oneColumn, first - pad * 2);
    const showsMap = factsRoom - mapHeight - FACT_GAP >= oneColumn;
    const factsHeight = showsMap ? factsRoom - mapHeight - FACT_GAP : factsRoom;
    return {
      side: 'beside',
      columns: 1,
      pad,
      gap: COLUMN_GAP,
      firstHeight: factsRoom + pad * 2,
      picture: Math.floor(beside),
      factsWidth,
      columnWidth: factsWidth,
      factsHeight,
      messageHeight: FACT_H.message,
      stateAlone: true,
      moonsHeight: factsHeight - ABOUT_H - NUMBERS_H - FACT_GAP * 2,
      showsMap,
      sectionWidth: inner,
    };
  }
  const picture = Math.floor(Math.min(inner, Math.max(PICTURE_MIN, below)));
  return {
    side: 'below',
    columns,
    pad,
    gap: FACT_GAP,
    firstHeight: Math.max(first, picture + FACT_GAP + belowHeight + pad * 2),
    picture,
    factsWidth: inner,
    columnWidth: columns === 2 ? Math.floor((inner - COLUMN_GAP) / 2) : inner,
    factsHeight: belowHeight,
    messageHeight: columns === 2 ? FACT_H.message : SHORT_MESSAGE_H,
    stateAlone: columns === 2,
    moonsHeight: columns === 2 ? belowHeight - NUMBERS_H - FACT_GAP : MOONS_MIN_H,
    showsMap: false,
    sectionWidth: inner,
  };
}
