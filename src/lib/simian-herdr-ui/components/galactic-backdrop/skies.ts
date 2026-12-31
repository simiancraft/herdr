/**
 * Pure procedural SVG sky generator reproducing Cygnus Drift and Cinder Veil
 * byte-for-byte from deterministic 32-bit PRNG streams, RGB-encoded emission
 * fields, two-scale turbulence displacement, filament contours, and batched
 * vector star catalogs. Zero host, theme, or filesystem dependencies.
 */

export type SkyName = 'cygnus' | 'cinder';
export type ShootingStarPalette =
  'cinder' | 'cygnus' | 'place-0' | 'place-1' | 'place-2' | 'place-3';
type SkyLayer = 'backdrop-base' | 'stars-all' | 'distant-stars' | 'foreground-stars';

export interface SkyBrightStar {
  readonly x: number;
  readonly y: number;
  readonly normX: number;
  readonly normY: number;
  readonly radius: number;
  readonly brightness: number;
  readonly spectrum: number;
}

export interface SkyOptions {
  readonly seed?: number | undefined;
  readonly prefix?: string | undefined;
  readonly layer?: SkyLayer | undefined;
  readonly renderWidth?: number | undefined;
  readonly renderHeight?: number | undefined;
}

export const SKY_WIDTH = 1456;
export const SKY_HEIGHT = 816;

export const SKY_REFERENCE_HASHES: Readonly<
  Record<SkyName, { readonly bytes: number; readonly sha256: string }>
> = {
  cygnus: {
    bytes: 374429,
    sha256: '4cadab5fde29b16300d72db45a4aad8e41b4df43e61622f9d9b2410a9f6dc85b',
  },
  cinder: {
    bytes: 104053,
    sha256: '0c529a5c66fa7f90adbae9234bc8d0bc9cf3b582c0a81381b75db1dd01930a06',
  },
};

export const SKY_SEED_839_HASHES: Readonly<
  Record<SkyName, { readonly bytes: number; readonly sha256: string }>
> = {
  cygnus: {
    bytes: 373725,
    sha256: 'ce1e7db0850ef8aeb49f136b9883afe7ea388ddb4ffe97cb8d3d1aaee5d39c42',
  },
  cinder: {
    bytes: 103601,
    sha256: 'a4e24b1fcf0fc4b125591cc8e99450684401a21733990ef1ced1ee94b9f8e0cb',
  },
};

type Channel = 'R' | 'G' | 'B' | 'A';
type Stop = readonly [offset: number, opacity: number];
type Cloud = readonly [
  x: number,
  y: number,
  rx: number,
  ry: number,
  degrees: number,
  opacity: number,
];
type Cubic = readonly [
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
];
type Bundle = readonly [...Cubic, spread: number, strength: number, count: number];
type Vein = readonly [...Cubic, spread: number, count: number, alpha: number];

interface Scene {
  readonly id: SkyName;
  readonly title: string;
  readonly desc: string;
  readonly catalog: number;
  readonly seeds: readonly [number, number, number, number];
  readonly haze: readonly Cloud[];
  readonly shock: readonly Cloud[];
  readonly embers: readonly Cloud[];
  readonly dust: readonly Cloud[];
}

const ENVELOPE_STOPS: readonly Stop[] = [
  [0, 1],
  [0.12, 0.93],
  [0.25, 0.78],
  [0.38, 0.58],
  [0.52, 0.35],
  [0.68, 0.15],
  [0.86, 0.032],
  [1, 0],
];

const HOT_STOPS: readonly Stop[] = [
  [0, 1],
  [0.04, 0.78],
  [0.1, 0.42],
  [0.23, 0.2],
  [0.48, 0.056],
  [0.75, 0.014],
  [1, 0],
];

const svgColor = (hexDigits: string): string => `#${hexDigits}`;
const FIELD_CHANNELS: readonly (readonly [string, string])[] = [
  ['haze', svgColor('f00')],
  ['shock', svgColor('0f0')],
  ['embers', svgColor('00f')],
  ['dust', svgColor('000')],
];
const STAR_SPECTRA: readonly string[] = ['a0caff', 'cae2ff', 'fff8f0', '61aaff', 'ffceab'].map(
  svgColor,
);
const STAR_BLOOM: readonly string[] = ['408dff', '75c6ff', 'b9c8ff', '2864ff', 'ff9360'].map(
  svgColor,
);
const COPPER_HOT: readonly string[] = ['ff6954', 'ffc9b9', 'ff7b67', 'ffebe0'].map(svgColor);
const COPPER_WARM: readonly string[] = ['e9a784', 'ffbf9b', 'd8c6ae', 'e4baab'].map(svgColor);
const SVG_BLACK = svgColor('000');
const SVG_WHITE = svgColor('fff');
const SVG_GREEN = svgColor('0f0');

export interface ShootingStarTrajectory {
  readonly index: number;
  readonly suffix: string;
  readonly width: number;
  readonly height: number;
  readonly tailX: number;
  readonly tailY: number;
  readonly headX: number;
  readonly headY: number;
  readonly dxUnit: number;
  readonly dyUnit: number;
}

interface ShootingStarColorSpec {
  readonly core: string;
  readonly inner: string;
  readonly wake: string;
}

const SHOOTING_STAR_COLORS: Readonly<Record<ShootingStarPalette, ShootingStarColorSpec>> = {
  cinder: { core: svgColor('fff4ec'), inner: svgColor('ffc9b9'), wake: svgColor('ff7b67') },
  cygnus: { core: svgColor('f6fbff'), inner: svgColor('cae2ff'), wake: svgColor('61aaff') },
  'place-0': { core: svgColor('f4f9ff'), inner: svgColor('a0caff'), wake: svgColor('408dff') },
  'place-1': { core: svgColor('fff5ee'), inner: svgColor('ffbf9b'), wake: svgColor('e9a784') },
  'place-2': { core: svgColor('f2fffb'), inner: svgColor('96f0dc'), wake: svgColor('46bda5') },
  'place-3': { core: svgColor('fbf5ff'), inner: svgColor('d8b8ff'), wake: svgColor('9a70e8') },
};

/** All color palettes available for shooting-star sprites. */
export const SHOOTING_STAR_PALETTES: readonly ShootingStarPalette[] = [
  'cinder',
  'cygnus',
  'place-0',
  'place-1',
  'place-2',
  'place-3',
];

/**
 * Three pre-baked diagonal entry angles so each shooting-star sprite slides
 * along its exact tail vector without needing CSS rotation or runtime transforms.
 */
export const SHOOTING_STAR_TRAJECTORIES: readonly ShootingStarTrajectory[] = [
  buildTrajectory(0, 'sw0', 180, 96, 172, 11, 18, 80),
  buildTrajectory(1, 'sw1', 168, 124, 156, 8, 18, 108),
  buildTrajectory(2, 'se0', 180, 104, 12, 8, 162, 88),
];

/**
 * Generates a complete standalone procedural SVG XML string for `name`
 * (`'cygnus'` or `'cinder'`) or one of its isolated depth layers.
 */
export function makeSky(name: SkyName, options: SkyOptions = {}): string {
  return prepareSky(name, options.seed).svg(options);
}

/** Share a single catalog across the reference image, both planes, and the glint table. */
export function prepareSky(name: SkyName, seed?: number) {
  const cfg = resolveScene(name, seed);
  const catalog = starCatalog(cfg);
  return {
    brightStars: catalog.brightStars,
    svg(options: Omit<SkyOptions, 'seed'> = {}): string {
      return renderSky(cfg, catalog, options);
    },
  };
}

/** Generates both canonical procedural SVG skies (or both for a variant `seed`). */
export function makeSkies(seed?: number): Record<SkyName, string> {
  const options: SkyOptions = seed === undefined ? {} : { seed };
  return { cygnus: makeSky('cygnus', options), cinder: makeSky('cinder', options) };
}

/** Generates a neutral-white 32x32 radial star-glint sprite SVG with zero filters. */
export function makeGlintSpriteSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="Star glint">
<defs>
<radialGradient id="sky-glint-halo" cx="50%" cy="50%" r="50%">
<stop stop-color="${SVG_WHITE}" offset="0" stop-opacity="1"/>
<stop stop-color="${SVG_WHITE}" offset="0.16" stop-opacity="0.72"/>
<stop stop-color="${SVG_WHITE}" offset="0.42" stop-opacity="0.22"/>
<stop stop-color="${SVG_WHITE}" offset="0.76" stop-opacity="0.04"/>
<stop stop-color="${SVG_WHITE}" offset="1" stop-opacity="0"/>
</radialGradient>
</defs>
<circle cx="16" cy="16" r="15" fill="url(#sky-glint-halo)"/>
<ellipse cx="16" cy="16" rx="13" ry="0.9" fill="${SVG_WHITE}" opacity="0.34"/>
<ellipse cx="16" cy="16" rx="0.9" ry="13" fill="${SVG_WHITE}" opacity="0.34"/>
<circle cx="16" cy="16" r="2.1" fill="${SVG_WHITE}"/>
</svg>
`;
}

/** Total number of star spectral classes emitted by the procedural sky generator. */
export const SKY_SPECTRUM_COUNT = STAR_SPECTRA.length;

/**
 * Generates a 32x32 spectral-tinted radial star-glint sprite SVG using the
 * star's own `STAR_SPECTRA[spectrum]` core tint and `STAR_BLOOM[spectrum]`
 * outer bloom, with zero SVG filters.
 */
export function makeColoredGlintSpriteSvg(spectrum: number): string {
  const idx = Math.max(0, Math.min(STAR_SPECTRA.length - 1, Math.trunc(spectrum)));
  const coreTint = STAR_SPECTRA[idx] ?? SVG_WHITE;
  const bloomTint = STAR_BLOOM[idx] ?? SVG_WHITE;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="Colored star glint">
<defs>
<radialGradient id="sky-glint-s${idx}-halo" cx="50%" cy="50%" r="50%">
<stop stop-color="${SVG_WHITE}" offset="0" stop-opacity="1"/>
<stop stop-color="${coreTint}" offset="0.18" stop-opacity="0.88"/>
<stop stop-color="${bloomTint}" offset="0.46" stop-opacity="0.42"/>
<stop stop-color="${bloomTint}" offset="0.78" stop-opacity="0.1"/>
<stop stop-color="${bloomTint}" offset="1" stop-opacity="0"/>
</radialGradient>
</defs>
<circle cx="16" cy="16" r="15.5" fill="url(#sky-glint-s${idx}-halo)"/>
<ellipse cx="16" cy="16" rx="14" ry="1.05" fill="${coreTint}" opacity="0.48"/>
<ellipse cx="16" cy="16" rx="1.05" ry="14" fill="${coreTint}" opacity="0.48"/>
<circle cx="16" cy="16" r="2.6" fill="${coreTint}" opacity="0.75"/>
<circle cx="16" cy="16" r="1.6" fill="${SVG_WHITE}"/>
</svg>
`;
}

/**
 * Generates a filter-free diagonal shooting-star sprite SVG matched to `palette`
 * and aligned strictly with `SHOOTING_STAR_TRAJECTORIES[trajectoryIndex]`.
 */
export function makeShootingStarSpriteSvg(
  palette: ShootingStarPalette,
  trajectoryIndex: number,
): string {
  const colors = SHOOTING_STAR_COLORS[palette];
  const traj =
    SHOOTING_STAR_TRAJECTORIES[
      ((Math.trunc(trajectoryIndex) % SHOOTING_STAR_TRAJECTORIES.length) +
        SHOOTING_STAR_TRAJECTORIES.length) %
        SHOOTING_STAR_TRAJECTORIES.length
    ] ?? SHOOTING_STAR_TRAJECTORIES[0];
  if (!traj) throw new Error('Missing shooting-star trajectory');

  // Unit perpendicular vector for tapering polygons around the trajectory axis.
  const px = -traj.dyUnit;
  const py = traj.dxUnit;
  const pt = (x: number, y: number): string => `${+x.toFixed(1)},${+y.toFixed(1)}`;
  const wakeHalfHead = 3.2;
  const wakeHalfTail = 0.25;
  const coreHalfHead = 1.25;
  const coreHalfTail = 0.15;

  const wakePoly = [
    pt(traj.headX + px * wakeHalfHead, traj.headY + py * wakeHalfHead),
    pt(traj.tailX + px * wakeHalfTail, traj.tailY + py * wakeHalfTail),
    pt(traj.tailX - px * wakeHalfTail, traj.tailY - py * wakeHalfTail),
    pt(traj.headX - px * wakeHalfHead, traj.headY - py * wakeHalfHead),
  ].join(' ');
  const corePoly = [
    pt(traj.headX + px * coreHalfHead, traj.headY + py * coreHalfHead),
    pt(traj.tailX + px * coreHalfTail, traj.tailY + py * coreHalfTail),
    pt(traj.tailX - px * coreHalfTail, traj.tailY - py * coreHalfTail),
    pt(traj.headX - px * coreHalfHead, traj.headY - py * coreHalfHead),
  ].join(' ');

  const prefix = `sky-meteor-${palette}-${traj.suffix}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${traj.width} ${traj.height}" width="${traj.width}" height="${traj.height}" role="img" aria-label="Shooting star">
<defs>
<linearGradient id="${prefix}-wake" gradientUnits="userSpaceOnUse" x1="${traj.headX}" y1="${traj.headY}" x2="${traj.tailX}" y2="${traj.tailY}">
<stop stop-color="${colors.inner}" offset="0" stop-opacity="0.46"/>
<stop stop-color="${colors.wake}" offset="0.28" stop-opacity="0.22"/>
<stop stop-color="${colors.wake}" offset="0.72" stop-opacity="0.05"/>
<stop stop-color="${colors.wake}" offset="1" stop-opacity="0"/>
</linearGradient>
<linearGradient id="${prefix}-core" gradientUnits="userSpaceOnUse" x1="${traj.headX}" y1="${traj.headY}" x2="${traj.tailX}" y2="${traj.tailY}">
<stop stop-color="${colors.core}" offset="0" stop-opacity="0.98"/>
<stop stop-color="${colors.inner}" offset="0.18" stop-opacity="0.78"/>
<stop stop-color="${colors.wake}" offset="0.58" stop-opacity="0.22"/>
<stop stop-color="${colors.wake}" offset="1" stop-opacity="0"/>
</linearGradient>
<radialGradient id="${prefix}-coma" cx="50%" cy="50%" r="50%">
<stop stop-color="${colors.core}" offset="0" stop-opacity="1"/>
<stop stop-color="${colors.inner}" offset="0.24" stop-opacity="0.72"/>
<stop stop-color="${colors.wake}" offset="0.58" stop-opacity="0.22"/>
<stop stop-color="${colors.wake}" offset="1" stop-opacity="0"/>
</radialGradient>
</defs>
<polygon points="${wakePoly}" fill="url(#${prefix}-wake)"/>
<polygon points="${corePoly}" fill="url(#${prefix}-core)"/>
<circle cx="${traj.headX}" cy="${traj.headY}" r="10.5" fill="url(#${prefix}-coma)"/>
<ellipse cx="${traj.headX}" cy="${traj.headY}" rx="6.5" ry="0.65" fill="${colors.core}" opacity="0.44"/>
<ellipse cx="${traj.headX}" cy="${traj.headY}" rx="0.65" ry="6.5" fill="${colors.core}" opacity="0.44"/>
<circle cx="${traj.headX}" cy="${traj.headY}" r="1.8" fill="${colors.core}"/>
</svg>
`;
}

let starCatalogCallCount = 0;

/** Returns how many times the procedural star catalog generator has run in this process. */
export function getStarCatalogCallCount(): number {
  return starCatalogCallCount;
}

const DEFAULT_BRIGHT_STARS_CACHE = new Map<SkyName, readonly SkyBrightStar[]>();

/**
 * Extracts the deterministic free foreground bright stars generated for `name`
 * (and optional `seed`) so localized star glints sit directly on real stars at
 * any viewport size.
 */
export function extractSkyBrightStars(name: SkyName, seed?: number): readonly SkyBrightStar[] {
  if (seed === undefined) {
    const cached = DEFAULT_BRIGHT_STARS_CACHE.get(name);
    if (cached !== undefined) return cached;
    const stars = starCatalog(resolveScene(name)).brightStars;
    DEFAULT_BRIGHT_STARS_CACHE.set(name, stars);
    return stars;
  }
  return starCatalog(resolveScene(name, seed)).brightStars;
}

/** Returns human-readable metadata for a sky preset without generating full XML. */
export function describeSkyPreset(name: SkyName): {
  readonly id: SkyName;
  readonly title: string;
  readonly desc: string;
  readonly defaultCatalogSeed: number;
  readonly hasShockFronts: boolean;
  readonly layerCount: number;
} {
  const cfg = name === 'cygnus' ? BLUE_SCENE : CINDER_SCENE;
  return {
    id: cfg.id,
    title: cfg.title,
    desc: cfg.desc,
    defaultCatalogSeed: cfg.catalog,
    hasShockFronts: name === 'cinder',
    layerCount: 3,
  };
}

export interface PlaceSkyRecipe {
  readonly kind: 'machine' | 'system' | 'factory';
  readonly seed: number;
  readonly palette: number;
  readonly orientation: number;
  readonly quadrant: number;
  readonly density: number;
  readonly offset: boolean;
}

/** A half-resolution gas plane behind the shared, full-resolution Cinder stars. */
export function makePlaceGas(recipe: PlaceSkyRecipe): string {
  const cfg = resolveScene('cygnus', recipe.seed);
  const rng = randomSource(cfg.catalog);
  const x =
    (recipe.quadrant % 2 === 0 ? 415 : 1041) + (recipe.offset ? (recipe.seed % 301) - 150 : 0);
  const y =
    (recipe.quadrant < 2 ? 217 : 599) + (recipe.offset ? ((recipe.seed >>> 16) % 201) - 100 : 0);
  const angle = [-28, 29, -66, 68][recipe.orientation] ?? 0;
  const factory = recipe.kind === 'factory';
  const system = recipe.kind === 'system';
  const haze: Cloud[] = [[x, y, system ? 620 : 935, system ? 320 : 445, 0, 0.45]];
  const shock: Cloud[] = [];
  const dust: Cloud[] = [];
  const embers: Cloud[] = [];
  const rad = (angle * Math.PI) / 180;
  for (let i = 0; i < 20; i++) {
    const u = i / 19;
    const along = factory ? 435 * Math.cos(u * Math.PI * 2) : (u - 0.5) * 1630;
    const cross = factory
      ? 215 * Math.sin(u * Math.PI * 2)
      : Math.sin(u * Math.PI * (system ? 3 : 2)) * 86;
    const px = Math.round(x + along * Math.cos(rad) - cross * Math.sin(rad));
    const py = Math.round(y + along * Math.sin(rad) + cross * Math.cos(rad));
    const tilt = factory ? angle + Math.round(180 * u * 2) + 90 : angle;
    haze.push([px, py, 190 + Math.floor(195 * rng()), 100 + Math.floor(130 * rng()), tilt, 0.21]);
    shock.push([px, py, 155 + Math.floor(120 * rng()), 33 + Math.floor(63 * rng()), tilt, 0.23]);
    dust.push([px + 24, py + 31, 218, 25 + Math.floor(37 * rng()), tilt, 0.63]);
    if (i % 4 === 0) embers.push([px, py, 109, 34, tilt, 0.28]);
  }
  const defs = FIELD_CHANNELS.map(([id, color]) => gradient(id, color, ENVELOPE_STOPS)).join('');
  const field =
    clouds('silicate', 'haze', haze) +
    clouds('ionization', 'shock', shock) +
    clouds('hot-dust', 'embers', embers) +
    clouds('extinction', 'dust', dust);
  const points: string[] = [];
  for (let i = 0; i < recipe.density; i++)
    points.push(`M${Math.floor(rng() * SKY_WIDTH)} ${Math.floor(rng() * SKY_HEIGHT)}h.2`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SKY_WIDTH} ${SKY_HEIGHT}" width="728" height="408">
 <defs>${defs}${gasFilter(cfg, recipe.palette)}</defs>
 <rect width="100%" height="100%" fill="${svgColor('030712')}"/>
 <g opacity=".51" filter="url(#gas)"><rect x="-128" y="-128" width="1712" height="1072" fill="${SVG_BLACK}"/>${field}</g>
 <path d="${points.join('')}" fill="none" stroke="${svgColor('b5ccff')}" stroke-width="1.3" stroke-linecap="round" opacity=".34"/>
 </svg>`;
}

function buildTrajectory(
  index: number,
  suffix: string,
  width: number,
  height: number,
  tailX: number,
  tailY: number,
  headX: number,
  headY: number,
): ShootingStarTrajectory {
  const dx = headX - tailX;
  const dy = headY - tailY;
  const len = Math.hypot(dx, dy) || 1;
  return {
    index,
    suffix,
    width,
    height,
    tailX,
    tailY,
    headX,
    headY,
    dxUnit: +(dx / len).toFixed(4),
    dyUnit: +(dy / len).toFixed(4),
  };
}

function renderSky(
  cfg: Scene,
  catalog: ReturnType<typeof starCatalog>,
  options: Omit<SkyOptions, 'seed'>,
): string {
  const name = cfg.id;
  const prefix = options.prefix ?? name;
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix)) {
    throw new TypeError('Invalid SVG prefix');
  }

  const dim = name === 'cinder';
  const defs = FIELD_CHANNELS.map(([id, color]) => gradient(id, color, ENVELOPE_STOPS)).join('\n');
  const veil = [
    clouds('silicate', 'haze', cfg.haze),
    clouds('ionization', 'shock', cfg.shock),
    clouds('hot-dust', 'embers', cfg.embers),
    clouds('extinction', 'dust', cfg.dust),
  ].join('\n');

  const gasLayer = `<g id="interstellar-medium" filter="url(#gas)" style="isolation:isolate">
<rect x="-128" y="-128" width="1712" height="1072" fill="${SVG_BLACK}"/>
${veil}
${veins(cfg)}
</g>`;
  const shockLayer = dim ? strands() : '';
  const layers: Record<SkyLayer, string> = {
    'backdrop-base': dim ? `${gasLayer}\n${shockLayer}` : gasLayer,
    'stars-all': catalog['stars-all'],
    'distant-stars': catalog['distant-stars'],
    'foreground-stars': catalog['foreground-stars'],
  };

  const layer = options.layer;
  if (layer !== undefined && !(Object.hasOwn(layers, layer) && layers[layer])) {
    throw new RangeError(`No ${layer} layer in ${name}`);
  }

  const body =
    layer === undefined
      ? [gasLayer, shockLayer, catalog['distant-stars'], catalog['foreground-stars']].join('\n')
      : layers[layer];
  const outW = options.renderWidth ?? SKY_WIDTH;
  const outH = options.renderHeight ?? SKY_HEIGHT;
  const isDistantOnly = layer === 'distant-stars';
  const isStarBandOnly =
    layer === 'stars-all' || layer === 'distant-stars' || layer === 'foreground-stars';

  const defsBlock = isDistantOnly
    ? ''
    : isStarBandOnly
      ? STAR_BLOOM.map((col, i) => gradient(`flare${i}`, col, HOT_STOPS)).join('\n')
      : `${defs}
${STAR_BLOOM.map((col, i) => gradient(`flare${i}`, col, HOT_STOPS)).join('\n')}
${gasFilter(cfg)}
${dim ? strandsFilter() : ''}`;

  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SKY_WIDTH} ${SKY_HEIGHT}" width="${outW}" height="${outH}" role="img" aria-labelledby="title desc">
<title id="title">${cfg.title}</title>
<desc id="desc">${cfg.desc}</desc>
<defs>
${defsBlock}
</defs>
${body}
</svg>\n`;

  return xml
    .replaceAll('id="', `id="${prefix}-`)
    .replaceAll('url(#', `url(#${prefix}-`)
    .replace('aria-labelledby="title desc"', `aria-labelledby="${prefix}-title ${prefix}-desc"`);
}

function fmt2(n: number): number {
  return +n.toFixed(2);
}

function group(id: string, data: string, attr = ''): string {
  return `<g id="${id}"${attr}>\n${data}\n</g>`;
}

function randomSource(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gradient(id: string, color: string, stops: readonly Stop[]): string {
  const tags = stops.map(
    ([at, alpha]) => `<stop stop-color="${color}" offset="${at}" stop-opacity="${alpha}"/>`,
  );
  return `<radialGradient id="${id}">${tags.join('')}</radialGradient>`;
}

function clouds(id: string, name: string, ellipses: readonly Cloud[]): string {
  return group(
    id,
    ellipses
      .map(
        ([x, y, rx, ry, deg, a]) =>
          `<ellipse rx="${rx}" ry="${ry}" transform="translate(${x} ${y}) rotate(${deg})" opacity="${a}"/>`,
      )
      .join('\n'),
    ` fill="url(#${name})"` +
      (name === 'shock' || name === 'embers' ? ' style="mix-blend-mode:screen"' : ''),
  );
}

function matrix(input: string, name: string, rgb: readonly [string, string, string]): string {
  return `<feColorMatrix in="${input}" result="${name}" values="${rgb.join('  ')}  0 0 0 0 1"/>`;
}

function gray(input: string, name: string, row: string): string {
  return matrix(input, name, [row, row, row]);
}

function mix(
  name: string,
  a: string,
  b: string,
  k1: number,
  k2: number,
  k3: number,
  k4: number,
): string {
  return `<feComposite in="${a}" in2="${b}" operator="arithmetic" k1="${k1}" k2="${k2}" k3="${k3}" k4="${k4}" result="${name}"/>`;
}

function distort(
  name: string,
  src: string,
  field: string,
  amount: number,
  x: Channel = 'R',
  y: Channel = 'G',
): string {
  return `<feDisplacementMap in="${src}" in2="${field}" scale="${amount}" xChannelSelector="${x}" yChannelSelector="${y}" result="${name}"/>`;
}

function noise(name: string, frequency: string, octaves: number, seed: number): string {
  return `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}" result="${name}"/>`;
}

const PLACE_COLORS: readonly (readonly [string, string, string])[] = [
  ['.13 .19 .36 0 .005', '.39 .59 .49 0 .01', '.72 .94 .27 0 .02'],
  ['.76 .88 .47 0 .02', '.36 .44 .18 0 .008', '.16 .23 .14 0 .005'],
  ['.12 .17 .23 0 .006', '.64 .79 .48 0 .02', '.49 .62 .37 0 .012'],
  ['.53 .84 .44 0 .012', '.22 .28 .22 0 .006', '.63 .79 .54 0 .016'],
];

function gasFilter(cfg: Scene, palette?: number): string {
  const s = cfg.seeds;
  const dim = cfg.id === 'cinder';
  const colors: readonly [string, string, string] = dim
    ? ['.19 .73 .49 0 .001', '.296 .382 .399 0 .003', '.396 .307 .32 0 .005']
    : ['.267 .36 .55 0 .011', '.413 .52 .332 0 .018', '.665 .77 .16 0 .033'];
  return `<filter id="gas" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"
    x="-128" y="-128" width="1712" height="1072">
  <!-- Warp the painted envelopes at two spatial scales. -->
  ${noise('flow', '.0045 .0056', 6, s[0])}
  ${noise('detail', '.033 .041', 5, s[1])}
  ${distort('cloudBank', 'SourceGraphic', 'flow', 104)}
  ${distort('puffs', 'cloudBank', 'detail', dim ? 9 : 12)}
  <feComposite in="puffs" in2="SourceGraphic" operator="over" result="folds"/>
  <!-- Use independent channels for extinction and fine structure. -->
  ${mix('clouds', 'flow', 'detail', 0, 0.69, 0.31, 0)}
  ${gray('clouds', 'transmission', '0 0 0 1.34 .075')}
  ${noise('eddies', '.134 .119', 3, s[2])}
  ${mix('mottling', 'detail', 'eddies', 0, 0.65, 0.35, 0)}
  ${gray('mottling', 'smallScale', dim ? '0 0 0 .53 .566' : '0 0 0 1.04 .25')}
  ${mix('litClouds', 'folds', 'transmission', 0.9, 0.1, 0, 0)}
  ${mix('diffuse', 'litClouds', 'smallScale', 0.86, 0.14, 0, 0)}
  <!-- Narrow contours inside the flow give the dust a filamentary edge. -->
  ${distort('curl', 'flow', 'detail', 32, 'B', 'A')}
  ${mix('contours', 'curl', 'detail', 0, 0.81, 0.19, 0)}
  ${gray('contours', 'bands', '0 0 2.6 0 -.8')}
  <feComponentTransfer in="bands" result="fine">
    <feFuncR type="table" tableValues="0 .03 .08 .16 .4 .15 .1 .11 .22 .45 1 .38 .18 .12 .1 .13 .22 .14 .09 .04 0"/>
    <feFuncG type="table" tableValues="0 .03 .08 .16 .4 .15 .1 .11 .22 .45 1 .38 .18 .12 .1 .13 .22 .14 .09 .04 0"/>
    <feFuncB type="table" tableValues="0 .03 .08 .16 .4 .15 .1 .11 .22 .45 1 .38 .18 .12 .1 .13 .22 .14 .09 .04 0"/>
  </feComponentTransfer>
  ${mix('gasLight', 'diffuse', 'fine', dim ? 0.29 : 0.6, dim ? 0.98 : 0.9, 0, 0)}
  ${matrix('gasLight', 'color', palette === undefined ? colors : (PLACE_COLORS[palette] ?? colors))}
  <!-- Unresolved background stars, brighter along the dense star clouds. -->
  ${noise('grains', '.61 .73', 2, s[3])}
  ${matrix('grains', 'pinholes', ['0 0 0 3.6 -2.58', '0 0 0 4 -2.84', '0 0 0 4.4 -3.09'])}
  ${gray('litClouds', 'weight', dim ? '.09 .09 .09 0 .01' : '1.32 .91 .6 0 .082')}
  ${mix('points', 'pinholes', 'weight', 1, 0, 0, 0)}
  <feBlend in="color" in2="points" mode="screen"/>
</filter>`;
}

function starCatalog(cfg: Scene): {
  readonly 'distant-stars': string;
  readonly 'foreground-stars': string;
  readonly 'stars-all': string;
  readonly brightStars: readonly SkyBrightStar[];
} {
  starCatalogCallCount += 1;
  const rng = randomSource(cfg.catalog);
  const dense = cfg.id === 'cygnus';
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const pools = new Map<number, string[]>();
  const loc = (n: number) => +n.toFixed(1);
  const main: string[] = [];
  const brightStars: SkyBrightStar[] = [];

  const pushToPool = (target: Map<number, string[]>, key: number, cmd: string): void => {
    let pool = target.get(key);
    if (!pool) {
      pool = [];
      target.set(key, pool);
    }
    pool.push(cmd);
  };

  const levels: readonly (readonly [number, number])[] = dense
    ? [
        [0.64, 0.46],
        [0.81, 0.55],
        [1.04, 0.7],
        [1.14, 0.78],
        [1.4, 0.87],
        [1.8, 0.97],
      ]
    : [
        [0.7, 0.32],
        [0.92, 0.42],
        [1.18, 0.51],
        [1.32, 0.6],
        [1.53, 0.73],
        [2, 0.86],
      ];

  function star(x: number, y: number, tier: number, col: number): void {
    if (x < 0 || y < 0 || x > SKY_WIDTH || y > SKY_HEIGHT) return;
    // Use the upper two tiers of the sparse field without consuming extra random draws.
    const level = levels[tier];
    if (!dense && tier >= 4 && level) {
      const sx = loc(x);
      const sy = loc(y);
      brightStars.push({
        x: sx,
        y: sy,
        normX: sx / SKY_WIDTH,
        normY: sy / SKY_HEIGHT,
        radius: level[0] / 2,
        brightness: level[1],
        spectrum: col,
      });
    }
    const key = tier * 10 + col;
    const cmd = `M${loc(x)} ${loc(y)}h.03`;
    pushToPool(pools, key, cmd);
  }

  const temperature = (): number => {
    const t = rng();
    return t < 0.39 ? 0 : t < 0.72 ? 1 : t < 0.879 ? 2 : t < 0.963 ? 3 : 4;
  };
  const flux = (): number => {
    const t = rng();
    return t < 0.33 ? 0 : t < 0.591 ? 1 : t < 0.829 ? 2 : t < 0.926 ? 3 : t < 0.981 ? 4 : 5;
  };
  const scatter = (count: number, sample: () => readonly [number, number]): void => {
    for (let i = 0; i < count; i += 1) {
      const [x, y] = sample();
      star(x, y, flux(), temperature());
    }
  };

  scatter(dense ? 6500 : 930, () => [rng() * SKY_WIDTH, rng() * SKY_HEIGHT]);
  if (dense) {
    scatter(5900, () => [rng() * SKY_WIDTH, normal() * 139 + 88]);
    scatter(3900, () => [1090 + normal() * 242, 210 + normal() * 125]);
    scatter(2400, () => [991 + normal() * 256, 548 + normal() * 197]);
    scatter(1800, () => [371 + normal() * 190, 611 + normal() * 134]);
    for (let i = 0; i < 42; i += 1) {
      const mx = rng() * SKY_WIDTH;
      const my = rng() * SKY_HEIGHT;
      const sigma = 6 + 44 * rng();
      scatter(15 + 50 * rng(), () => [mx + normal() * sigma, my + normal() * sigma * 0.81]);
    }
  } else {
    scatter(390, () => [1105 + normal() * 275, 320 + normal() * 223]);
    scatter(260, () => [380 + normal() * 230, 589 + normal() * 180]);
  }

  const formatPools = (source: Map<number, string[]>): string =>
    Array.from(source)
      .sort(([a], [b]) => a - b)
      .map(([key, stars]) => {
        const level = levels[Math.floor(key / 10)] ?? [1, 0.5];
        const [diameter, opacity] = level;
        const path: string[] = [];
        for (let j = 0; j < stars.length; j += 75) path.push(stars.slice(j, j + 75).join(''));
        return `<path stroke="${STAR_SPECTRA[key % 10]}" opacity="${opacity}" stroke-width="${diameter}" d="${path.join('\n')}"/>`;
      })
      .join('\n');

  const paths = formatPools(pools);

  function beacon(
    x: number,
    y: number,
    r: number,
    col: number,
    brightness = 1,
    recordGlintCandidate = false,
  ): void {
    const tint = STAR_SPECTRA[col];
    const radius = fmt2(r * (6 + rng() * 4));
    const sx = loc(x);
    const sy = loc(y);
    main.push(
      `<g transform="translate(${sx} ${sy})" opacity="${fmt2(brightness)}"><circle r="${radius}" fill="url(#flare${col})"/><circle r="${fmt2(r * 1.6)}" opacity=".18" fill="${tint}"/><circle r="${fmt2(r)}" fill="${tint}"/><circle r="${fmt2(r * 0.64)}" fill="${SVG_WHITE}"/></g>`,
    );
    if (recordGlintCandidate) {
      brightStars.push({
        x: sx,
        y: sy,
        normX: sx / SKY_WIDTH,
        normY: sy / SKY_HEIGHT,
        radius: fmt2(r),
        brightness: fmt2(brightness),
        spectrum: col,
      });
    }
  }

  for (let i = 0; i < (dense ? 145 : 55); i += 1) {
    const x = rng() * SKY_WIDTH;
    const y = rng() * SKY_HEIGHT;
    beacon(
      x,
      y,
      (0.53 + 0.81 * rng() ** 2) * (dense ? 1 : 1.04),
      temperature(),
      dense ? 0.65 + 0.35 * rng() : 0.38 + 0.37 * rng(),
      true,
    );
  }

  if (dense) {
    for (const [x, y, r, c] of CYGNUS_ANCHORS) beacon(x, y, r, c);
  } else {
    main.push(
      '<g transform="translate(508 492)"><ellipse rx="46" ry="25" transform="rotate(-39)" fill="url(#flare2)" opacity=".62"/><circle r="19" fill="url(#flare4)" opacity=".75"/><circle r="7" fill="url(#flare1)"/></g>',
    );
    beacon(508, 492, 1.75, 2, 0.95);
    beacon(514, 487, 1.15, 0, 0.8);
    beacon(504, 502, 0.9, 4, 0.73);
    beacon(1067, 169, 1.5, 4, 0.67);
    beacon(480, 385, 0.86, 0, 0.67);
    beacon(420, 730, 1.03, 0, 0.71);
    beacon(1180, 264, 1.2, 4, 0.74);
  }

  const distantGroup = group('distant-stars', paths, ' stroke-linecap="round" fill="none"');
  const foregroundGroup = group(
    'foreground-stars',
    main.join('\n'),
    ' style="mix-blend-mode:screen"',
  );

  return {
    'distant-stars': distantGroup,
    'foreground-stars': foregroundGroup,
    'stars-all': group('stars-all', `${distantGroup}\n${foregroundGroup}`),
    brightStars,
  };
}

function strandsFilter(): string {
  return `<filter id="tangle" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"
    x="610" y="-80" width="940" height="976">
  ${noise('wind', '.0075 .009', 5, 159)}
  ${noise('knots', '.054 .044', 5, 302)}
  ${distort('threads', 'SourceGraphic', 'wind', 116)}
  ${distort('lace', 'threads', 'knots', 35)}
  <feColorMatrix in="knots" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 3.8 0 -1.17" result="fractures"/>
  <feComposite in="lace" in2="fractures" operator="in" result="dusty"/>
  <feColorMatrix in="dusty" values="1 0 0 0 0  0 .83 0 0 0  0 0 .87 0 0  0 0 0 2.45 0" result="shine"/>
  <feGaussianBlur in="shine" stdDeviation="1.85" result="aura"/>
  <feBlend in="shine" in2="aura" mode="screen"/>
</filter>`;
}

function strands(): string {
  const rng = randomSource(19061);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const lines: string[] = [];
  for (const [x, y, a, b, c, d, u, v, spread, strength, count] of CINDER_STRAND_BONES) {
    for (let i = 0; i < count; i += 1) {
      const j = (n: number, amount = 1) => Math.round(n + spread * normal() * amount);
      const pts = [
        j(x, 1.4),
        j(y, 1.4),
        j(a, 1.75),
        j(b, 1.75),
        j(c, 1.35),
        j(d, 1.35),
        j(u),
        j(v),
      ];
      const palette = spread < 10 ? COPPER_HOT : COPPER_WARM;
      const color = palette[i % 4];
      lines.push(
        `<path stroke="${color}" stroke-width="${fmt2(0.29 + 1.05 * rng() ** 3)}" opacity="${fmt2(strength * (0.42 + rng()))}" d="M${pts[0]} ${pts[1]}C${pts.slice(2).join(' ')}"/>`,
      );
    }
  }
  return group(
    'shock-fronts',
    lines.join('\n'),
    ' filter="url(#tangle)" fill="none" style="mix-blend-mode:screen"',
  );
}

function veins(cfg: Scene): string {
  const dim = cfg.id === 'cinder';
  const rand = randomSource(dim ? 3751 : 7419);
  const sets = dim ? CINDER_VEINS : CYGNUS_VEINS;
  const strokes: string[] = [];
  for (const [x, y, a, b, c, d, u, v, w, n, alpha] of sets) {
    for (let i = 0; i < n; i += 1) {
      const offset = (t: number) => Math.round(t + (rand() + rand() - 1) * w * 2);
      const p = [x, y, a, b, c, d, u, v].map(offset);
      strokes.push(
        `<path stroke-width="${fmt2(0.55 + rand() ** 2 * 3)}" opacity="${fmt2(alpha * (0.36 + rand()))}" d="M${p[0]} ${p[1]}C${p.slice(2).join(' ')}"/>`,
      );
    }
  }

  const rift = dim ? [] : CYGNUS_RIFTS;
  const dust: string[] = [];
  for (const [x, y, a, b, c, d, u, v, w, n, alpha] of rift) {
    for (let i = 0; i < n; i += 1) {
      const offset = (t: number) => Math.round(t + (rand() + rand() - 1) * w * 2);
      const p = [x, y, a, b, c, d, u, v].map(offset);
      dust.push(
        `<path stroke-width="${fmt2(0.45 + rand() ** 3 * 4)}" opacity="${fmt2(alpha * (0.6 + rand()))}" d="M${p[0]} ${p[1]}C${p.slice(2).join(' ')}"/>`,
      );
    }
  }

  return (
    group(
      'gas-veins',
      strokes.join('\n'),
      ` fill="none" stroke="${SVG_GREEN}" style="mix-blend-mode:screen"`,
    ) +
    (dust.length
      ? `\n${group('dust-lanes', dust.join('\n'), ` fill="none" stroke="${SVG_BLACK}"`)}`
      : '')
  );
}

function resolveScene(name: SkyName, seed?: number): Scene {
  if (name !== 'cygnus' && name !== 'cinder') throw new TypeError('Invalid sky');
  const base = name === 'cygnus' ? BLUE_SCENE : CINDER_SCENE;
  if (seed === undefined) return base;
  if (!Number.isSafeInteger(seed)) throw new TypeError('Expected a safe integer seed');
  const next = randomSource(seed ^ base.catalog);
  const catalog = Math.floor(next() * 0x7fffffff);
  const draw = () => 1 + Math.floor(next() * 65534);
  return { ...base, catalog, seeds: [draw(), draw(), draw(), draw()] };
}

const BLUE_SCENE: Scene = {
  id: 'cygnus',
  title: 'Cygnus Drift',
  desc: 'An oblique river of cold starlight, split by dark clouds and a small amber core.',
  catalog: 19782,
  seeds: [116, 74, 419, 209],
  haze: [
    [977, 63, 1060, 520, -6, 0.25],
    [876, 372, 491, 262, 15, 0.06],
    [544, 466, 317, 143, -21, 0.11],
    [331, 577, 188, 120, -50, 0.13],
    [676, 488, 839, 494, -23, 0.11],
    [1262, 351, 347, 466, 25, 0.131],
    [226, 660, 427, 442, 40, 0.111],
    [1210, 177, 614, 476, -12, 0.2],
    [1021, 261, 564, 207, -9, 0.48],
    [1303, 180, 455, 165, -27, 0.27],
    [1092, 268, 286, 105, -12, 0.37],
    [1057, 271, 176, 54, -11, 0.47],
    [849, 263, 294, 125, 19, 0.31],
    [845, 311, 195, 74, -20, 0.32],
    [1189, 314, 320, 163, 33, 0.26],
    [1192, 400, 220, 126, 26, 0.28],
    [1411, 364, 410, 245, 5, 0.22],
    [1222, 490, 546, 197, -41, 0.21],
    [1100, 585, 369, 140, -52, 0.18],
    [1000, 434, 383, 100, -61, 0.13],
    [741, 205, 165, 83, 14, 0.21],
    [704, 243, 221, 80, 58, 0.11],
    [393, 95, 455, 138, 33, 0.09],
    [744, 351, 339, 77, -22, 0.26],
    [590, 439, 245, 66, -37, 0.19],
    [628, 308, 323, 222, -26, 0.11],
    [803, 168, 556, 82, 15, 0.09],
    [220, 44, 222, 57, 51, 0.2],
    [430, 7, 430, 163, 0, 0.07],
    [536, 507, 569, 246, -40, 0.33],
    [282, 607, 716, 297, -34, 0.3],
    [324, 605, 541, 114, -39, 0.33],
    [256, 569, 528, 155, -25, 0.2],
    [136, 622, 263, 161, -18, 0.38],
    [167, 690, 181, 76, -33, 0.5],
    [59, 745, 180, 66, -50, 0.22],
    [391, 538, 213, 81, -53, 0.38],
    [483, 542, 273, 78, -36, 0.31],
    [484, 548, 127, 53, -35, 0.31],
    [329, 782, 304, 131, -40, 0.26],
    [104, 410, 227, 79, -25, 0.1],
    [499, 290, 309, 70, -9, 0.12],
    [799, 421, 290, 84, 57, 0.1],
    [1333, 770, 319, 89, 31, 0.065],
  ],
  shock: [
    [1173, 228, 280, 36, -19, 0.46],
    [1234, 200, 188, 24, -18, 0.38],
    [1048, 267, 204, 24, -9, 0.65],
    [1045, 269, 112, 9, -7, 0.74],
    [975, 253, 175, 28, 13, 0.51],
    [896, 294, 119, 19, -18, 0.3],
    [772, 207, 222, 22, 19, 0.41],
    [734, 193, 90, 40, 15, 0.4],
    [1196, 376, 212, 37, 34, 0.38],
    [1210, 409, 124, 21, 9, 0.38],
    [1322, 452, 164, 33, -21, 0.18],
    [993, 485, 162, 22, -60, 0.24],
    [595, 270, 204, 21, 4, 0.21],
    [228, 55, 177, 25, 62, 0.22],
    [284, 116, 159, 12, 27, 0.14],
    [490, 549, 209, 31, -40, 0.18],
    [147, 682, 119, 40, -23, 0.34],
    [73, 732, 188, 32, -49, 0.24],
    [313, 621, 215, 25, -36, 0.29],
    [333, 754, 150, 23, -49, 0.2],
    [391, 506, 140, 18, -48, 0.17],
    [1048, 596, 290, 106, -55, 0.12],
    [873, 305, 413, 12, -19, 0.17],
    [680, 353, 260, 9, -27, 0.16],
    [1052, 654, 197, 13, -49, 0.13],
  ],
  embers: [
    [487, 544, 204, 37, -37, 0.38],
    [471, 535, 38, 9, -19, 0.49],
    [499, 535, 67, 22, -41, 0.88],
    [447, 575, 86, 16, -38, 0.46],
    [556, 483, 111, 39, -34, 0.18],
    [504, 542, 240, 98, -38, 0.14],
    [375, 649, 170, 41, -26, 0.11],
  ],
  dust: [
    [255, 651, 348, 25, -49, 0.72],
    [349, 555, 193, 19, -52, 0.74],
    [290, 639, 186, 27, -30, 0.67],
    [215, 728, 210, 42, -59, 0.84],
    [212, 499, 229, 29, -27, 0.78],
    [100, 536, 162, 15, 14, 0.67],
    [334, 417, 239, 73, 3, 0.93],
    [464, 428, 179, 27, -38, 0.84],
    [146, 277, 347, 104, 24, 0.8],
    [814, 430, 310, 46, 57, 0.91],
    [868, 501, 224, 21, 54, 0.86],
    [966, 544, 158, 31, -35, 0.72],
    [807, 80, 230, 54, 27, 0.91],
    [1136, 126, 170, 30, -18, 0.41],
    [1309, 585, 143, 81, -24, 0.88],
    [1252, 570, 97, 25, -49, 0.78],
    [1016, 690, 226, 24, -49, 0.86],
    [880, 723, 191, 109, 47, 0.81],
    [111, 607, 119, 12, -13, 0.61],
    [45, 658, 194, 22, -23, 0.43],
  ],
};

const CINDER_SCENE: Scene = {
  id: 'cinder',
  title: 'Cinder Veil',
  desc: 'A cold blue wall of interstellar dust and the curling copper threads of a remnant.',
  catalog: 91,
  seeds: [44, 97, 82, 112],
  haze: [
    [724, 159, 553, 263, -54, 0.39],
    [207, 735, 539, 311, -20, 0.32],
    [595, 322, 207, 218, -63, 0.52],
    [415, 738, 267, 207, -13, 0.29],
    [135, 690, 343, 445, 13, 0.17],
    [525, 431, 85, 220, -6, 0.45],
    [540, 334, 68, 188, 13, 0.4],
    [702, 412, 211, 103, 8, 0.21],
    [627, 300, 254, 191, -64, 0.22],
    [686, 152, 331, 128, -50, 0.41],
    [1127, 200, 651, 443, 16, 0.11],
    [908, 60, 456, 245, 21, 0.27],
    [553, 339, 285, 127, -57, 0.44],
    [502, 341, 189, 69, -75, 0.58],
    [596, 393, 282, 181, 31, 0.33],
    [688, 388, 279, 143, -7, 0.21],
    [724, 451, 233, 108, -13, 0.26],
    [584, 560, 240, 120, -47, 0.39],
    [538, 493, 132, 74, -27, 0.65],
    [511, 497, 64, 33, -42, 0.93],
    [244, 628, 630, 267, -19, 0.36],
    [306, 780, 562, 290, -50, 0.48],
    [114, 514, 385, 141, -12, 0.28],
    [112, 531, 245, 49, -12, 0.38],
    [56, 561, 214, 42, -20, 0.4],
    [0, 643, 140, 45, -50, 0.22],
    [447, 663, 184, 101, -74, 0.14],
    [574, 647, 168, 58, -61, 0.35],
    [394, 568, 159, 60, -46, 0.18],
    [344, 432, 133, 54, 15, 0.14],
    [677, 465, 210, 37, -15, 0.28],
    [750, -1, 249, 80, -47, 0.23],
    [380, 715, 173, 34, -77, 0.18],
    [766, 116, 171, 58, -101, 0.32],
  ],
  shock: [
    [1212, 245, 684, 441, -43, 0.043],
    [1147, 348, 618, 303, 4, 0.039],
    [1379, 520, 344, 305, 12, 0.09],
    [1161, 92, 452, 231, -35, 0.09],
    [1161, 258, 195, 94, 22, 0.2],
    [1156, 262, 61, 31, 51, 0.65],
    [1153, 250, 47, 17, 69, 0.68],
    [1149, 221, 111, 22, 43, 0.36],
    [1171, 305, 74, 12, 49, 0.41],
    [1169, 294, 59, 13, 91, 0.4],
    [1187, 260, 77, 14, 25, 0.41],
    [1234, 276, 124, 37, 23, 0.2],
    [1050, 171, 137, 48, -20, 0.33],
    [1034, 174, 87, 18, -12, 0.66],
    [1068, 158, 63, 24, -53, 0.49],
    [1004, 188, 68, 14, -28, 0.54],
    [936, 252, 192, 26, -41, 0.21],
    [829, 304, 203, 39, -21, 0.18],
    [1021, 77, 195, 39, 59, 0.12],
    [1333, 143, 237, 47, -29, 0.15],
    [1103, 531, 135, 31, 58, 0.28],
    [1098, 584, 91, 26, 91, 0.26],
    [1051, 557, 76, 23, 21, 0.5],
    [1063, 565, 56, 15, 65, 0.26],
    [938, 441, 180, 37, -69, 0.19],
    [950, 533, 177, 33, 48, 0.11],
    [1343, 614, 261, 48, 40, 0.18],
    [1266, 143, 188, 28, -63, 0.13],
    [1378, 404, 245, 73, -34, 0.11],
    [897, 679, 179, 17, 61, 0.12],
    [1123, 364, 203, 161, 24, 0.083],
    [1162, 424, 224, 169, -39, 0.07],
  ],
  embers: [
    [515, 494, 134, 78, -33, 0.45],
    [486, 430, 116, 54, 63, 0.23],
    [886, 386, 187, 119, 69, 0.068],
    [516, 490, 71, 31, -41, 0.76],
    [507, 495, 31, 22, -29, 0.92],
    [616, 578, 217, 52, -63, 0.58],
    [583, 655, 166, 26, -63, 0.42],
    [663, 520, 113, 66, -31, 0.4],
    [704, 500, 127, 31, -13, 0.42],
    [724, 456, 152, 36, -32, 0.16],
    [811, 41, 261, 184, 35, 0.28],
    [878, 51, 270, 103, 2, 0.15],
    [548, 366, 158, 60, -17, 0.095],
    [727, 92, 172, 52, -60, 0.18],
    [838, 386, 297, 60, 3, 0.13],
    [714, 552, 148, 77, -11, 0.14],
    [590, 675, 235, 108, -59, 0.23],
    [494, 653, 122, 85, 13, 0.11],
    [991, 53, 122, 43, 64, 0.15],
    [1273, 541, 456, 229, 31, 0.075],
  ],
  dust: [
    [366, 317, 273, 99, -56, 1],
    [421, 370, 223, 75, -71, 1],
    [406, 330, 302, 79, -61, 1],
    [397, 294, 271, 137, -44, 0.94],
    [373, 375, 215, 135, 8, 0.93],
    [330, 425, 184, 30, -2, 0.72],
    [492, 302, 131, 13, -54, 0.91],
    [551, 202, 135, 36, -39, 0.83],
    [667, 120, 207, 35, -67, 0.58],
    [620, 423, 217, 18, -15, 0.56],
    [487, 459, 123, 17, 32, 0.59],
    [473, 577, 251, 31, -54, 0.92],
    [347, 594, 181, 18, -30, 0.88],
    [163, 515, 156, 18, -7, 0.82],
    [742, 544, 184, 27, -23, 0.97],
    [797, 539, 212, 63, -31, 0.95],
    [696, 627, 179, 46, -52, 0.71],
    [591, 539, 126, 16, -28, 0.71],
    [616, 538, 96, 8, -35, 0.65],
    [893, 62, 132, 17, -27, 0.92],
    [1113, 373, 139, 110, -38, 0.84],
    [1054, 319, 143, 51, 57, 0.64],
    [959, 503, 86, 100, 11, 0.64],
    [867, 220, 176, 53, -52, 0.68],
    [649, 744, 191, 46, -41, 0.86],
    [221, 168, 384, 180, -42, 0.92],
  ],
};

const CYGNUS_ANCHORS: readonly (readonly [number, number, number, number])[] = [
  [746, 620, 3.1, 1],
  [59, 477, 2.5, 0],
  [46, 353, 1.78, 1],
  [278, 505, 1.96, 3],
  [1265, 738, 2.31, 2],
  [1371, 295, 1.89, 4],
  [699, 274, 1.93, 2],
  [434, 186, 1.84, 1],
  [517, 253, 1.76, 1],
  [911, 305, 1.61, 1],
  [859, 431, 1.6, 1],
  [160, 701, 1.85, 3],
  [1350, 544, 1.8, 3],
  [1181, 660, 1.28, 4],
  [1013, 264, 1.73, 2],
  [1198, 216, 1.76, 0],
];

const CINDER_STRAND_BONES: readonly Bundle[] = [
  [674, 340, 868, 277, 846, 402, 992, 191, 14, 0.091, 10],
  [826, 400, 880, 280, 968, 202, 1072, 158, 13, 0.098, 18],
  [940, 229, 1002, 161, 1025, 198, 1082, 153, 6, 0.21, 21],
  [971, 241, 1018, 138, 1085, 202, 1147, 245, 9, 0.14, 18],
  [965, 228, 1090, 128, 1078, 133, 1145, 259, 7, 0.105, 18],
  [1016, 197, 1086, 173, 1043, 96, 1014, -41, 15, 0.08, 14],
  [1106, -37, 1097, 31, 1060, 150, 1059, 157, 16, 0.078, 10],
  [1011, 181, 1099, 181, 1211, 93, 1305, -38, 23, 0.082, 16],
  [1055, 164, 1216, 152, 1322, 201, 1494, -2, 34, 0.071, 16],
  [1036, 175, 1123, 174, 1206, 312, 1152, 337, 14, 0.095, 13],
  [1078, 145, 1080, 210, 1157, 217, 1167, 299, 7, 0.194, 19],
  [1096, 168, 1162, 197, 1132, 275, 1206, 322, 9, 0.143, 17],
  [1105, 201, 1206, 270, 1289, 278, 1322, 330, 8, 0.088, 18],
  [1170, 343, 1140, 285, 1109, 232, 1228, 260, 9, 0.2, 13],
  [1162, 252, 1257, 230, 1460, 113, 1509, 85, 25, 0.084, 13],
  [1145, 249, 1262, 272, 1330, 296, 1467, 247, 27, 0.084, 12],
  [1287, 145, 1456, 187, 1430, 340, 1299, 497, 31, 0.068, 10],
  [1480, 159, 1294, 312, 1471, 447, 1513, 517, 21, 0.066, 11],
  [1553, 375, 1266, 337, 1397, 547, 1156, 582, 28, 0.073, 19],
  [1192, 412, 1236, 494, 1314, 566, 1482, 654, 19, 0.077, 13],
  [1139, 598, 1314, 569, 1310, 723, 1506, 705, 17, 0.082, 15],
  [1091, 551, 1196, 668, 1190, 690, 1151, 879, 26, 0.073, 14],
  [1064, 554, 1139, 538, 1201, 674, 1252, 725, 14, 0.081, 11],
  [1080, 435, 1078, 490, 1158, 590, 1072, 620, 8, 0.101, 12],
  [991, 588, 1042, 506, 1078, 637, 1162, 558, 10, 0.13, 14],
  [968, 426, 979, 519, 1123, 586, 1109, 647, 11, 0.12, 12],
  [918, 402, 884, 539, 892, 522, 1049, 561, 11, 0.106, 9],
  [873, 276, 994, 217, 899, 477, 976, 524, 13, 0.068, 10],
  [952, 378, 882, 497, 920, 612, 995, 751, 28, 0.077, 11],
  [836, 487, 794, 640, 877, 730, 952, 844, 24, 0.06, 12],
];

const CINDER_VEINS: readonly Vein[] = [
  [920, 252, 973, 205, 1016, 161, 1097, 169, 9, 11, 0.128],
  [990, 203, 1064, 166, 1090, 128, 1118, 115, 11, 8, 0.126],
  [1113, 168, 1138, 198, 1141, 253, 1196, 322, 6, 12, 0.157],
  [1108, 185, 1137, 252, 1188, 251, 1264, 285, 8, 13, 0.126],
  [1070, 557, 1126, 563, 1070, 532, 1052, 496, 8, 6, 0.084],
];

const CYGNUS_VEINS: readonly Vein[] = [
  [721, 203, 827, 226, 990, 323, 1199, 204, 6, 5, 0.084],
  [821, 292, 1021, 229, 1112, 318, 1299, 166, 15, 4, 0.05],
  [1190, 215, 1241, 174, 1279, 222, 1366, 146, 9, 4, 0.089],
  [431, 227, 594, 286, 696, 279, 814, 230, 4, 3, 0.097],
  [662, 270, 715, 161, 734, 180, 844, 215, 10, 5, 0.097],
  [941, 368, 1018, 275, 1060, 293, 1130, 203, 9, 4, 0.077],
  [1033, 228, 1155, 286, 1142, 431, 1275, 406, 7, 6, 0.089],
  [1121, 456, 1173, 347, 1245, 420, 1350, 489, 12, 5, 0.084],
  [941, 614, 962, 540, 1025, 444, 1055, 392, 13, 5, 0.05],
  [1240, 596, 1265, 550, 1389, 550, 1480, 386, 16, 6, 0.07],
  [151, -18, 212, 135, 308, 88, 352, 166, 8, 4, 0.072],
  [-15, 733, 128, 691, 147, 760, 211, 614, 6, 4, 0.078],
  [160, 562, 210, 609, 344, 478, 400, 448, 9, 5, 0.053],
];

const CYGNUS_RIFTS: readonly Vein[] = [
  [395, 445, 366, 522, 249, 593, 193, 774, 21, 19, 0.16],
  [138, 759, 199, 711, 238, 688, 288, 547, 17, 8, 0.14],
  [267, 607, 163, 586, 124, 615, -20, 704, 17, 7, 0.14],
  [170, 567, 250, 554, 316, 420, 478, 422, 26, 10, 0.14],
  [52, 592, 105, 526, 134, 570, 278, 486, 24, 9, 0.15],
  [529, 608, 610, 546, 491, 536, 565, 466, 9, 5, 0.14],
  [739, 330, 797, 374, 807, 427, 884, 546, 23, 9, 0.125],
];
