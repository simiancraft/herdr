/**
 * Pure procedural SVG sky generator reproducing Cygnus Drift and Cinder Veil
 * byte-for-byte from deterministic 32-bit PRNG streams, RGB-encoded emission
 * fields, two-scale turbulence displacement, filament contours, and batched
 * vector star catalogs. Zero host, theme, or filesystem dependencies.
 */

import {
  BLUE_SCENE,
  CINDER_SCENE,
  CINDER_STRAND_BONES,
  CINDER_VEINS,
  type Cloud,
  CYGNUS_ANCHORS,
  CYGNUS_RIFTS,
  CYGNUS_VEINS,
  type Scene,
  type SkyName,
} from './sky-scenes.ts';

export type { SkyName } from './sky-scenes.ts';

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
