/**
 * Herdr signs a message from another machine with the ID of that machine's core, `<id>/t3`, while
 * every agent is known by the name its machine has here, `comet/t3`.
 */

import { isRecord, readTrimmedNonEmpty } from '../guards.ts';
import type { HistoryTalk } from '../history/types.ts';
import { parseJson } from '../json.ts';

export interface MachineIds {
  /** The ID of this computer; null until Herdr said it. */
  readonly own: string | null;
  /** The name here of every other machine that Herdr knows, by its ID. */
  readonly names: ReadonlyMap<string, string>;
}

export const NO_MACHINE_IDS: MachineIds = { own: null, names: new Map() };

const LONG_ID = /^[0-9a-f]{16,}$/;
/** Enough to tell two machines apart, and short enough to stand beside a name. */
const SHORT_ID_LENGTH = 8;

/** What `hc server status` says of this computer, or null in another form than the known one. */
export function parseOwnId(text: string): string | null {
  const status = parseJson(text);
  const core = isRecord(status) ? status.core : null;
  return isRecord(core) ? readTrimmedNonEmpty(core.id) : null;
}

/** What `hc machine ls` says of the others, also of those that are away; null in another form. */
export function parseMachineNames(text: string): ReadonlyMap<string, string> | null {
  const list = parseJson(text);
  const machines = isRecord(list) ? list.machines : null;
  if (!Array.isArray(machines)) return null;
  const idByName = new Map<string, string | null>();
  for (const machine of machines) {
    if (!isRecord(machine)) continue;
    const id = readTrimmedNonEmpty(machine.id);
    const name = readTrimmedNonEmpty(machine.name);
    if (id === null || name === null) continue;
    // Two machines of one name cannot be told apart by it.
    idByName.set(name, idByName.has(name) ? null : id);
  }
  return new Map([...idByName].flatMap(([name, id]) => (id === null ? [] : [[id, name]])));
}

export function sameMachineIds(a: MachineIds, b: MachineIds): boolean {
  return (
    a.own === b.own &&
    a.names.size === b.names.size &&
    [...a.names].every(([id, name]) => b.names.get(id) === name)
  );
}

/** The same messages, each sender by the address it has here. */
export function withSendersHere(
  talks: readonly HistoryTalk[],
  ids: MachineIds,
): readonly HistoryTalk[] {
  return talks.map((talk) => {
    const from = talk.from === null ? null : senderHere(talk.from, ids);
    return from === talk.from ? talk : { ...talk, from };
  });
}

/** An ID of no machine known here is cut short: it is no name, and nobody reads 32 digits. */
function senderHere(from: string, { own, names }: MachineIds): string {
  const slash = from.indexOf('/');
  if (slash < 0) return from;
  const machine = from.slice(0, slash);
  const terminal = from.slice(slash + 1);
  if (machine === own) return terminal;
  const name = names.get(machine);
  if (name !== undefined) return `${name}/${terminal}`;
  return LONG_ID.test(machine) ? `${machine.slice(0, SHORT_ID_LENGTH)}/${terminal}` : from;
}
