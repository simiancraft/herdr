import { FAMILIES, PROVIDERS } from './agent-palettes.ts';
import { hashPlanetDefinition, type RGB, type SvgPlanetDefinition } from './svg-planet-adapter.ts';
import { seededSvgPlanetDefinition } from './world-for.ts';

type Provider = keyof typeof PROVIDERS;
type Family = keyof typeof FAMILIES;

export interface AgentIdentity {
  readonly provider: Provider;
  readonly providerLabel: string;
  readonly providerIcon: string;
  readonly family: Family;
  readonly icon: string;
  readonly label: string;
  readonly model: string;
  readonly app: string;
}

const programs = new Map<string, Family>([
  ['claude', 'claude-code'],
  ['claude code', 'claude-code'],
  ['claude-code', 'claude-code'],
  ['codex', 'codex'],
  ['codex cli', 'codex'],
  ['agy', 'agy'],
  ['antigravity', 'agy'],
  ['gemini', 'gemini-cli'],
  ['gemini cli', 'gemini-cli'],
  ['gemini-cli', 'gemini-cli'],
]);

/** Explicit models take precedence over programs. Never infer from titles, accounts, or partial app names. */
export function agentIdentity(
  body: { software: string | null; modelName: string | null },
  extras: readonly AgentIdentity[] = [],
): AgentIdentity {
  const app =
    body.software
      ?.trim()
      .toLowerCase()
      .replace(/\s+v?\d+(?:\.\d+)*$/, '') ?? '';
  const model = body.modelName?.trim().toLowerCase() ?? '';
  if (model) {
    const match =
      extras.find((row) => row.model === model && row.app === app) ??
      extras.find((row) => row.model === model && !row.app);
    if (match) return match;
    const family = familyFor(model);
    return identity(family, family === 'unknown' ? 'unknown' : model, app);
  }
  const program = programs.get(app) ?? 'unknown';
  return identity(program, program, app);
}

export const AGENT_CATALOG: readonly AgentIdentity[] = (Object.keys(FAMILIES) as Family[]).map(
  (family) => identity(family, family, ''),
);

/** Only known asset IDs and plain labels cross the local roster boundary. */
export function parseAgentRoster(raw: unknown): readonly AgentIdentity[] {
  if (!Array.isArray(raw)) return [];
  const result = new Map<string, AgentIdentity>();
  for (const entry of raw.slice(0, 512)) {
    const item = entry as Record<string, unknown>;
    if (typeof item !== 'object' || !item || !validText(item.model)) continue;
    const model = item.model.trim().toLowerCase();
    const app = validText(item.app) ? item.app.trim().toLowerCase() : '';
    const family = validText(item.family) && isFamily(item.family) ? item.family : familyFor(model);
    const provider =
      validText(item.provider) && Object.hasOwn(PROVIDERS, item.provider)
        ? (item.provider as Provider)
        : FAMILIES[family].provider;
    const label = validText(item.label) ? item.label.trim() : item.model.trim();
    result.set(JSON.stringify([model, app]), identity(family, model, app, provider, label));
  }
  return [...result.values()];
}

// The noise density is concentrated near the middle of its range. A linear ramp
// leaves the first few steps clear and saturates the last few. Keep distinct
// thresholds through the usable band and reserve a clear sky for zero.
const CLOUD_COVER = [0, 0.29, 0.325, 0.35, 0.375, 0.395, 0.415, 0.435, 0.46] as const;

// Preserve the provider's colours and give siblings different coastline scales.
const LANDFORMS: Partial<Record<Family, readonly [number, number]>> = {
  opus: [1.74, 0.49],
  sonnet: [0.66, 0.54],
  fable: [2.1, 0.44],
  haiku: [0.45, 0.4],
  'claude-code': [1.2, 0.61],
  agy: [0.77, 0.56],
  hydrogen: [1.15, 0.58],
  carbon: [2.45, 0.63],
  'gemini-cli': [1.5, 0.36],
};

// Warm summits and dark basalt keep bright terrain distinct from white clouds.
const SUMMITS: Partial<Record<Provider, number>> = {
  anthropic: 0xffb579,
  alibaba: 0xe1c2ff,
  beam: 0xffe366,
  unknown: 0x818589,
};

/** Use a bounded set of context images. Missing coverage has a separate key and the view marks it as missing. */
export function agentWorldFor(
  agent: AgentIdentity,
  contextShare: number | null = null,
): SvgPlanetDefinition {
  const seed = seededSvgPlanetDefinition(JSON.stringify([agent.provider, agent.model]));
  const base = seed.planet;
  if (!base) throw new Error('Missing seeded world');
  const {
    colors: [deep, shelf, land, ridge],
    continentSize: scale,
    seaLevel: coast,
    ruggedness,
  } = PROVIDERS[agent.provider];
  const [continentSize, seaLevel] = LANDFORMS[agent.family] ?? [scale, coast];
  const unknown = agent.provider === 'unknown';
  const palette = base.geology.palette.map((_, i) =>
    i < 18
      ? blend(deep, shelf, i / 17)
      : i < 33
        ? blend(land, ridge, (i - 18) / 15)
        : blend(ridge, SUMMITS[agent.provider] ?? 0xffffff, (i - 33) / 7),
  );
  const level =
    contextShare === null || !Number.isFinite(contextShare)
      ? null
      : Math.round(8 * Math.max(0, Math.min(1, contextShare)));
  const result = {
    ...seed,
    label: agent.label,
    planet: {
      ...base,
      geology: { ...base.geology, palette, continentSize, seaLevel, ruggedness },
      atmosphere: { color: blend(shelf, land, 0.4), strength: 0.51 },
      weather: {
        softness: 0.16,
        cloudCover: (CLOUD_COVER[level ?? 0] ?? 0) * (unknown ? 0.87 : 1),
      },
    },
  };
  return { ...result, key: `agent-v2-${hashPlanetDefinition(result)}-${level ?? 'na'}` };
}

function familyFor(model: string): Family {
  const name = model.split('/').at(-1) ?? '';
  const words = name.split(/[-_.: ]+/);
  const first = words[0]?.replace(/\d+$/, '') ?? '';
  if (first === 'gpt' && words.includes('oss')) return 'oss';
  if (first === 'gpt' || first === 'claude' || first === 'gemini' || first === 'orchestrator') {
    for (const word of words.slice(1)) {
      if (
        isFamily(word) &&
        FAMILIES[word].provider === FAMILIES[first === 'orchestrator' ? 'gemini' : first].provider
      )
        return word;
    }
    return first === 'orchestrator' ? 'unknown' : first;
  }
  return isFamily(first) ? first : 'unknown';
}

function isFamily(id: string): id is Family {
  return Object.hasOwn(FAMILIES, id);
}

function identity(
  family: Family,
  model: string,
  app: string,
  provider: Provider = FAMILIES[family].provider,
  label: string = FAMILIES[family].label,
): AgentIdentity {
  return {
    family,
    provider,
    label,
    model,
    app,
    providerLabel: PROVIDERS[provider].label,
    icon: `mods/simian-space/identity-${family}.svg`,
    providerIcon: `mods/simian-space/identity-provider-${provider}.svg`,
  };
}

function validText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 160 &&
    !/\p{C}/u.test(value)
  );
}

function blend(a: number, b: number, t: number): RGB {
  const channel = (shift: number) =>
    (((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t) / 255;
  return [channel(16), channel(8), channel(0)];
}
