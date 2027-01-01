import { describe, expect, test } from 'bun:test';
import {
  bodyLabel,
  bodyWords,
  describeBodyLocation,
  formatAgentCompactLocation,
  formatBodyLocationRows,
  formatHelperSubtreeTooltip,
  formatLocation,
  formatModel,
  formatMoonSatelliteTooltip,
  formatMoonWaitingDescendants,
  formatNarrowPlanetContext,
  formatRoleHeading,
  formatSoftwareLine,
  formatTokens,
  planetCardPresentation,
  shouldReservePlanetModelSlot,
} from '../../../../../src/mods/simian-space/model/format/agent.ts';

describe('formatTokens', () => {
  test('formats millions, thousands, small integers, and clamps negatives', () => {
    expect(formatTokens(-25)).toBe('0');
    expect(formatTokens(0)).toBe('0');
    expect(formatTokens(512)).toBe('512');
    expect(formatTokens(999)).toBe('999');
    expect(formatTokens(1_000)).toBe('1k');
    expect(formatTokens(168_000)).toBe('168k');
    expect(formatTokens(168_600)).toBe('169k');
    expect(formatTokens(1_000_000)).toBe('1.0M');
    expect(formatTokens(1_200_000)).toBe('1.2M');
    expect(formatTokens(12_340_000)).toBe('12.3M');
  });
});

describe('bodyLabel and formatRoleHeading', () => {
  test('prefixes moons with crescent glyph and keeps planets bare', () => {
    expect(bodyLabel({ label: 'Helios', role: 'planet' })).toBe('Helios');
    expect(bodyLabel({ label: 'Relay', role: 'moon' })).toBe('☾ Relay');
  });

  test('says in words that a name is a moon where no icon can be drawn', () => {
    expect(bodyWords({ label: 'Helios', role: 'planet' })).toBe('Helios');
    expect(bodyWords({ label: 'Relay', role: 'moon' })).toBe('Moon Relay');
  });

  test('uses glossary selection headings', () => {
    expect(formatRoleHeading('planet')).toBe('Selected planet');
    expect(formatRoleHeading('moon')).toBe('Selected moon');
  });

  test('formatRoleHeading falls back to "Selection" only for missing (null) role and keeps known roles', () => {
    expect(formatRoleHeading(null)).toBe('Selection');
    expect(formatRoleHeading('planet')).toBe('Selected planet');
    expect(formatRoleHeading('moon')).toBe('Selected moon');
  });
});

describe('formatModel and formatSoftwareLine', () => {
  test('formats unknown, bare, sized, and launch-command models', () => {
    expect(formatModel({ modelName: null, modelSource: null, modelSizeLabel: null })).toBe(
      'Unknown',
    );
    expect(formatModel({ modelName: '   ', modelSource: 'reported', modelSizeLabel: '32B' })).toBe(
      'Unknown',
    );
    expect(
      formatModel({ modelName: 'Coder-M', modelSource: 'reported', modelSizeLabel: null }),
    ).toBe('Coder-M');
    expect(
      formatModel({ modelName: 'Coder-M', modelSource: 'reported', modelSizeLabel: '32B active' }),
    ).toBe('Coder-M · 32B active');
    expect(
      formatModel({
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('Local-7B (launch)');
    expect(
      formatModel({
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: '7B total',
      }),
    ).toBe('Local-7B · 7B total (launch)');
    expect(
      formatModel({
        modelName: 'Coder-M',
        modelSource: 'foreground-command',
        modelSizeLabel: null,
      }),
    ).toBe('Coder-M (process)');
    expect(
      formatModel({
        modelName: 'Coder-M',
        modelSource: 'foreground-command',
        modelSizeLabel: '32B active',
      }),
    ).toBe('Coder-M · 32B active (process)');
  });

  test('formats unified software/model line across all presence combinations', () => {
    expect(
      formatSoftwareLine({
        software: 'Codex',
        modelName: 'Coder-M',
        modelSource: 'reported',
        modelSizeLabel: '32B active',
      }),
    ).toBe('Codex · Coder-M · 32B active');

    expect(
      formatSoftwareLine({
        software: 'Pi',
        modelName: 'Local-14B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('Pi · Local-14B (launch)');

    expect(
      formatSoftwareLine({
        software: 'Claude Code',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toBe('Claude Code · Unknown model');

    expect(
      formatSoftwareLine({
        software: null,
        modelName: 'Local-7B',
        modelSource: 'launch-command',
        modelSizeLabel: null,
      }),
    ).toBe('Unknown · Local-7B (launch)');

    expect(
      formatSoftwareLine({
        software: null,
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toBe('Unknown');
  });
});

describe('planetCardPresentation', () => {
  test('shows agent title with software beneath, never repeats software, and shows modelLine only when model is known', () => {
    // Live planet with terminal title and unknown model -> omits modelLine on card
    expect(
      planetCardPresentation({
        label: 'release-docs',
        labelKind: 'title',
        title: 'release-docs',
        software: 'claude-code',
        address: 't1',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'release-docs',
      subtitle: 'claude-code · t1',
      modelLine: null,
    });

    // Named/role planet with reported model
    expect(
      planetCardPresentation({
        label: 'Lead Builder',
        labelKind: 'role',
        title: null,
        software: 'Claude Code',
        address: 't2',
        modelName: 'Coder-M',
        modelSource: 'reported',
        modelSizeLabel: '32B active',
      }),
    ).toEqual({
      heading: 'Lead Builder',
      subtitle: 'Claude Code · t2',
      modelLine: 'Coder-M · 32B active',
    });

    // Title identical to software does not repeat software in subtitle; blank modelName still omits modelLine
    expect(
      planetCardPresentation({
        label: 'codex',
        labelKind: 'title',
        title: 'codex',
        software: 'codex',
        address: 't3',
        modelName: '   ',
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'codex',
      subtitle: 't3',
      modelLine: null,
    });

    // Address-only fallback with software uses software once as heading
    expect(
      planetCardPresentation({
        label: 't9',
        labelKind: 'address',
        title: null,
        software: 'codex',
        address: 't9',
        modelName: 'o3',
        modelSource: 'foreground-command',
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 'codex',
      subtitle: 't9',
      modelLine: 'o3 (process)',
    });

    // Address-only fallback without title or software
    expect(
      planetCardPresentation({
        label: 't10',
        labelKind: 'address',
        title: null,
        software: null,
        address: 't10',
        modelName: null,
        modelSource: null,
        modelSizeLabel: null,
      }),
    ).toEqual({
      heading: 't10',
      subtitle: 'planet',
      modelLine: null,
    });
  });

  test('shouldReservePlanetModelSlot reserves model line height across mixed systems and ownership scan, compact when all unknown', () => {
    const known = { modelName: 'Coder-M' };
    const unknown = { modelName: null };
    const blank = { modelName: '   ' };

    // All-unknown system stays compact under non-ownership scans
    expect(shouldReservePlanetModelSlot([unknown, blank], 'activity')).toBe(false);
    expect(shouldReservePlanetModelSlot([], 'activity')).toBe(false);
    expect(shouldReservePlanetModelSlot([unknown], 'attention')).toBe(false);

    // Mixed system (any drawn peer has a known model) reserves height on every card
    expect(shouldReservePlanetModelSlot([unknown, known], 'activity')).toBe(true);
    expect(shouldReservePlanetModelSlot([known, known], 'consumption')).toBe(true);

    // Ownership scan always shows account line on every card
    expect(shouldReservePlanetModelSlot([unknown, blank], 'ownership')).toBe(true);
    expect(shouldReservePlanetModelSlot([], 'ownership')).toBe(true);
  });
});

describe('agent locations and helper subtree tooltip', () => {
  test('formats machine / system / address location', () => {
    expect(
      formatLocation({
        machineId: 'machine:orion',
        machineName: 'Orion-Host',
        systemName: 'Nebula',
        address: 't4',
      }),
    ).toBe('Orion-Host / Nebula / t4');
  });

  test('formats narrow planet breadcrumb with placed system name and separates host vs placed system in inspector', () => {
    const remotePlanet = {
      machineId: 'machine:vps',
      machineName: 'vps',
      systemName: 'Alpha',
      address: 'vps/t8',
      label: 'Runner',
      role: 'planet' as const,
    };
    const localSystem = {
      machineId: 'machine:local',
      machineName: 'This computer',
      name: 'Alpha',
    };
    const vpsSystem = {
      machineId: 'machine:vps',
      machineName: 'vps',
      name: 'Remote Space',
    };

    expect(formatNarrowPlanetContext(remotePlanet, localSystem)).toBe('Alpha / Runner');
    expect(formatNarrowPlanetContext(remotePlanet, null)).toBe('Alpha / Runner');

    // Cross-machine placement separates Host machine and Placed system
    expect(formatBodyLocationRows(remotePlanet, localSystem)).toEqual([
      { label: 'Host machine', value: 'vps · vps/t8' },
      { label: 'Placed system', value: 'This computer / Alpha' },
    ]);

    // Same-machine placement keeps compact single Location row
    expect(formatBodyLocationRows(remotePlanet, vpsSystem)).toEqual([
      { label: 'Location', value: 'vps / Remote Space / vps/t8' },
    ]);

    // DescribeBodyLocation & formatLocation always pair placed system with its owning machine
    // and surface host separately only when it differs (never "beta / S")
    const crossHelper = {
      machineId: 'machine:beta',
      machineName: 'beta',
      systemName: 'S',
      address: 'beta/t2',
    };
    const alphaSystem = {
      machineId: 'machine:alpha',
      machineName: 'alpha',
      name: 'S',
    };
    expect(describeBodyLocation(crossHelper, alphaSystem)).toEqual({
      placedMachineName: 'alpha',
      placedSystemName: 'S',
      placedSystemLabel: 'alpha / S',
      separateHostMachine: 'beta',
      inline: 'alpha / S · host: beta · beta/t2',
    });
    expect(formatLocation(crossHelper, alphaSystem)).toBe('alpha / S · host: beta · beta/t2');

    const localBody = {
      machineId: 'machine:alpha',
      machineName: 'alpha',
      systemName: 'S',
      address: 'alpha/t1',
    };
    expect(describeBodyLocation(localBody, alphaSystem)).toEqual({
      placedMachineName: 'alpha',
      placedSystemName: 'S',
      placedSystemLabel: 'alpha / S',
      separateHostMachine: null,
      inline: 'alpha / S / alpha/t1',
    });
    expect(formatLocation(localBody, alphaSystem)).toBe('alpha / S / alpha/t1');
  });

  test('formats planet/moon subtree tooltip with total, direct, and needs-you counts', () => {
    expect(formatHelperSubtreeTooltip(2, 1, 1)).toBe('2 moons total · 1 direct · 1 needs you');
    expect(formatHelperSubtreeTooltip(2, 1, 1, true)).toBe(
      '2 moons total · 1 direct · 1 needs you · Last known',
    );
    expect(formatHelperSubtreeTooltip(3, 1, 2, false)).toBe(
      '3 moons total · 1 direct · 2 need you',
    );
    expect(formatHelperSubtreeTooltip(3, 1, 2, true)).toBe(
      '3 moons total · 1 direct · 2 need you · Last known',
    );
    expect(formatHelperSubtreeTooltip(2, 1, 0)).toBe('2 moons total · 1 direct');
    expect(formatHelperSubtreeTooltip(1, 1, 0)).toBe('1 moon total · 1 direct');
  });

  test('formats Agents compact location with host first for cross-host rows and address first for local rows', () => {
    const crossLoc = describeBodyLocation(
      {
        machineId: 'machine:ash',
        machineName: 'Ash',
        systemName: 'Group 0',
        address: 'Ash/t3',
      },
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        name: 'Group 0',
      },
    );
    expect(formatAgentCompactLocation('Ash/t3', crossLoc)).toBe(
      'Host Ash · This computer / Group 0',
    );
    expect(crossLoc.inline).toBe('This computer / Group 0 · host: Ash · Ash/t3');

    const localLoc = describeBodyLocation(
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        systemName: 'Alpha',
        address: 't1',
      },
      {
        machineId: 'machine:local',
        machineName: 'This computer',
        name: 'Alpha',
      },
    );
    expect(formatAgentCompactLocation('t1', localLoc)).toBe('t1 · This computer / Alpha');
    expect(localLoc.inline).toBe('This computer / Alpha / t1');
  });

  test('moon waiting descendants and satellite tooltip name both error status and waiting helpers', () => {
    expect(formatMoonWaitingDescendants(0)).toBeNull();
    expect(formatMoonWaitingDescendants(1)).toBe('1 helper needs you');
    expect(formatMoonWaitingDescendants(2)).toBe('2 helpers need you');
    expect(formatMoonSatelliteTooltip('Helper A', 'Error', 0)).toBe('Helper A · Error');
    expect(formatMoonSatelliteTooltip('Helper A', 'Error', 1)).toBe(
      'Helper A · Error · 1 helper needs you',
    );
    expect(formatMoonSatelliteTooltip('Helper A', 'Error', 2)).toBe(
      'Helper A · Error · 2 helpers need you',
    );
  });
});
