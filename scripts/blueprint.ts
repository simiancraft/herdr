#!/usr/bin/env bun
/**
 * Generate `src/mods/simian-space/model/blueprint.data.ts` from the public MIT
 * `simiancraft/simiancraft-skills` `burn-down-github-issues` skill.
 *
 *   bun scripts/blueprint.ts <path to burn-down-github-issues skill>
 *   bun scripts/blueprint.ts <path to burn-down-github-issues skill> --check
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { StationRole } from '../src/mods/simian-space/model/types.ts';

/**
 * Explicit station role table keyed by every blueprint lane's exact `state` path.
 * Never infer roles from key prefixes (`H`) or display labels.
 */
const ROLE_BY_STATE: Readonly<Record<string, StationRole>> = {
  'ticket.appraisal.inbox': 'work',
  'ticket.appraisal.appraising': 'work',
  'ticket.appraisal.confirmingClose': 'work',
  'ticket.ready.ready': 'work',
  'ticket.carving.toCarve': 'work',
  'ticket.carving.carving': 'work',
  'ticket.carving.confirmingCut': 'work',
  'ticket.carving.spawningChildren': 'work',
  'ticket.carving.childrenInFlight': 'work',
  'ticket.carving.revisiting': 'work',
  'ticket.carving.rollingUp': 'work',
  'ticket.work.sentBack': 'work',
  'ticket.work.coding': 'work',
  'ticket.work.proving': 'work',
  'ticket.work.drafted': 'work',
  'ticket.review.readyForReview': 'work',
  'ticket.review.evidenceUnderReview': 'work',
  'ticket.landing.approved': 'work',
  'ticket.landing.catchingUp': 'work',
  'ticket.landing.checksPending': 'work',
  'ticket.landing.smoke': 'work',
  'ticket.landing.merging': 'work',
  'ticket.waits.blockedBySibling': 'work',
  'ticket.waits.pausedByEpic': 'work',
  'ticket.waits.claimedElsewhere': 'work',
  'ticket.deadLetters.appraisal': 'dlq',
  'ticket.deadLetters.carve': 'dlq',
  'ticket.deadLetters.work': 'dlq',
  'ticket.deadLetters.review': 'dlq',
  'ticket.deadLetters.landing': 'dlq',
  'ticket.panel.reviewing': 'work',
  'ticket.human.needsDecision': 'decision',
  'ticket.human.needsHuman': 'decision',
  'ticket.human.parked': 'parked',
  'ticket.terminal.merged': 'done',
  'ticket.terminal.closedWithoutCode': 'done',
  'ticket.terminal.verifiedOnFloor': 'done',
};

interface RawPhaseSpec {
  label: string;
  emoji: string;
  color: string;
}

interface RawLane {
  key: string;
  phase: string;
  name: string;
  state: string;
}

interface RawTransitionEntry {
  from: string;
  event: string;
  transition: {
    target: string;
    guard?: string;
  };
}

interface BlueprintPhaseData {
  key: string;
  label: string;
  emoji: string;
  color: string;
}

interface BlueprintLaneData {
  key: string;
  phase: string;
  name: string;
  label: string;
  state: string;
  role: StationRole;
}

interface BlueprintEdgeData {
  from: string;
  to: string;
  event: string;
  guard: string | null;
}

interface BlueprintData {
  source: { machine: string; lanes: string };
  contentDigest: string;
  phases: BlueprintPhaseData[];
  lanes: BlueprintLaneData[];
  edges: BlueprintEdgeData[];
  globalEdges: BlueprintEdgeData[];
}

export function computeBlueprintContentDigest(data: Omit<BlueprintData, 'contentDigest'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        source: data.source,
        phases: data.phases,
        lanes: data.lanes,
        edges: data.edges,
        globalEdges: data.globalEdges,
      }),
    )
    .digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new Error(`${context}: expected string for "${key}"`);
  }
  return value;
}

function gitBlobSha1(bytes: Uint8Array): string {
  const header = Buffer.from(`blob ${bytes.byteLength}\0`, 'utf8');
  return createHash('sha1').update(header).update(bytes).digest('hex');
}

function parsePhases(raw: unknown): [string, RawPhaseSpec][] {
  if (!isRecord(raw)) {
    throw new Error('lanes.ts: PHASES must be an object');
  }
  const out: [string, RawPhaseSpec][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) {
      throw new Error(`lanes.ts: PHASES.${key} must be an object`);
    }
    out.push([
      key,
      {
        label: requireString(value, 'label', `PHASES.${key}`),
        emoji: requireString(value, 'emoji', `PHASES.${key}`),
        color: requireString(value, 'color', `PHASES.${key}`),
      },
    ]);
  }
  return out;
}

function parseLanes(raw: unknown): RawLane[] {
  if (!Array.isArray(raw)) {
    throw new Error('lanes.ts: LANES must be an array');
  }
  return raw.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`lanes.ts: LANES[${index}] must be an object`);
    }
    return {
      key: requireString(item, 'key', `LANES[${index}]`),
      phase: requireString(item, 'phase', `LANES[${index}]`),
      name: requireString(item, 'name', `LANES[${index}]`),
      state: requireString(item, 'state', `LANES[${index}]`),
    };
  });
}

function parseTransitions(raw: unknown): RawTransitionEntry[] {
  if (!Array.isArray(raw)) {
    throw new Error('machine.ts: transitions() must return an array');
  }
  return raw.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`machine.ts: transitions()[${index}] must be an object`);
    }
    const transitionValue = item.transition;
    if (!isRecord(transitionValue)) {
      throw new Error(`machine.ts: transitions()[${index}].transition must be an object`);
    }
    const guardValue = transitionValue.guard;
    if (guardValue !== undefined && typeof guardValue !== 'string') {
      throw new Error(`machine.ts: transitions()[${index}].transition.guard must be a string`);
    }
    return {
      from: requireString(item, 'from', `transitions()[${index}]`),
      event: requireString(item, 'event', `transitions()[${index}]`),
      transition: {
        target: requireString(transitionValue, 'target', `transitions()[${index}].transition`),
        ...(guardValue !== undefined ? { guard: guardValue } : {}),
      },
    };
  });
}

function quote(value: string): string {
  const escaped = value
    .replaceAll('\\', '\\\\')
    .replaceAll("'", "\\'")
    .replaceAll('\r', '\\r')
    .replaceAll('\n', '\\n');
  return `'${escaped}'`;
}

function formatStringOrNull(value: string | null): string {
  return value === null ? 'null' : quote(value);
}

function formatObjectLine(indent: string, entries: [string, string][]): string {
  const inline = `${indent}{ ${entries.map(([k, v]) => `${k}: ${v}`).join(', ')} },`;
  if (inline.length <= 100) {
    return inline;
  }
  const inner = `${indent}  `;
  return [`${indent}{`, ...entries.map(([k, v]) => `${inner}${k}: ${v},`), `${indent}},`].join(
    '\n',
  );
}

export function renderBlueprintFile(data: BlueprintData): string {
  const lines: string[] = [
    '/**',
    ' * Generated by `scripts/blueprint.ts` from the public MIT',
    ' * `simiancraft/simiancraft-skills` `burn-down-github-issues` skill.',
    ' *',
    ` * Source git blob IDs:`,
    ` * - lib/machine.ts: ${data.source.machine}`,
    ` * - lib/lanes.ts:   ${data.source.lanes}`,
    ' *',
    ' * Do not edit by hand. Regenerate with `bun scripts/blueprint.ts <skill-path>`.',
    ' */',
    '',
    "import type { StationRole } from './types.ts';",
    '',
    'interface BlueprintPhase {',
    '  key: string;',
    '  label: string;',
    '  emoji: string;',
    '  color: string;',
    '}',
    '',
    'export interface BlueprintLane {',
    '  key: string;',
    '  phase: string;',
    '  name: string;',
    '  label: string;',
    '  state: string;',
    '  role: StationRole;',
    '}',
    '',
    'interface BlueprintEdge {',
    '  from: string;',
    '  to: string;',
    '  event: string;',
    '  guard: string | null;',
    '}',
    '',
    'export interface Blueprint {',
    '  source: { machine: string; lanes: string };',
    '  contentDigest: string;',
    '  phases: readonly BlueprintPhase[];',
    '  lanes: readonly BlueprintLane[];',
    '  edges: readonly BlueprintEdge[];',
    '  globalEdges: readonly BlueprintEdge[];',
    '}',
    '',
    'export const BURNDOWN_BLUEPRINT: Blueprint = {',
    '  source: {',
    `    machine: ${quote(data.source.machine)},`,
    `    lanes: ${quote(data.source.lanes)},`,
    '  },',
    `  contentDigest: ${quote(data.contentDigest)},`,
    '  phases: [',
    ...data.phases.map((phase) =>
      formatObjectLine('    ', [
        ['key', quote(phase.key)],
        ['label', quote(phase.label)],
        ['emoji', quote(phase.emoji)],
        ['color', quote(phase.color)],
      ]),
    ),
    '  ],',
    '  lanes: [',
    ...data.lanes.map((lane) =>
      formatObjectLine('    ', [
        ['key', quote(lane.key)],
        ['phase', quote(lane.phase)],
        ['name', quote(lane.name)],
        ['label', quote(lane.label)],
        ['state', quote(lane.state)],
        ['role', quote(lane.role)],
      ]),
    ),
    '  ],',
    '  edges: [',
    ...data.edges.map((edge) =>
      formatObjectLine('    ', [
        ['from', quote(edge.from)],
        ['to', quote(edge.to)],
        ['event', quote(edge.event)],
        ['guard', formatStringOrNull(edge.guard)],
      ]),
    ),
    '  ],',
    '  globalEdges: [',
    ...data.globalEdges.map((edge) =>
      formatObjectLine('    ', [
        ['from', quote(edge.from)],
        ['to', quote(edge.to)],
        ['event', quote(edge.event)],
        ['guard', formatStringOrNull(edge.guard)],
      ]),
    ),
    '  ],',
    '};',
    '',
  ];
  return lines.join('\n');
}

export async function extractBlueprint(skillDir: string): Promise<BlueprintData> {
  const lanesPath = join(skillDir, 'lib', 'lanes.ts');
  const machinePath = join(skillDir, 'lib', 'machine.ts');

  if (!existsSync(lanesPath)) {
    throw new Error(`Missing skill file: ${lanesPath}`);
  }
  if (!existsSync(machinePath)) {
    throw new Error(`Missing skill file: ${machinePath}`);
  }

  const machineBlob = gitBlobSha1(readFileSync(machinePath));
  const lanesBlob = gitBlobSha1(readFileSync(lanesPath));

  const lanesModule: unknown = await import(pathToFileURL(lanesPath).href);
  const machineModule: unknown = await import(pathToFileURL(machinePath).href);

  if (!isRecord(lanesModule)) {
    throw new Error('Failed to load lanes.ts module exports');
  }
  if (!isRecord(machineModule)) {
    throw new Error('Failed to load machine.ts module exports');
  }

  const rawPhases = parsePhases(lanesModule.PHASES);
  const rawLanes = parseLanes(lanesModule.LANES);
  const laneLabelFn = lanesModule.laneLabel;
  if (typeof laneLabelFn !== 'function') {
    throw new Error('lanes.ts: laneLabel must be a function');
  }

  const transitionsFn = machineModule.transitions;
  if (typeof transitionsFn !== 'function') {
    throw new Error('machine.ts: transitions must be a function');
  }
  const rawTransitions = parseTransitions(transitionsFn());

  const phases: BlueprintPhaseData[] = rawPhases.map(([key, spec]) => ({
    key,
    label: spec.label,
    emoji: spec.emoji,
    color: spec.color,
  }));

  const lanes: BlueprintLaneData[] = rawLanes.map((lane) => {
    const labelResult: unknown = laneLabelFn(lane);
    if (typeof labelResult !== 'string') {
      throw new Error(`lanes.ts: laneLabel(${lane.key}) did not return a string`);
    }
    const role = ROLE_BY_STATE[lane.state];
    if (role === undefined) {
      throw new Error(`No explicit StationRole configured for lane state: ${lane.state}`);
    }
    return {
      key: lane.key,
      phase: lane.phase,
      name: lane.name,
      label: labelResult,
      state: lane.state,
      role,
    };
  });

  const laneKeyByState = new Map<string, string>(lanes.map((lane) => [lane.state, lane.key]));
  const resolveNode = (statePath: string): string => laneKeyByState.get(statePath) ?? statePath;

  const edges: BlueprintEdgeData[] = [];
  const globalEdges: BlueprintEdgeData[] = [];

  for (const entry of rawTransitions) {
    if (entry.from === 'ticket') {
      globalEdges.push({
        from: 'ticket',
        to: resolveNode(entry.transition.target),
        event: entry.event,
        guard: entry.transition.guard ?? null,
      });
    } else if (entry.from.startsWith('ticket.')) {
      edges.push({
        from: resolveNode(entry.from),
        to: resolveNode(entry.transition.target),
        event: entry.event,
        guard: entry.transition.guard ?? null,
      });
    }
  }

  const body = {
    source: {
      machine: machineBlob,
      lanes: lanesBlob,
    },
    phases,
    lanes,
    edges,
    globalEdges,
  };
  return {
    ...body,
    contentDigest: computeBlueprintContentDigest(body),
  };
}

function usage(): void {
  console.error(
    'Usage: bun scripts/blueprint.ts <path-to-burn-down-github-issues-skill> [--check]',
  );
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const positional = args.filter((arg) => arg !== '--check');
  const skillArg = positional[0];

  if (!skillArg || positional.length > 1) {
    usage();
    process.exit(1);
  }

  const root = resolve(import.meta.dir, '..');
  const outPath = join(root, 'src', 'mods', 'simian-space', 'model', 'blueprint.data.ts');
  const skillDir = resolve(skillArg);

  const blueprint = await extractBlueprint(skillDir);
  const content = renderBlueprintFile(blueprint);

  if (check) {
    const existing = existsSync(outPath) ? readFileSync(outPath, 'utf8') : null;
    if (existing !== content) {
      console.error(
        'blueprint.data.ts is out of date. Run `bun scripts/blueprint.ts <skill-path>` to regenerate.',
      );
      process.exit(1);
    }
    console.log(
      `blueprint is current (${blueprint.phases.length} phases, ${blueprint.lanes.length} lanes, ${blueprint.edges.length} edges, ${blueprint.globalEdges.length} globalEdges)`,
    );
  } else {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, content, 'utf8');
    console.log(
      `wrote blueprint.data.ts (${blueprint.phases.length} phases, ${blueprint.lanes.length} lanes, ${blueprint.edges.length} edges, ${blueprint.globalEdges.length} globalEdges)`,
    );
  }
}
