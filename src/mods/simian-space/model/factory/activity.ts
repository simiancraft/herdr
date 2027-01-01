import { ICONS } from '../assets.ts';
import { BURNDOWN_BLUEPRINT } from '../blueprint.data.ts';
import { formatAge, formatShortAge } from '../format/time.ts';
import type { Factory, SimianSpaceSnapshot } from '../types.ts';
import { overviewCounts, overviewRoles } from './totals.ts';

const DAY = 86400000;
const labels = new Map(
  Object.entries({
    'phase-carving': 'Carving',
    'phase-intake': 'Intake',
    'phase-build': 'Work',
    'phase-review': 'Review',
    'phase-landing': 'Landing',
    'phase-human': 'Human',
    'phase-waits': 'Waits',
    'phase-dlq': 'Dead letters',
    'phase-parked': 'Parked',
    'phase-done': 'Done',
  }),
);

export function phaseDisplay(raw: string) {
  const label = raw
    .replace(/^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\p{Emoji_Modifier}|\s)+/u, '')
    .trim();
  const known = BURNDOWN_BLUEPRINT.phases.find(
    (p) => p.label.toLowerCase() === label.toLowerCase(),
  );
  return known
    ? { label, key: known.key, icon: `mods/simian-space/phase-${known.key}.svg` }
    : { label: raw, key: null, icon: null };
}

export function overviewDifference(
  factory: Factory,
  phaseId: string,
  total: number,
): string | null {
  const counts = factory.summary?.phases;
  if (!counts) return null;
  const matches = Object.entries(counts).filter(
    ([label]) => `phase-${phaseDisplay(label).key}` === phaseId,
  );
  if (!matches.length) return null;
  const overview = matches.reduce((sum, [, count]) => sum + count, 0);
  if (overview === total) return null;
  const cards = total === 1 ? '1 card' : `${total} cards`;
  return `The overview counts ${overview} open ${overview === 1 ? 'card' : 'cards'} with this label. The board places ${cards} here, including any closed cards.`;
}

export function factoryActivity(factory: Factory, now: number) {
  const counts = factory.summary === undefined ? fromCards(factory) : factory.summary;
  const line = counts?.line;
  const station = line?.stationAt ?? null;
  const repo = factory.repositoryActivity;
  const history =
    factory.demoHistory ??
    (repo && new Date(repo.readAt).toDateString() === new Date(now).toDateString() ? repo : null);
  const lineKnown = counts !== null && factory.staleError === null;
  const recentRepo = history && repo ? repo.latest : null;
  const source =
    recentRepo !== null && (!lineKnown || station === null || recentRepo > station)
      ? 'Repository'
      : 'Line';
  const latest = source === 'Repository' ? recentRepo : lineKnown ? station : null;
  const age = formatAge(latest, now);
  const moving = latest !== null && latest <= now && now - latest < DAY;
  const pendingRepo = !history && !!counts?.repositories?.length;
  const status = moving
    ? 'Moving'
    : !lineKnown
      ? 'Not read'
      : age === null
        ? 'Unknown'
        : pendingRepo
          ? 'Line quiet'
          : `Quiet for ${age.split(' ')[0]}`;
  const reason = factory.staleError
    ? 'Could not read, trying again'
    : age
      ? `${source} · ${age} ago`
      : !lineKnown
        ? counts
          ? 'Cached board'
          : 'Reading board…'
        : 'No station time';
  const phases = overviewRows(counts);
  return { factory, counts, status, reason, history, moving, phases, line };
}

export function factoryLayout(width: number, height: number, count: number) {
  const room = Math.max(0, width - 24);
  const columns = Math.max(1, Math.min(count, Math.floor((room + 8) / 198)));
  const column = Math.min(340, Math.floor((room - (columns - 1) * 8) / columns));
  const short = height < 650;
  const plot = height >= 800 ? 104 : 100;
  const cardHeight = short ? 84 : height >= 800 ? 258 : 211;
  return {
    columns,
    column,
    short,
    plot,
    cardHeight,
    bandHeight: cardHeight + (columns < count ? 54 : 42),
  };
}

export function bandRange(offset: number, column: number, columns: number, total: number) {
  const first = Math.min(
    Math.max(0, total - columns),
    Math.max(0, Math.round(offset / (column + 8))),
  );
  return { first, end: Math.min(total, first + columns) };
}

/** The rail, compact button, and keyboard hint share the same local evidence. */
export function factoryHome(snapshot: SimianSpaceSnapshot, now: number) {
  const status = snapshot.factoryRegister ?? snapshot.factories.length;
  if (status === 'pending')
    return {
      line: '',
      detail: '',
      mark: { icon: ICONS.factory },
      hint: 'Factories',
      settings: false,
    };
  if (status === 'failed')
    return {
      line: 'The list cannot be read',
      detail: 'Settings  →',
      mark: { icon: ICONS.failed },
      hint: 'The list cannot be read · Settings, Factories',
      settings: true,
    };
  if (!status)
    return {
      line: 'No factories yet,',
      detail: 'add one  →',
      mark: { icon: ICONS.plus },
      hint: 'No factories yet, add one',
      settings: true,
    };
  const moving = snapshot.factories.filter(
    (f) => f.summary !== null && factoryActivity(f, now).moving,
  );
  const oldest = moving.reduce(
    (time, f) => (f.refreshedAtMs > 0 ? Math.min(time, f.refreshedAtMs) : time),
    now,
  );
  const age = now - oldest > 300000 ? formatShortAge(oldest, now) : null;
  const detail = moving.length ? `${moving.length} moving${age ? ` · ${age} ago` : ''}` : '';
  const line = `${status} registered`;
  return {
    line,
    detail,
    mark: { label: String(status) },
    hint: ['Factories', line, detail].filter(Boolean).join(' · '),
    settings: false,
  };
}

function overviewRows(counts: Factory['summary']) {
  const rows: [name: string, count: number, role?: 'decision' | 'parked'][] = [];
  if (!counts) return rows;
  const addRoles = () => {
    if (counts.hasDecision || counts.review > 0)
      rows.push(['Decisions', counts.review, 'decision']);
    if (counts.openParked !== undefined) rows.push(['Parked', counts.openParked, 'parked']);
  };
  let added = false;
  for (const [name, count] of Object.entries(counts.phases)) {
    if (phaseDisplay(name).key === 'human') {
      if (!added) addRoles();
      added = true;
    } else if (count || !/\bdone$/i.test(name)) rows.push([name, count]);
  }
  if (!added) addRoles();
  return rows;
}

function fromCards(factory: Factory): NonNullable<Factory['summary']> {
  const phases = new Map(factory.phases.map((p) => [p.id, labels.get(p.id) ?? p.label]));
  const stations = new Map(
    factory.stations.map((s) => [s.id, phases.get(s.phaseId) ?? 'Unassigned']),
  );
  const roles = overviewRoles(factory.stations);
  const parked = new Set(factory.stations.filter((s) => s.role === 'parked').map((s) => s.id));
  phases.delete('phase-parked');
  const byName = new Map<string, number>(Array.from(phases.values(), (name) => [name, 0]));
  let stationAt: number | null = null;
  let done = 0;
  for (const card of factory.cards) {
    if (card.placedAtMs !== null && (stationAt === null || card.placedAtMs > stationAt))
      stationAt = card.placedAtMs;
    const name = (card.stationId && stations.get(card.stationId)) || 'Unassigned';
    if (name === 'Done') done++;
    if (card.trackerState !== 'open') continue;
    if (card.stationId && parked.has(card.stationId) && roles.openParked !== undefined)
      roles.openParked++;
    else byName.set(name, (byName.get(name) ?? 0) + 1);
  }
  return {
    ...overviewCounts(factory),
    ...roles,
    phases: Object.fromEntries(byName),
    line: { done, total: factory.cards.length, stationAt, boardAt: factory.boardUpdatedAtMs },
  };
}
