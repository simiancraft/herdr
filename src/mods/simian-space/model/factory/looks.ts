/**
 * Pure domain model for a factory's looks (color swatch with fixed non-color mark
 * and dash pattern, plus generated sky preset or copied user picture).
 *
 * Defaults are assigned once in registration order starting from a deterministic
 * hash of the factory id, stored as assigned (distinct from user-chosen) so adding
 * or removing factories never recolors or re-skies an existing factory.
 */

export type FactoryColorId =
  | 'cobalt'
  | 'orchid'
  | 'citron'
  | 'iris'
  | 'glacier'
  | 'cerise'
  | 'chartreuse'
  | 'amethyst'
  | 'periwinkle'
  | 'mauve';

export interface FactoryColorSwatch {
  readonly id: FactoryColorId;
  readonly label: string;
  readonly hex: `#${string}`;
  readonly mark: string;
  readonly dashName: string;
  readonly dash: readonly number[];
}

export interface FactorySkyPreset {
  readonly slot: number;
  readonly label: string;
  readonly detail: string;
}

export type FactoryPictureChoice =
  | { readonly kind: 'sky'; readonly slot: number }
  | { readonly kind: 'file'; readonly file: string };

interface FactoryLookRecord {
  readonly assignedColor: FactoryColorId;
  readonly assignedSky: number;
  readonly chosenColor?: FactoryColorId | undefined;
  readonly chosenColorSky?: number | undefined;
  readonly chosenPicture?: FactoryPictureChoice | undefined;
}

export interface FactoryLooksDoc {
  readonly version: 1;
  readonly entries: ReadonlyMap<string, FactoryLookRecord>;
}

type EffectiveFactoryPicture =
  | { readonly kind: 'sky'; readonly slot: number }
  | { readonly kind: 'file'; readonly file: string; readonly path: string };

export interface ResolvedFactoryLook {
  readonly colorId: FactoryColorId;
  readonly swatch: FactoryColorSwatch;
  readonly hex: `#${string}`;
  readonly mark: string;
  readonly dash: readonly number[];
  readonly picture: EffectiveFactoryPicture;
  readonly assignedColor: FactoryColorId;
  readonly assignedSky: number;
  readonly hasCustomColor: boolean;
  readonly hasCustomPicture: boolean;
  readonly brokenPictureNotice: string | null;
}

/** Tells one factory picture from another; the same for a look that was not chosen. */
export function pictureSignature(look: ResolvedFactoryLook | undefined): string {
  if (!look) return 'auto';
  return look.picture.kind === 'file' ? `file:${look.picture.file}` : `sky:${look.picture.slot}`;
}

const FACTORY_LOOKS_VERSION = 1 as const;
export const FACTORY_SKY_COUNT = 16 as const;
export const FACTORY_LOOKS_DIR = 'data/simian-space/looks';
export const FACTORY_BROKEN_PICTURE_NOTICE =
  'Saved picture could not be read; showing the default sky.';

const OWNED_PICTURE_FILE_RE = /^own-[a-z0-9-]{1,64}-[0-9a-f]{8}\.(?:png|jpg|webp|svg)$/;

/**
 * Ten fixed factory swatches. Excludes amber/orange (attention & decisions),
 * red (errors & dead letters), emerald green (working & done), and cyan (active selection).
 * Every entry pairs its color with a fixed geometric mark and line dash pattern.
 */
const DEFAULT_SWATCH: FactoryColorSwatch = {
  id: 'cobalt',
  label: 'Cobalt',
  hex: '#5b8def',
  mark: '●',
  dashName: 'solid',
  dash: [],
};

export const FACTORY_LOOK_SWATCHES: readonly FactoryColorSwatch[] = [
  DEFAULT_SWATCH,
  {
    id: 'orchid',
    label: 'Orchid',
    hex: '#e07ad6',
    mark: '◆',
    dashName: 'long-dash',
    dash: [8, 3],
  },
  {
    id: 'citron',
    label: 'Citron',
    hex: '#cad959',
    mark: '▲',
    dashName: 'short-dash',
    dash: [4, 3],
  },
  {
    id: 'iris',
    label: 'Iris',
    hex: '#9775fa',
    mark: '■',
    dashName: 'dash-dot',
    dash: [7, 3, 2, 3],
  },
  {
    id: 'glacier',
    label: 'Glacier',
    hex: '#94c4ec',
    mark: '▼',
    dashName: 'dotted',
    dash: [2, 3],
  },
  {
    id: 'cerise',
    label: 'Cerise',
    hex: '#ee6ca3',
    mark: '◉',
    dashName: 'wide-dash',
    dash: [10, 4],
  },
  {
    id: 'chartreuse',
    label: 'Chartreuse',
    hex: '#94d862',
    mark: '◇',
    dashName: 'dash-two-dots',
    dash: [7, 3, 2, 2, 2, 3],
  },
  {
    id: 'amethyst',
    label: 'Amethyst',
    hex: '#c477f5',
    mark: '△',
    dashName: 'dense-dash',
    dash: [5, 2],
  },
  {
    id: 'periwinkle',
    label: 'Periwinkle',
    hex: '#7a89eb',
    mark: '□',
    dashName: 'long-short',
    dash: [9, 3, 4, 3],
  },
  {
    id: 'mauve',
    label: 'Mauve',
    hex: '#e2a3bc',
    mark: '▽',
    dashName: 'sparse-dotted',
    dash: [3, 4],
  },
];

const SKY_PALETTE_NAMES = ['Silicate Blue', 'Warm Copper', 'Verdant Mist', 'Violet Rift'] as const;
const SKY_QUADRANT_NAMES = ['North-West', 'North-East', 'South-West', 'South-East'] as const;

const DEFAULT_SKY_PALETTES: readonly (readonly [0 | 2 | 3, `#${string}`])[] = [
  [0, '#589ce8'],
  [2, '#68cf94'],
  [3, '#c272dc'],
];

const QUADRANT_PREVIEW_CROPS: readonly {
  readonly along: number;
  readonly cross: number;
  readonly zoom: number;
}[] = [
  { along: 230, cross: -75, zoom: 2.08 },
  { along: -220, cross: 85, zoom: 2.68 },
  { along: -140, cross: -135, zoom: 2.36 },
  { along: 195, cross: 120, zoom: 2.94 },
];

export const FACTORY_SKY_PRESETS: readonly FactorySkyPreset[] = Array.from(
  { length: FACTORY_SKY_COUNT },
  (_, slot) => ({
    slot,
    label: `Sky ${slot + 1}`,
    detail: `${SKY_PALETTE_NAMES[slot % 4]} · ${SKY_QUADRANT_NAMES[Math.floor(slot / 4)]}`,
  }),
);

const SWATCH_BY_ID: ReadonlyMap<FactoryColorId, FactoryColorSwatch> = new Map(
  FACTORY_LOOK_SWATCHES.map((swatch) => [swatch.id, swatch]),
);

const SWATCH_BY_HEX: ReadonlyMap<string, FactoryColorSwatch> = new Map(
  FACTORY_LOOK_SWATCHES.map((swatch) => [swatch.hex.toLowerCase(), swatch]),
);

export const EMPTY_FACTORY_LOOKS: FactoryLooksDoc = {
  version: FACTORY_LOOKS_VERSION,
  entries: new Map(),
};

/** Checks whether a filename in `data/simian-space/looks/` was created by this mod. */
export function isOwnedFactoryPictureFile(file: string): boolean {
  return OWNED_PICTURE_FILE_RE.test(file);
}

/** Sanitizes an arbitrary factory id into a safe token for owned picture filenames. */
export function sanitizeFactoryPictureToken(factoryId: string): string {
  const cleaned = factoryId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned.length > 0 ? cleaned : 'factory';
}

/** Look up a swatch by its hex value (`#rrggbb`), returning `null` when not one of the 10 swatches. */
export function swatchForHex(hex: string): FactoryColorSwatch | null {
  return SWATCH_BY_HEX.get(hex.trim().toLowerCase()) ?? null;
}

/** True when `raw` is absent or parses cleanly as a `version: 1` `looks.json` document. */
export function looksReadable(raw: string | null): boolean {
  if (raw === null) return true;
  return parseFactoryLooks(raw) !== null;
}

/** Parses `looks.json`, returning `EMPTY_FACTORY_LOOKS` when absent or damaged. */
export function readFactoryLooks(raw: string | null): FactoryLooksDoc {
  if (raw === null) return EMPTY_FACTORY_LOOKS;
  return parseFactoryLooks(raw) ?? EMPTY_FACTORY_LOOKS;
}

/** Serializes a `FactoryLooksDoc` deterministically for `data/simian-space/looks.json`. */
export function serializeFactoryLooks(doc: FactoryLooksDoc): string {
  const pairs: [string, unknown][] = [];
  for (const [id, entry] of doc.entries) {
    const wire: [string, unknown][] = [
      ['assignedColor', entry.assignedColor],
      ['assignedSky', entry.assignedSky],
    ];
    if (entry.chosenColor !== undefined) {
      wire.push(['chosenColor', entry.chosenColor]);
      if (entry.chosenColorSky !== undefined) {
        wire.push(['chosenColorSky', entry.chosenColorSky]);
      }
    }
    if (entry.chosenPicture !== undefined) {
      wire.push([
        'chosenPicture',
        entry.chosenPicture.kind === 'sky'
          ? { kind: 'sky', slot: entry.chosenPicture.slot }
          : { kind: 'file', file: entry.chosenPicture.file },
      ]);
    }
    pairs.push([id, Object.fromEntries(wire)]);
  }
  return JSON.stringify(
    { version: FACTORY_LOOKS_VERSION, factories: Object.fromEntries(pairs) },
    null,
    2,
  );
}

/**
 * Assigns default color and generated sky in registration order for any factory id
 * not yet recorded in `doc`, preserving every existing factory's assigned defaults.
 */
export function assignFactoryLooks(
  doc: FactoryLooksDoc,
  orderedIds: readonly string[],
): { readonly doc: FactoryLooksDoc; readonly changed: boolean } {
  let nextEntries: Map<string, FactoryLookRecord> | null = null;
  for (const rawId of orderedIds) {
    const id = rawId.trim();
    if (id.length === 0) continue;
    const currentMap = nextEntries ?? doc.entries;
    if (currentMap.has(id)) continue;
    if (nextEntries === null) {
      nextEntries = new Map(doc.entries);
    }
    const usedColors = new Set<FactoryColorId>();
    const usedSkies = new Set<number>();
    for (const [otherId, record] of nextEntries) {
      usedColors.add(record.assignedColor);
      if (record.chosenColor !== undefined) usedColors.add(record.chosenColor);
      usedSkies.add(record.assignedSky);
      usedSkies.add(effectiveDefaultSky(otherId, record));
      if (record.chosenPicture?.kind === 'sky') usedSkies.add(record.chosenPicture.slot);
    }
    const assignedColor = pickFreeColor(id, usedColors);
    const assignedSky = pickPaletteSkyForColor(id, assignedColor, usedSkies);
    nextEntries.set(id, { assignedColor, assignedSky });
  }
  if (nextEntries === null) {
    return { doc, changed: false };
  }
  return {
    doc: { version: FACTORY_LOOKS_VERSION, entries: nextEntries },
    changed: true,
  };
}

/** Sets or clears (`null`) a user-chosen swatch color for one factory without moving any neighbor. */
export function chooseFactoryColor(
  doc: FactoryLooksDoc,
  factoryId: string,
  colorId: FactoryColorId | null,
): FactoryLooksDoc {
  const ensured = assignFactoryLooks(doc, [factoryId]).doc;
  const existing = ensured.entries.get(factoryId);
  if (!existing) return ensured;
  const nextChosen = colorId === null ? undefined : colorId;
  const usedNeighborSkies = new Set<number>();
  for (const [otherId, record] of ensured.entries) {
    if (otherId === factoryId) continue;
    usedNeighborSkies.add(record.assignedSky);
    usedNeighborSkies.add(effectiveDefaultSky(otherId, record));
    if (record.chosenPicture?.kind === 'sky') {
      usedNeighborSkies.add(record.chosenPicture.slot);
    }
  }
  let nextChosenColorSky: number | undefined;
  if (nextChosen !== undefined) {
    const targetPalette = nearestDefaultSkyPalette(nextChosen);
    if (
      existing.assignedSky % 4 === targetPalette &&
      !usedNeighborSkies.has(existing.assignedSky)
    ) {
      nextChosenColorSky = existing.assignedSky;
    } else {
      nextChosenColorSky = pickPaletteSkyForColor(factoryId, nextChosen, usedNeighborSkies);
    }
  }
  if (existing.chosenColor === nextChosen && existing.chosenColorSky === nextChosenColorSky) {
    return ensured;
  }
  const entries = new Map(ensured.entries);
  entries.set(factoryId, {
    assignedColor: existing.assignedColor,
    assignedSky: existing.assignedSky,
    ...(nextChosen !== undefined ? { chosenColor: nextChosen } : {}),
    ...(nextChosenColorSky !== undefined ? { chosenColorSky: nextChosenColorSky } : {}),
    ...(existing.chosenPicture !== undefined ? { chosenPicture: existing.chosenPicture } : {}),
  });
  return { version: FACTORY_LOOKS_VERSION, entries };
}

/** Sets or clears (`null`) a user-chosen picture (generated sky slot or owned picture filename). */
export function chooseFactoryPicture(
  doc: FactoryLooksDoc,
  factoryId: string,
  picture: FactoryPictureChoice | null,
): FactoryLooksDoc {
  const ensured = assignFactoryLooks(doc, [factoryId]).doc;
  const existing = ensured.entries.get(factoryId);
  if (!existing) return ensured;
  if (
    picture !== null &&
    ((picture.kind === 'sky' && !isValidSkySlot(picture.slot)) ||
      (picture.kind === 'file' && !isOwnedFactoryPictureFile(picture.file)))
  ) {
    return ensured;
  }
  const nextChosen = picture === null ? undefined : picture;
  if (samePictureChoice(existing.chosenPicture, nextChosen)) return ensured;
  const entries = new Map(ensured.entries);
  entries.set(factoryId, {
    assignedColor: existing.assignedColor,
    assignedSky: existing.assignedSky,
    ...(existing.chosenColor !== undefined ? { chosenColor: existing.chosenColor } : {}),
    ...(existing.chosenColorSky !== undefined ? { chosenColorSky: existing.chosenColorSky } : {}),
    ...(nextChosen !== undefined ? { chosenPicture: nextChosen } : {}),
  });
  return { version: FACTORY_LOOKS_VERSION, entries };
}

/** Resets both user-chosen color and picture back to the factory's stored assigned defaults. */
export function resetFactoryLookToDefaults(
  doc: FactoryLooksDoc,
  factoryId: string,
): FactoryLooksDoc {
  const existing = doc.entries.get(factoryId);
  if (!existing) return doc;
  if (existing.chosenColor === undefined && existing.chosenPicture === undefined) return doc;
  const entries = new Map(doc.entries);
  entries.set(factoryId, {
    assignedColor: existing.assignedColor,
    assignedSky: existing.assignedSky,
  });
  return { version: FACTORY_LOOKS_VERSION, entries };
}

/**
 * Prunes entries for factories that are neither registered nor restorable by Undo,
 * returning owned picture filenames that are no longer referenced by any kept entry.
 */
export function pruneFactoryLooks(
  doc: FactoryLooksDoc,
  keepIds: ReadonlySet<string>,
): {
  readonly doc: FactoryLooksDoc;
  readonly removedFiles: readonly string[];
  readonly changed: boolean;
} {
  let changed = false;
  const kept = new Map<string, FactoryLookRecord>();
  const candidateFiles: string[] = [];
  for (const [id, record] of doc.entries) {
    if (keepIds.has(id)) {
      kept.set(id, record);
    } else {
      changed = true;
      if (record.chosenPicture?.kind === 'file') {
        candidateFiles.push(record.chosenPicture.file);
      }
    }
  }
  if (!changed) {
    return { doc, removedFiles: [], changed: false };
  }
  const stillReferenced = referencedPictureFiles(kept);
  const removedFiles = Array.from(
    new Set(candidateFiles.filter((f) => isOwnedFactoryPictureFile(f) && !stillReferenced.has(f))),
  );
  return {
    doc: { version: FACTORY_LOOKS_VERSION, entries: kept },
    removedFiles,
    changed: true,
  };
}

/** Lists all owned picture filenames currently referenced by `doc`. */
export function referencedFactoryPictureFiles(doc: FactoryLooksDoc): ReadonlySet<string> {
  return referencedPictureFiles(doc.entries);
}

/**
 * Resolves a factory's effective color swatch, mark, dash, and picture, falling back
 * to its assigned generated sky with a single notice sentence if a saved own picture is broken.
 * `checks` holds null for a file that may be drawn, and the notice for one that may not. A file that
 * is not in it was not read yet, and shows the assigned sky without a notice.
 */
export function resolveFactoryLook(
  doc: FactoryLooksDoc,
  factoryId: string,
  checks?: ReadonlyMap<string, string | null>,
): ResolvedFactoryLook {
  const record = doc.entries.get(factoryId) ??
    assignFactoryLooks(doc, [factoryId]).doc.entries.get(factoryId) ?? {
      assignedColor: DEFAULT_SWATCH.id,
      assignedSky: 0,
    };
  const colorId = record.chosenColor ?? record.assignedColor;
  const swatch = swatchForColorId(colorId);
  const defaultSky = effectiveDefaultSky(factoryId, record);
  let picture: EffectiveFactoryPicture = { kind: 'sky', slot: defaultSky };
  let brokenPictureNotice: string | null = null;
  if (record.chosenPicture !== undefined) {
    if (record.chosenPicture.kind === 'sky') {
      picture = { kind: 'sky', slot: record.chosenPicture.slot };
    } else if (checks && checks.get(record.chosenPicture.file) !== null) {
      brokenPictureNotice = checks.get(record.chosenPicture.file) ?? null;
    } else {
      picture = {
        kind: 'file',
        file: record.chosenPicture.file,
        path: `${FACTORY_LOOKS_DIR}/${record.chosenPicture.file}`,
      };
    }
  }
  return {
    colorId,
    swatch,
    hex: swatch.hex,
    mark: swatch.mark,
    dash: swatch.dash,
    picture,
    assignedColor: record.assignedColor,
    assignedSky: defaultSky,
    hasCustomColor: record.chosenColor !== undefined,
    hasCustomPicture: record.chosenPicture !== undefined,
    brokenPictureNotice,
  };
}

/** Convenience map builder resolving looks in factory order (assigning missing defaults in memory). */
export function resolveFactoryLooksMap(
  doc: FactoryLooksDoc,
  orderedIds: readonly string[],
  checks?: ReadonlyMap<string, string | null>,
): ReadonlyMap<string, ResolvedFactoryLook> {
  const effectiveDoc = assignFactoryLooks(doc, orderedIds).doc;
  const out = new Map<string, ResolvedFactoryLook>();
  for (const id of orderedIds) {
    out.set(id, resolveFactoryLook(effectiveDoc, id, checks));
  }
  return out;
}

/** Euclidean perceptual distance between two `#rrggbb` colors in OKLab space. */
export function oklabDistance(hexA: string, hexB: string): number {
  const [l1, a1, b1] = hexToOklab(hexA);
  const [l2, a2, b2] = hexToOklab(hexB);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * Computes the normalized focal center `(focusX, focusY)` and crop zoom factor
 * of the brightest region of a factory sky asset so card strips and thumbnails
 * frame distinct nebula regions and zoom scales without mutating the SVG `viewBox`.
 */
export function factorySkyPreviewFocus(assetPath: string): {
  readonly focusX: number;
  readonly focusY: number;
  readonly zoom: number;
} {
  const slotMatch = /sky-(?:slot|preview[a-z0-9-]*)-(\d+)\.svg$/.exec(assetPath);
  if (slotMatch !== null) {
    const slot =
      ((Number(slotMatch[1]) % FACTORY_SKY_COUNT) + FACTORY_SKY_COUNT) % FACTORY_SKY_COUNT;
    const palette = slot % 4;
    const quadrant = Math.floor(slot / 4);
    const orientation = (palette + quadrant) % 4;
    const angleDeg = [-28, 29, -66, 68][orientation] ?? 0;
    const rad = (angleDeg * Math.PI) / 180;
    const crop = QUADRANT_PREVIEW_CROPS[quadrant] ?? { along: 180, cross: 0, zoom: 2.35 };
    const baseCx = quadrant % 2 === 0 ? 415 : 1041;
    const baseCy = quadrant < 2 ? 217 : 599;
    const minCx = quadrant % 2 === 0 ? 180 : 796;
    const maxCx = quadrant % 2 === 0 ? 660 : 1276;
    const minCy = quadrant < 2 ? 110 : 461;
    const maxCy = quadrant < 2 ? 355 : 706;
    const rawCx = baseCx + crop.along * Math.cos(rad) - crop.cross * Math.sin(rad);
    const rawCy = baseCy + crop.along * Math.sin(rad) + crop.cross * Math.cos(rad);
    const cx = Math.max(minCx, Math.min(maxCx, rawCx));
    const cy = Math.max(minCy, Math.min(maxCy, rawCy));
    return { focusX: cx / 1456, focusY: cy / 816, zoom: crop.zoom };
  }
  if (assetPath.endsWith('sky-cygnus-base.svg')) {
    return { focusX: 0.72, focusY: 0.34, zoom: 1.65 };
  }
  if (assetPath.endsWith('sky-cinder-base.svg')) {
    return { focusX: 0.42, focusY: 0.46, zoom: 1.65 };
  }
  return { focusX: 0.5, focusY: 0.5, zoom: 1 };
}

/**
 * Picks the largest font size from `sizesDesc` (ordered largest-to-smallest) at which
 * `name` fits within `availableWidthPx`, falling back to the smallest candidate so
 * card titles step down in size before truncation cuts characters.
 */
export function fitFactoryNameFontSize(
  name: string,
  availableWidthPx: number,
  sizesDesc: readonly number[],
): number {
  const fallback = sizesDesc.at(-1) ?? 12;
  if (sizesDesc.length === 0) return fallback;
  const trimmed = name.trim();
  if (trimmed.length === 0) return sizesDesc[0] ?? fallback;
  const widthEm = estimateProportionalWidthEm(trimmed);
  const room = Math.max(0, availableWidthPx);
  for (const size of sizesDesc) {
    if (widthEm * size <= room) {
      return size;
    }
  }
  return fallback;
}

function swatchForColorId(id: FactoryColorId): FactoryColorSwatch {
  return SWATCH_BY_ID.get(id) ?? DEFAULT_SWATCH;
}

function hashFactoryLookSeed(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  }
  return (value ^ (value >>> 16)) >>> 0;
}

function pickFreeColor(factoryId: string, used: ReadonlySet<FactoryColorId>): FactoryColorId {
  const count = FACTORY_LOOK_SWATCHES.length;
  const start = hashFactoryLookSeed(`color:${factoryId}`) % count;
  if (used.size === 0) {
    return FACTORY_LOOK_SWATCHES[start]?.id ?? 'cobalt';
  }
  let bestId: FactoryColorId | null = null;
  let bestMinDistance = -1;
  for (let step = 0; step < count; step += 1) {
    const candidate = FACTORY_LOOK_SWATCHES[(start + step) % count];
    if (candidate === undefined || used.has(candidate.id)) continue;
    let minDistance = Number.POSITIVE_INFINITY;
    for (const usedId of used) {
      const dist = oklabDistance(candidate.hex, swatchForColorId(usedId).hex);
      if (dist < minDistance) minDistance = dist;
    }
    if (minDistance > bestMinDistance + 1e-12) {
      bestMinDistance = minDistance;
      bestId = candidate.id;
    }
  }
  return bestId ?? FACTORY_LOOK_SWATCHES[start]?.id ?? 'cobalt';
}

function srgbChannelToLinear(byteValue: number): number {
  const c = Math.max(0, Math.min(255, byteValue)) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function hexToOklab(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const r = srgbChannelToLinear(Number.parseInt(clean.slice(0, 2), 16) || 0);
  const g = srgbChannelToLinear(Number.parseInt(clean.slice(2, 4), 16) || 0);
  const b = srgbChannelToLinear(Number.parseInt(clean.slice(4, 6), 16) || 0);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function nearestDefaultSkyPalette(colorId: FactoryColorId): 0 | 2 | 3 {
  const hex = swatchForColorId(colorId).hex;
  let bestPalette: 0 | 2 | 3 = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [palette, anchorHex] of DEFAULT_SKY_PALETTES) {
    const dist = oklabDistance(hex, anchorHex);
    if (dist < bestDist) {
      bestDist = dist;
      bestPalette = palette;
    }
  }
  return bestPalette;
}

function pickPaletteSkyForColor(
  factoryId: string,
  colorId: FactoryColorId,
  usedSkies: ReadonlySet<number>,
): number {
  const palette = nearestDefaultSkyPalette(colorId);
  const startQuadrant = hashFactoryLookSeed(`sky:${factoryId}:${palette}`) % 4;
  for (let step = 0; step < 4; step += 1) {
    const quadrant = (startQuadrant + step) % 4;
    const candidate = quadrant * 4 + palette;
    if (!usedSkies.has(candidate)) {
      return candidate;
    }
  }
  return startQuadrant * 4 + palette;
}

function effectiveDefaultSky(factoryId: string, record: FactoryLookRecord): number {
  if (record.chosenColor === undefined) {
    return record.assignedSky;
  }
  if (
    record.chosenColorSky !== undefined &&
    record.chosenColorSky % 4 === nearestDefaultSkyPalette(record.chosenColor)
  ) {
    return record.chosenColorSky;
  }
  return pickPaletteSkyForColor(factoryId, record.chosenColor, new Set());
}

function estimateProportionalWidthEm(text: string): number {
  let total = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === ' ') {
      total += 0.33;
    } else if (code > 0x2e7f) {
      total += 1.05;
    } else if (ch === 'M' || ch === 'W' || ch === '@' || ch === '%' || ch === '&') {
      total += 0.94;
    } else if (ch === 'I') {
      total += 0.36;
    } else if (ch === 'J') {
      total += 0.52;
    } else if (code >= 65 && code <= 90) {
      total += 0.73;
    } else if (ch === 'm' || ch === 'w') {
      total += 0.86;
    } else if (
      ch === 'i' ||
      ch === 'l' ||
      ch === 'j' ||
      ch === '.' ||
      ch === ',' ||
      ch === ':' ||
      ch === ';' ||
      ch === "'" ||
      ch === '!' ||
      ch === '|'
    ) {
      total += 0.32;
    } else if (
      ch === 'f' ||
      ch === 't' ||
      ch === 'r' ||
      ch === '-' ||
      ch === '(' ||
      ch === ')' ||
      ch === '/'
    ) {
      total += 0.43;
    } else {
      total += 0.61;
    }
  }
  return total;
}

function isValidSkySlot(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value < FACTORY_SKY_COUNT
  );
}

function isValidColorId(value: unknown): value is FactoryColorId {
  return typeof value === 'string' && SWATCH_BY_ID.has(value as FactoryColorId);
}

function parsePictureChoice(raw: unknown): FactoryPictureChoice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'sky') {
    return isValidSkySlot(obj.slot) ? { kind: 'sky', slot: obj.slot } : null;
  }
  if (obj.kind === 'file') {
    return typeof obj.file === 'string' && isOwnedFactoryPictureFile(obj.file)
      ? { kind: 'file', file: obj.file }
      : null;
  }
  return null;
}

function parseFactoryLooks(raw: string): FactoryLooksDoc | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const root = parsed as Record<string, unknown>;
    if (root.version !== FACTORY_LOOKS_VERSION) return null;
    if (!root.factories || typeof root.factories !== 'object' || Array.isArray(root.factories)) {
      return null;
    }
    const entries = new Map<string, FactoryLookRecord>();
    for (const [id, item] of Object.entries(root.factories as Record<string, unknown>)) {
      if (id.trim().length === 0 || !item || typeof item !== 'object' || Array.isArray(item)) {
        return null;
      }
      const rec = item as Record<string, unknown>;
      if (!(isValidColorId(rec.assignedColor) && isValidSkySlot(rec.assignedSky))) {
        return null;
      }
      let chosenColor: FactoryColorId | undefined;
      let chosenColorSky: number | undefined;
      if (rec.chosenColor !== undefined) {
        if (!isValidColorId(rec.chosenColor)) return null;
        chosenColor = rec.chosenColor;
        if (rec.chosenColorSky !== undefined) {
          if (!isValidSkySlot(rec.chosenColorSky)) return null;
          chosenColorSky = rec.chosenColorSky;
        }
      }
      let chosenPicture: FactoryPictureChoice | undefined;
      if (rec.chosenPicture !== undefined) {
        const choice = parsePictureChoice(rec.chosenPicture);
        if (choice === null) return null;
        chosenPicture = choice;
      }
      entries.set(id, {
        assignedColor: rec.assignedColor,
        assignedSky: rec.assignedSky,
        ...(chosenColor !== undefined ? { chosenColor } : {}),
        ...(chosenColorSky !== undefined ? { chosenColorSky } : {}),
        ...(chosenPicture !== undefined ? { chosenPicture } : {}),
      });
    }
    return { version: FACTORY_LOOKS_VERSION, entries };
  } catch {
    return null;
  }
}

function samePictureChoice(
  a: FactoryPictureChoice | undefined,
  b: FactoryPictureChoice | undefined,
): boolean {
  if (a === b) return true;
  if (!(a && b) || a.kind !== b.kind) return false;
  if (a.kind === 'sky' && b.kind === 'sky') return a.slot === b.slot;
  if (a.kind === 'file' && b.kind === 'file') return a.file === b.file;
  return false;
}

function referencedPictureFiles(
  entries: ReadonlyMap<string, FactoryLookRecord>,
): ReadonlySet<string> {
  const files = new Set<string>();
  for (const record of entries.values()) {
    if (record.chosenPicture?.kind === 'file') {
      files.add(record.chosenPicture.file);
    }
  }
  return files;
}
