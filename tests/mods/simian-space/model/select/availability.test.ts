import { describe, expect, test } from 'bun:test';
import {
  areAllHostsUnavailable,
  isHostUnavailable,
  isSystemAttentionLastKnown,
  summarizeMachineAttentionUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../../../../src/mods/simian-space/model/select/availability.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body, Machine, System } from '../../../../../src/mods/simian-space/model/types.ts';
import { makeBody, makeSnapshot } from './fixtures.ts';

describe('host availability predicates', () => {
  test('isSystemAttentionLastKnown reads system counts directly, and Last known follows host everywhere regardless of badge machine state', () => {
    const onlineMachine: Machine = {
      id: 'm-online',
      machineKey: null,
      displayName: 'Online',
      connection: 'connected',
      lastSeenMs: 1000,
      gpuUtilization: null,
      systemIds: ['sys-online'],
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      totalAgents: 1,
    };
    const unavailableMachine: Machine = {
      id: 'm-unavailable',
      machineKey: 'unavailable',
      displayName: 'Unavailable',
      connection: 'unavailable',
      lastSeenMs: 500,
      gpuUtilization: null,
      systemIds: ['sys-unavailable', 'sys-unavailable-b'],
      liveWorkingCount: 0,
      lastKnownWorkingCount: 2,
      attentionCount: 1,
      totalAgents: 3,
    };
    const loadingMachine: Machine = {
      id: 'm-loading',
      machineKey: 'loading',
      displayName: 'Loading',
      connection: 'loading',
      lastSeenMs: null,
      gpuUtilization: null,
      systemIds: ['sys-loading'],
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      totalAgents: 1,
    };
    const unknownMachine: Machine = {
      id: 'm-unknown',
      machineKey: 'unknown',
      displayName: 'Unknown',
      connection: 'unknown',
      lastSeenMs: null,
      gpuUtilization: null,
      systemIds: ['sys-unknown'],
      liveWorkingCount: 1,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      totalAgents: 1,
    };
    const machines: Machine[] = [onlineMachine, unavailableMachine, loadingMachine, unknownMachine];
    const sysOnline: System = {
      id: 'sys-online',
      machineId: 'm-online',
      machineName: 'Online',
      name: 'OnlineSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: true,
      planetIds: ['b-online-work'],
      moonCount: 1,
      liveWorkingCount: 1,
      lastKnownWorkingCount: 1,
      attentionCount: 1,
      unavailableAttentionCount: 1,
    };
    const sysUnavailable: System = {
      id: 'sys-unavailable',
      machineId: 'm-unavailable',
      machineName: 'Unavailable',
      name: 'UnavailableSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 1,
    };
    const sysUnavailableB: System = {
      id: 'sys-unavailable-b',
      machineId: 'm-unavailable',
      machineName: 'Unavailable',
      name: 'UnavailableSysB',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
    };
    const sysLoading: System = {
      id: 'sys-loading',
      machineId: 'm-loading',
      machineName: 'Loading',
      name: 'LoadingSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
    };
    const sysUnknown: System = {
      id: 'sys-unknown',
      machineId: 'm-unknown',
      machineName: 'Unknown',
      name: 'UnknownSys',
      named: true,
      unassigned: false,
      folder: null,
      branch: null,
      active: false,
      planetIds: [],
      moonCount: 0,
      liveWorkingCount: 0,
      lastKnownWorkingCount: 0,
      attentionCount: 1,
      unavailableAttentionCount: 0,
    };
    const systems: System[] = [sysOnline, sysUnavailable, sysUnavailableB, sysLoading, sysUnknown];

    const bodies: Body[] = [
      makeBody({
        id: 'b-online-work',
        address: 't1',
        machineId: 'm-online',
        systemId: 'sys-online',
        status: 'working',
      }),
      makeBody({
        id: 'b-unavailable-helper',
        address: 'unavailable/t2',
        machineId: 'm-unavailable',
        systemId: 'sys-online',
        role: 'moon',
        parentId: 'b-online-work',
        status: 'working',
      }),
      makeBody({
        id: 'b-loading-work',
        address: 'loading/t1',
        machineId: 'm-loading',
        systemId: 'sys-loading',
        status: 'working',
      }),
      makeBody({
        id: 'b-unknown-work',
        address: 'unknown/t1',
        machineId: 'm-unknown',
        systemId: 'sys-unknown',
        status: 'working',
      }),
    ];
    const idx = indexSnapshot({ ...makeSnapshot(), machines, systems, bodies });

    // Sum of machine.liveWorkingCount excludes unavailable machines (matches rail total)
    expect(machines.reduce((sum, m) => sum + m.liveWorkingCount, 0)).toBe(3);
    expect(isHostUnavailable({ machineId: 'm-online' }, idx)).toBe(false);
    expect(isHostUnavailable({ machineId: 'm-unavailable' }, idx)).toBe(true);

    // areAllHostsUnavailable for planet helper pill (all unavailable -> true; mixed or empty -> false)
    expect(areAllHostsUnavailable([], idx)).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-unavailable' }], idx)).toBe(true);
    expect(
      areAllHostsUnavailable([{ machineId: 'm-unavailable' }, { machineId: 'm-online' }], idx),
    ).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-loading' }], idx)).toBe(false);
    expect(areAllHostsUnavailable([{ machineId: 'm-unknown' }], idx)).toBe(false);

    // IsSystemAttentionLastKnown reads system counts directly (zero queue scan)
    expect(isSystemAttentionLastKnown({ attentionCount: 0, unavailableAttentionCount: 0 })).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 1, unavailableAttentionCount: 1 })).toBe(
      true,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 3, unavailableAttentionCount: 1 })).toBe(
      false,
    );
    expect(isSystemAttentionLastKnown({ attentionCount: 2, unavailableAttentionCount: 0 })).toBe(
      false,
    );

    // Host unavailable, placed on CONNECTED machine/system -> Last known on item, machine, AND system!
    const hostUnavailableOnOnline = { machineId: 'm-unavailable', placedMachineId: 'm-online' };
    expect(isHostUnavailable(hostUnavailableOnOnline, idx)).toBe(true);
    expect(
      summarizeMachineAttentionUnavailable(onlineMachine, [hostUnavailableOnOnline], idx)
        .allUnavailable,
    ).toBe(true);
    expect(isSystemAttentionLastKnown(sysOnline)).toBe(true);
    expect(
      summarizeMachineAttentionUnavailable(onlineMachine, [hostUnavailableOnOnline], idx),
    ).toEqual({
      counted: 1,
      unavailableHostCount: 1,
      allUnavailable: true,
      mixed: false,
    });

    // Case 2: Host connected, placed system on unavailable machine -> LIVE on item, plain on unavailable machine + system
    const hostOnlineOnUnavailable = { machineId: 'm-online', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(hostOnlineOnUnavailable, idx)).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(unavailableMachine, [hostOnlineOnUnavailable], idx)
        .allUnavailable,
    ).toBe(false);
    expect(isSystemAttentionLastKnown({ ...sysUnavailable, unavailableAttentionCount: 0 })).toBe(
      false,
    );

    // Case 3: Both host and placed system unavailable -> Last known on item, machine, and system
    const bothUnavailable = { machineId: 'm-unavailable', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(bothUnavailable, idx)).toBe(true);
    expect(
      summarizeMachineAttentionUnavailable(unavailableMachine, [bothUnavailable], idx)
        .allUnavailable,
    ).toBe(true);
    expect(isSystemAttentionLastKnown(sysUnavailable)).toBe(true);

    // Mixed (1 unavailable host + 2 live hosts): badge stays plain, summary reports mixed 1 of 3
    const mixedQueue = [
      bothUnavailable,
      hostOnlineOnUnavailable,
      { machineId: 'm-loading', placedMachineId: 'm-unavailable' },
    ];
    expect(
      summarizeMachineAttentionUnavailable(
        { ...unavailableMachine, attentionCount: 3 },
        mixedQueue,
        idx,
      ),
    ).toEqual({
      counted: 3,
      unavailableHostCount: 1,
      allUnavailable: false,
      mixed: true,
    });
    expect(
      summarizeMachineAttentionUnavailable(
        { ...unavailableMachine, attentionCount: 3 },
        mixedQueue,
        idx,
      ).allUnavailable,
    ).toBe(false);
    expect(
      isSystemAttentionLastKnown({
        ...sysUnavailable,
        attentionCount: 3,
        unavailableAttentionCount: 1,
      }),
    ).toBe(false);

    // Unavailable machine with zero attentionCount is never Last known
    expect(
      summarizeMachineAttentionUnavailable({ ...unavailableMachine, attentionCount: 0 }, [], idx),
    ).toEqual({
      counted: 0,
      unavailableHostCount: 0,
      allUnavailable: false,
      mixed: false,
    });

    // A live-hosted request in sys-unavailable-b must NOT flip sys-unavailable's Last known off
    expect(isSystemAttentionLastKnown(sysUnavailable)).toBe(true);
    expect(isSystemAttentionLastKnown(sysUnavailableB)).toBe(false);

    // Host online, placed system on unknown machine -> live on item and plain on unknown machine
    const hostOnlineOnUnknown = { machineId: 'm-online', placedMachineId: 'm-unknown' };
    expect(isHostUnavailable(hostOnlineOnUnknown, idx)).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(unknownMachine, [hostOnlineOnUnknown], idx)
        .allUnavailable,
    ).toBe(false);

    // Loading and unknown hosts are NOT unavailable / NOT Last known
    const hostLoading = { machineId: 'm-loading', placedMachineId: 'm-loading' };
    const hostUnknown = { machineId: 'm-unknown', placedMachineId: 'm-unknown' };
    const hostLoadingOnUnavailable = { machineId: 'm-loading', placedMachineId: 'm-unavailable' };
    const hostUnknownOnUnavailable = { machineId: 'm-unknown', placedMachineId: 'm-unavailable' };
    expect(isHostUnavailable(hostLoading, idx)).toBe(false);
    expect(isHostUnavailable(hostUnknown, idx)).toBe(false);
    expect(isHostUnavailable(hostLoadingOnUnavailable, idx)).toBe(false);
    expect(isHostUnavailable(hostUnknownOnUnavailable, idx)).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(loadingMachine, [hostLoading], idx).allUnavailable,
    ).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(unknownMachine, [hostUnknown], idx).allUnavailable,
    ).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(unavailableMachine, [hostLoadingOnUnavailable], idx)
        .allUnavailable,
    ).toBe(false);
    expect(
      summarizeMachineAttentionUnavailable(unavailableMachine, [hostUnknownOnUnavailable], idx)
        .allUnavailable,
    ).toBe(false);
    expect(isSystemAttentionLastKnown(sysLoading)).toBe(false);
    expect(isSystemAttentionLastKnown(sysUnknown)).toBe(false);

    // SummarizeSystemAttentionUnavailable handles zero, all-unavailable, mixed, and clamps out-of-range counts
    expect(
      summarizeSystemAttentionUnavailable({ attentionCount: 0, unavailableAttentionCount: 0 }),
    ).toEqual({
      counted: 0,
      unavailableHostCount: 0,
      allUnavailable: false,
      mixed: false,
    });
    expect(
      summarizeSystemAttentionUnavailable({ attentionCount: 2, unavailableAttentionCount: 1 }),
    ).toEqual({
      counted: 2,
      unavailableHostCount: 1,
      allUnavailable: false,
      mixed: true,
    });
    expect(
      summarizeSystemAttentionUnavailable({ attentionCount: 2, unavailableAttentionCount: 2 }),
    ).toEqual({
      counted: 2,
      unavailableHostCount: 2,
      allUnavailable: true,
      mixed: false,
    });
  });
});
