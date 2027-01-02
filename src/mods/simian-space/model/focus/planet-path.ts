/** The stops of the first screen of a planet, in the order they are read. */

import { type ActionAvailability, actionTooltip, bodyActions } from '../actions.ts';
import { orderedMoons } from '../body/moon-rings.ts';
import { bodyWords } from '../format/agent.ts';
import { isHostUnavailable } from '../select/availability.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import { summarizeHelpersBelow } from '../select/subtree.ts';
import type { SimianSpaceSnapshot } from '../types.ts';
import type { AgentAction, FocusMember, FocusStop, FocusTarget } from './types.ts';

/**
 * The way back to the planet of a moon, what can be done with the agent, and its moons. The button
 * that unfolds the small map is left out: the map unfolds by itself where the keys reach it.
 */
export function planetStops(input: {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly planetId: string | null;
  readonly inspectedMoonId?: string | undefined;
  readonly systemId: string | null;
  readonly machineId: string | null;
  readonly replayEventId: string | null;
}): readonly FocusStop[] {
  const { snapshot, index, replayEventId } = input;
  const planet = input.planetId === null ? undefined : index.bodyById.get(input.planetId);
  if (planet === undefined) return wayBack(input);
  const inspected = input.inspectedMoonId;
  const subject = inspected === undefined ? planet : index.bodyById.get(inspected);
  const id = subject?.id ?? planet.id;
  const parent =
    inspected !== undefined
      ? planet
      : planet.parentId === null
        ? undefined
        : index.bodyById.get(planet.parentId);
  const does = bodyActions(
    subject ?? planet,
    snapshot.mode,
    replayEventId !== null,
    isHostUnavailable(subject ?? planet, index),
  );
  const action = (name: AgentAction, availability: ActionAvailability): FocusMember => ({
    id: `planet-${name}-${id}`,
    target: { kind: 'agent-action', action: name, bodyId: id },
    ...(availability.available ? {} : { disabled: true }),
    hint: actionTooltip(availability),
  });
  const waiting = summarizeHelpersBelow(planet.id, index).blocked[0];
  const moons: readonly FocusMember[] = [
    ...(waiting === undefined
      ? []
      : [
          {
            id: `moon-request-${planet.id}`,
            target: { kind: 'body', bodyId: waiting.id } as const,
            hint: `Inspect ${bodyWords(waiting)}, which needs you`,
          },
        ]),
    ...orderedMoons(index.moonsByParent.get(planet.id) ?? []).map((moon) => ({
      id: `orbit-moon-${moon.id}`,
      target: { kind: 'body', bodyId: moon.id } as const,
      hint: `Inspect ${bodyWords(moon)}`,
    })),
  ];
  return [
    ...(parent === undefined
      ? []
      : [
          {
            id: 'planet:place',
            orientation: 'horizontal',
            members: [
              {
                id: 'jump-parent-planet',
                target: { kind: inspected === undefined ? 'open-body' : 'body', bodyId: parent.id },
                hint: `Back to its planet: ${parent.label} (${parent.address})`,
              },
              ...(inspected === undefined || subject === undefined
                ? []
                : [
                    {
                      id: 'planet-zoom',
                      target: { kind: 'open-body', bodyId: inspected },
                      hint: 'Zoom into this moon',
                    } as const,
                  ]),
            ],
          } as const,
        ]),
    ...(subject === undefined
      ? []
      : [
          {
            id: 'planet:actions',
            orientation: 'horizontal',
            members: [
              action('terminal', does.terminal),
              action('focus', does.focus),
              action('pin', does.pin.availability),
            ],
          } as const,
        ]),
    ...(moons.length === 0
      ? []
      : [{ id: 'planet:moons', orientation: 'vertical', members: moons } as const]),
  ];
}

// An agent that is gone leaves one button: to its system, its machine, or the universe.
function wayBack(input: {
  readonly index: SnapshotIndex;
  readonly systemId: string | null;
  readonly machineId: string | null;
}): readonly FocusStop[] {
  const { index, systemId, machineId } = input;
  const system = systemId === null ? undefined : index.systemById.get(systemId);
  const machine = machineId === null ? undefined : index.machineById.get(machineId);
  const target: FocusTarget =
    system !== undefined
      ? { kind: 'crumb-system', systemId: system.id }
      : machine !== undefined
        ? { kind: 'crumb-machine', machineId: machine.id }
        : { kind: 'crumb-all' };
  const hint = `Back to ${system?.name ?? machine?.displayName ?? 'the universe'}`;
  return [
    {
      id: 'planet:place',
      orientation: 'single',
      members: [{ id: 'planet-gone-back', target, hint }],
    },
  ];
}
